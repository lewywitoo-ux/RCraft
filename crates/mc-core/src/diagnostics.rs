use std::collections::BTreeMap;
use std::fs::{self, File};
use std::io::Read;
use std::path::Path;

use serde::{Deserialize, Serialize};
use walkdir::WalkDir;
use zip::ZipArchive;

use crate::error::{PackForgeError, Result};
use crate::export::{write_pack, ExportFormat};
use crate::pack::{is_ignored_pack_file, normalize_rel_path, read_all_pack_entries, strip_utf8_bom};
use crate::version;

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum IssueSeverity {
    Error,
    Warning,
    Info,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PackIssue {
    pub severity: IssueSeverity,
    pub code: String,
    pub title: String,
    pub detail: String,
    pub path: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PackDiagnostics {
    pub pack_name: String,
    pub pack_path: String,
    pub detected_version: String,
    pub pack_format: Option<u32>,
    pub has_mcmeta: bool,
    pub has_icon: bool,
    pub total_files: usize,
    pub junk_files_count: usize,
    pub invalid_json_count: usize,
    pub uppercase_asset_count: usize,
    pub score: u32,
    pub issues: Vec<PackIssue>,
    pub junk_samples: Vec<String>,
}

fn push_unique_sample(samples: &mut Vec<String>, path: &str) {
    if samples.len() < 12 {
        samples.push(path.to_string());
    }
}

fn has_invalid_mc_path_chars(rel: &str) -> bool {
    let lower = rel.to_ascii_lowercase();
    if !lower.starts_with("assets/") {
        return false;
    }
    rel.chars().any(|c| {
        c.is_ascii_uppercase()
            || !(c.is_ascii_lowercase()
                || c.is_ascii_digit()
                || c == '/'
                || c == '_'
                || c == '-'
                || c == '.'
                || c == ' ')
    })
}

fn analyze_entries(
    pack_name: String,
    pack_path: String,
    raw_entries: Vec<(String, Option<Vec<u8>>)>,
    root_prefix: Option<String>,
) -> PackDiagnostics {
    let mut issues: Vec<PackIssue> = Vec::new();
    let mut junk_samples: Vec<String> = Vec::new();
    let mut junk_files_count = 0usize;
    let mut invalid_json_count = 0usize;
    let mut uppercase_asset_count = 0usize;
    let mut total_files = 0usize;

    let mut has_mcmeta = false;
    let mut has_icon = false;
    let mut mcmeta_bytes: Option<Vec<u8>> = None;
    let mut clean_paths: Vec<String> = Vec::new();

    for (raw_name, maybe_bytes) in raw_entries {
        if is_ignored_pack_file(&raw_name) {
            junk_files_count += 1;
            push_unique_sample(&mut junk_samples, &raw_name);
            continue;
        }
        let rel = match &root_prefix {
            Some(pref) => match raw_name.strip_prefix(pref) {
                Some(stripped) => stripped.to_string(),
                None => continue,
            },
            None => raw_name,
        };
        if is_ignored_pack_file(&rel) {
            junk_files_count += 1;
            push_unique_sample(&mut junk_samples, &rel);
            continue;
        }

        total_files += 1;
        if rel.eq_ignore_ascii_case("pack.mcmeta") {
            has_mcmeta = true;
            mcmeta_bytes = maybe_bytes.clone();
        } else if rel.eq_ignore_ascii_case("pack.png") {
            has_icon = true;
        }

        if has_invalid_mc_path_chars(&rel) {
            uppercase_asset_count += 1;
            if uppercase_asset_count <= 5 {
                issues.push(PackIssue {
                    severity: IssueSeverity::Warning,
                    code: "invalid_path".into(),
                    title: "Nieprawidłowe znaki w ścieżce zasobu".into(),
                    detail: "Minecraft 1.11+ wymaga małych liter i znaków ASCII w folderze assets/.".into(),
                    path: Some(rel.clone()),
                });
            }
        }

        let lower = rel.to_ascii_lowercase();
        if (lower.ends_with(".json") || lower.ends_with(".mcmeta")) && maybe_bytes.is_some() {
            let bytes = maybe_bytes.as_deref().unwrap_or_default();
            if bytes.starts_with(&[0xEF, 0xBB, 0xBF]) {
                issues.push(PackIssue {
                    severity: IssueSeverity::Info,
                    code: "utf8_bom".into(),
                    title: "Wykryto znacznik UTF-8 BOM".into(),
                    detail: "Niektóre starsze wersje Minecrafta odrzucają JSON zapisany z BOM.".into(),
                    path: Some(rel.clone()),
                });
            }
            if let Err(err) = serde_json::from_slice::<serde_json::Value>(strip_utf8_bom(bytes)) {
                invalid_json_count += 1;
                if invalid_json_count <= 8 {
                    issues.push(PackIssue {
                        severity: IssueSeverity::Error,
                        code: "invalid_json".into(),
                        title: "Uszkodzony plik JSON".into(),
                        detail: format!("Błąd składni: {}", err),
                        path: Some(rel.clone()),
                    });
                }
            }
        }

        clean_paths.push(rel);
    }

    let mut pack_format: Option<u32> = None;
    let mut detected_version = "Nieznana".to_string();
    if !has_mcmeta {
        issues.push(PackIssue {
            severity: IssueSeverity::Error,
            code: "missing_mcmeta".into(),
            title: "Brak pliku pack.mcmeta".into(),
            detail: "Bez pack.mcmeta Minecraft w ogóle nie zobaczy tej paczki zasobów.".into(),
            path: None,
        });
    } else if let Some(ref bytes) = mcmeta_bytes {
        if let Ok(parsed) = serde_json::from_slice::<serde_json::Value>(strip_utf8_bom(bytes)) {
            let pack = parsed.get("pack");
            pack_format = pack.and_then(|p| {
                p.get("pack_format")
                    .and_then(|v| v.as_u64().map(|x| x as u32))
                    .or_else(|| {
                        p.get("min_format").and_then(|v| match v {
                            serde_json::Value::Number(n) => n.as_u64().map(|x| x as u32),
                            serde_json::Value::Array(a) => a.first()?.as_u64().map(|x| x as u32),
                            _ => None,
                        })
                    })
            });
            if let Some(fmt) = pack_format {
                detected_version = version::find_by_format(fmt)
                    .map(|v| v.label)
                    .unwrap_or_else(|| format!("format {}", fmt));
                if fmt >= 69 && pack.and_then(|p| p.get("min_format")).is_none() {
                    issues.push(PackIssue {
                        severity: IssueSeverity::Warning,
                        code: "missing_min_max".into(),
                        title: "Brak min_format / max_format".into(),
                        detail: "Minecraft 1.21.9+ (format 69+) wymaga pól min_format i max_format w pack.mcmeta.".into(),
                        path: Some("pack.mcmeta".into()),
                    });
                }
            } else {
                issues.push(PackIssue {
                    severity: IssueSeverity::Warning,
                    code: "missing_pack_format".into(),
                    title: "Brak numeru pack_format".into(),
                    detail: "pack.mcmeta nie zawiera rozpoznawalnego pola pack_format.".into(),
                    path: Some("pack.mcmeta".into()),
                });
            }
        }
    }

    if !has_icon {
        issues.push(PackIssue {
            severity: IssueSeverity::Info,
            code: "missing_icon".into(),
            title: "Brak ikony pack.png".into(),
            detail: "Paczka zadziała w grze, ale pokaże domyślną ikonę w menu.".into(),
            path: None,
        });
    }

    if junk_files_count > 0 {
        issues.push(PackIssue {
            severity: IssueSeverity::Warning,
            code: "junk_files".into(),
            title: format!("Wykryto {} zbędnych plików", junk_files_count),
            detail: "Znaleziono śmieci systemowe lub znaczniki (np. .lisia-nora, Thumbs.db, __MACOSX/). Użyj przycisku „Wyczyść paczkę”.".into(),
            path: junk_samples.first().cloned(),
        });
    }

    if root_prefix.is_some() {
        issues.push(PackIssue {
            severity: IssueSeverity::Info,
            code: "nested_root".into(),
            title: "Paczka spakowana w podfolderze ZIP".into(),
            detail: "pack.mcmeta znajduje się wewnątrz dodatkowego folderu. Minecraft może nie wczytać takiego archiwum — czysty eksport RCraft naprawia strukturę.".into(),
            path: root_prefix.clone(),
        });
    }

    if let Some(fmt) = pack_format {
        let has_legacy_dirs = clean_paths.iter().any(|p| {
            let l = p.to_ascii_lowercase();
            l.starts_with("assets/minecraft/textures/blocks/")
                || l.starts_with("assets/minecraft/textures/items/")
        });
        let has_modern_dirs = clean_paths.iter().any(|p| {
            let l = p.to_ascii_lowercase();
            l.starts_with("assets/minecraft/textures/block/")
                || l.starts_with("assets/minecraft/textures/item/")
        });
        let has_legacy_glint = clean_paths
            .iter()
            .any(|p| p.eq_ignore_ascii_case("assets/minecraft/textures/misc/enchanted_item_glint.png"));
        let has_legacy_armor = clean_paths
            .iter()
            .any(|p| p.to_ascii_lowercase().starts_with("assets/minecraft/textures/models/armor/"));
        let has_legacy_icons = clean_paths
            .iter()
            .any(|p| p.eq_ignore_ascii_case("assets/minecraft/textures/gui/icons.png"));
        let has_hud_sprites = clean_paths
            .iter()
            .any(|p| p.to_ascii_lowercase().starts_with("assets/minecraft/textures/gui/sprites/hud/"));

        if fmt >= 4 && has_legacy_dirs {
            issues.push(PackIssue {
                severity: IssueSeverity::Warning,
                code: "legacy_dirs_in_modern".into(),
                title: "Stare foldery blocks/ lub items/ w paczce 1.13+".into(),
                detail: "Uruchom Konwerter Wersji, aby przenieść tekstury do block/ i item/.".into(),
                path: None,
            });
        }
        if fmt < 4 && has_modern_dirs {
            issues.push(PackIssue {
                severity: IssueSeverity::Warning,
                code: "modern_dirs_in_legacy".into(),
                title: "Nowe foldery block/ lub item/ w paczce 1.8–1.12".into(),
                detail: "Uruchom Konwerter Wersji, aby cofnąć ścieżki do blocks/ i items/.".into(),
                path: None,
            });
        }
        if fmt >= 13 && has_legacy_glint {
            issues.push(PackIssue {
                severity: IssueSeverity::Warning,
                code: "legacy_glint".into(),
                title: "Przestarzały plik połysku (glint)".into(),
                detail: "Od wersji 1.19.4 potrzebne są enchanted_glint_item.png i enchanted_glint_entity.png.".into(),
                path: Some("assets/minecraft/textures/misc/enchanted_item_glint.png".into()),
            });
        }
        if fmt >= 18 && has_legacy_icons && !has_hud_sprites {
            issues.push(PackIssue {
                severity: IssueSeverity::Warning,
                code: "unsplit_icons".into(),
                title: "Atlas icons.png bez sprite'ów 1.20.2+".into(),
                detail: "Włącz rozbicie HUD w Konwerterze Wersji, żeby serca, pasek XP i celownik działały w grze.".into(),
                path: Some("assets/minecraft/textures/gui/icons.png".into()),
            });
        }
        if fmt >= 42 && has_legacy_armor {
            issues.push(PackIssue {
                severity: IssueSeverity::Warning,
                code: "legacy_armor_path".into(),
                title: "Stare ścieżki zbroi models/armor/ w 1.21.2+".into(),
                detail: "Konwerter Wersji przeniesie je automatycznie do entity/equipment/humanoid/.".into(),
                path: None,
            });
        }
    }

    if uppercase_asset_count > 5 {
        issues.push(PackIssue {
            severity: IssueSeverity::Warning,
            code: "uppercase_more".into(),
            title: format!("Łącznie {} ścieżek z wielkimi literami/nietypowymi znakami", uppercase_asset_count),
            detail: "Pokazano pierwsze 5 przykładów powyżej.".into(),
            path: None,
        });
    }
    if invalid_json_count > 8 {
        issues.push(PackIssue {
            severity: IssueSeverity::Error,
            code: "invalid_json_more".into(),
            title: format!("Łącznie {} uszkodzonych plików JSON", invalid_json_count),
            detail: "Pokazano pierwsze 8 przykładów powyżej.".into(),
            path: None,
        });
    }

    let mut penalty = 0i32;
    for issue in &issues {
        match issue.severity {
            IssueSeverity::Error => penalty += 22,
            IssueSeverity::Warning => penalty += 9,
            IssueSeverity::Info => penalty += 2,
        }
    }
    let score = (100 - penalty).clamp(0, 100) as u32;

    PackDiagnostics {
        pack_name,
        pack_path,
        detected_version,
        pack_format,
        has_mcmeta,
        has_icon,
        total_files,
        junk_files_count,
        invalid_json_count,
        uppercase_asset_count,
        score,
        issues,
        junk_samples,
    }
}

/// Inspect a pack (ZIP or folder) and report health score, junk files, JSON errors, BOMs, and version mismatches.
pub fn diagnose_pack(path: &Path) -> Result<PackDiagnostics> {
    if !path.exists() {
        return Err(PackForgeError::PackNotFound(path.display().to_string()));
    }

    if path.is_dir() {
        let mut raw_entries = Vec::new();
        for item in WalkDir::new(path).follow_links(false).into_iter().filter_map(|e| e.ok()) {
            if !item.file_type().is_file() {
                continue;
            }
            let rel = match item.path().strip_prefix(path) {
                Ok(r) => normalize_rel_path(&r.to_string_lossy()),
                Err(_) => continue,
            };
            let lower = rel.to_ascii_lowercase();
            let maybe_bytes = if lower.ends_with(".json") || lower.ends_with(".mcmeta") {
                fs::read(item.path()).ok()
            } else {
                None
            };
            raw_entries.push((rel, maybe_bytes));
        }
        let name = path
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .unwrap_or_else(|| "Folder".into());
        return Ok(analyze_entries(name, path.display().to_string(), raw_entries, None));
    }

    if path
        .extension()
        .map(|e| e.eq_ignore_ascii_case("zip"))
        .unwrap_or(false)
    {
        let file = File::open(path)?;
        let mut archive = ZipArchive::new(file)?;
        let mut names = Vec::with_capacity(archive.len());
        for i in 0..archive.len() {
            if let Ok(entry) = archive.by_index(i) {
                if !entry.is_dir() {
                    names.push(normalize_rel_path(entry.name()));
                }
            }
        }
        let valid: Vec<&String> = names.iter().filter(|n| !is_ignored_pack_file(n)).collect();
        let root_prefix = if valid.iter().any(|n| n.eq_ignore_ascii_case("pack.mcmeta")) {
            None
        } else {
            valid
                .iter()
                .filter(|n| n.to_ascii_lowercase().ends_with("/pack.mcmeta"))
                .min_by_key(|n| n.matches('/').count())
                .and_then(|c| c.rfind('/').map(|idx| c[..=idx].to_string()))
        };

        let mut raw_entries = Vec::with_capacity(archive.len());
        for i in 0..archive.len() {
            let mut entry = archive.by_index(i)?;
            if entry.is_dir() {
                continue;
            }
            let rel = normalize_rel_path(entry.name());
            let lower = rel.to_ascii_lowercase();
            let maybe_bytes = if !is_ignored_pack_file(&rel)
                && (lower.ends_with(".json") || lower.ends_with(".mcmeta"))
            {
                let mut buf = Vec::new();
                entry.read_to_end(&mut buf)?;
                Some(buf)
            } else {
                None
            };
            raw_entries.push((rel, maybe_bytes));
        }

        let name = path
            .file_stem()
            .map(|n| n.to_string_lossy().to_string())
            .unwrap_or_else(|| "Paczka".into());
        return Ok(analyze_entries(
            name,
            path.display().to_string(),
            raw_entries,
            root_prefix,
        ));
    }

    Err(PackForgeError::UnsupportedSource(path.display().to_string()))
}

/// Repack a pack cleanly: strips junk files (`.lisia-nora`, `__MACOSX/`, `Thumbs.db`, etc.),
/// flattens nested ZIP wrapper folders, and strips UTF-8 BOM from `.json`/`.mcmeta` files.
pub fn clean_repack(
    source_path: &Path,
    output_path: &Path,
    format: ExportFormat,
) -> Result<(usize, usize)> {
    let entries = read_all_pack_entries(source_path)?;
    let mut cleaned: BTreeMap<String, Vec<u8>> = BTreeMap::new();
    let mut fixed_boms = 0usize;

    for (rel, data) in entries {
        let lower = rel.to_ascii_lowercase();
        let out_bytes = if (lower.ends_with(".json") || lower.ends_with(".mcmeta"))
            && data.starts_with(&[0xEF, 0xBB, 0xBF])
        {
            fixed_boms += 1;
            data[3..].to_vec()
        } else {
            data
        };
        cleaned.insert(rel, out_bytes);
    }

    let written = write_pack(&cleaned, output_path, format)?;
    Ok((written, fixed_boms))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::export::sanitize_export_rel_path;

    #[test]
    fn rejects_path_traversal_entries() {
        assert!(sanitize_export_rel_path("../evil.txt").is_none());
        assert!(sanitize_export_rel_path("assets/../../evil.txt").is_none());
        assert!(sanitize_export_rel_path("/etc/passwd").is_none());
        assert!(sanitize_export_rel_path("C:\\Windows\\system32\\evil.dll").is_none());
        assert_eq!(
            sanitize_export_rel_path("assets/minecraft/textures/item/sword.png")
                .unwrap()
                .to_string_lossy()
                .replace('\\', "/"),
            "assets/minecraft/textures/item/sword.png"
        );
    }

    #[test]
    fn diagnoses_junk_bom_and_invalid_json() {
        let raw = vec![
            (
                "MyPack/pack.mcmeta".into(),
                Some(b"\xEF\xBB\xBF{\"pack\":{\"pack_format\":34,\"description\":\"Test\"}}".to_vec()),
            ),
            ("MyPack/.lisia-nora".into(), None),
            ("__MACOSX/MyPack/._pack.mcmeta".into(), None),
            (
                "MyPack/assets/minecraft/models/item/Bad.json".into(),
                Some(b"{not valid json".to_vec()),
            ),
            (
                "MyPack/assets/minecraft/textures/blocks/stone.png".into(),
                None,
            ),
        ];
        let diag = analyze_entries("MyPack".into(), "test.zip".into(), raw, Some("MyPack/".into()));
        assert_eq!(diag.pack_format, Some(34));
        assert_eq!(diag.junk_files_count, 2);
        assert_eq!(diag.invalid_json_count, 1);
        assert_eq!(diag.uppercase_asset_count, 1);
        assert!(diag.score < 80);
        assert!(diag.issues.iter().any(|i| i.code == "utf8_bom"));
        assert!(diag.issues.iter().any(|i| i.code == "legacy_dirs_in_modern"));
    }
}
