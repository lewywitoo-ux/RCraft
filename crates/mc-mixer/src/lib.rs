use std::collections::{BTreeMap, HashMap, HashSet};
use std::fs;
use std::path::Path;
use std::sync::{Mutex, OnceLock};
use std::time::SystemTime;

use mc_converter::{apply_glint_conversion, map_path_for_version, rewrite_pack_mcmeta};
use mc_core::{
    find_by_id, is_ignored_pack_file, load_pack_summary, normalize_rel_path,
    read_pack_entries_bulk, write_pack, ExportFormat, PackForgeError, PackSummary,
    ResourceCategory, Result,
};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MixProfile {
    pub name: String,
    pub description: String,
    pub target_version_id: String,
    /// Ordered pack paths: later items have higher priority when resolving conflicts.
    pub source_packs: Vec<String>,
    /// Choose a specific pack path for an entire category.
    pub category_sources: HashMap<ResourceCategory, String>,
    /// Per-file overrides: normalized relative path -> pack path.
    pub file_overrides: HashMap<String, String>,
    /// Categories excluded from the final mix.
    pub disabled_categories: Vec<ResourceCategory>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MixConflict {
    pub path: String,
    pub category: ResourceCategory,
    pub candidates: Vec<String>,
    pub winner: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MixPreview {
    pub total_files: usize,
    pub total_bytes: u64,
    pub conflict_count: usize,
    pub converted_paths: usize,
    pub category_counts: HashMap<ResourceCategory, usize>,
    pub sample_conflicts: Vec<MixConflict>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MixResult {
    pub output_path: String,
    pub total_files_written: usize,
    pub conflicts_resolved: usize,
    pub converted_paths: usize,
    pub target_version_id: String,
    pub warnings: Vec<String>,
}

struct ResolvedEntry {
    output_path: String,
    source_pack: String,
    source_entry_path: String,
    category: ResourceCategory,
    size: u64,
}

type SummaryCacheKey = (String, u64, Option<SystemTime>);

fn summary_cache() -> &'static Mutex<HashMap<SummaryCacheKey, PackSummary>> {
    static CACHE: OnceLock<Mutex<HashMap<SummaryCacheKey, PackSummary>>> = OnceLock::new();
    CACHE.get_or_init(|| Mutex::new(HashMap::new()))
}

fn load_summaries(paths: &[String]) -> Result<Vec<PackSummary>> {
    let mut list = Vec::with_capacity(paths.len());
    for p in paths {
        let path = Path::new(p);
        let meta = fs::metadata(path).ok();
        let key = meta.map(|m| (p.clone(), m.len(), m.modified().ok()));

        if let Some(ref k) = key {
            if let Ok(guard) = summary_cache().lock() {
                if let Some(cached) = guard.get(k) {
                    list.push(cached.clone());
                    continue;
                }
            }
        }

        let summary = load_pack_summary(path)?;
        if let Some(k) = key {
            if let Ok(mut guard) = summary_cache().lock() {
                guard.insert(k, summary.clone());
            }
        }
        list.push(summary);
    }
    Ok(list)
}

fn resolve_entries(
    profile: &MixProfile,
    packs: &[PackSummary],
) -> Result<(BTreeMap<String, ResolvedEntry>, Vec<MixConflict>, usize)> {
    let target = find_by_id(&profile.target_version_id)
        .ok_or_else(|| PackForgeError::InvalidInput(format!("Nieznana wersja: {}", profile.target_version_id)))?;
    let disabled: HashSet<ResourceCategory> = profile.disabled_categories.iter().copied().collect();

    // Collect every candidate per mapped output path.
    let mut candidates_map: BTreeMap<String, Vec<(String, String, u32, ResourceCategory, u64)>> =
        BTreeMap::new();
    let mut converted_paths = 0usize;

    for pack in packs {
        let src_fmt = pack.pack_format.unwrap_or(target.pack_format);
        for entry in &pack.entries {
            if entry.path.eq_ignore_ascii_case("pack.mcmeta") || is_ignored_pack_file(&entry.path) {
                continue;
            }
            if disabled.contains(&entry.category) {
                continue;
            }
            let mapped = map_path_for_version(&entry.path, src_fmt, target.pack_format);
            if mapped != entry.path {
                converted_paths += 1;
            }
            candidates_map
                .entry(mapped)
                .or_default()
                .push((
                    pack.path.clone(),
                    entry.path.clone(),
                    src_fmt,
                    entry.category,
                    entry.size,
                ));
        }
    }

    let mut resolved = BTreeMap::new();
    let mut conflicts = Vec::new();

    for (out_path, candidates) in candidates_map {
        let category = candidates[0].3;

        // Priority 1: explicit per-file override (matches either mapped output path or raw source path)
        let norm_out = normalize_rel_path(&out_path);
        let chosen = profile
            .file_overrides
            .get(&norm_out)
            .and_then(|override_pack| {
                candidates
                    .iter()
                    .find(|c| c.0 == *override_pack)
            })
            .or_else(|| {
                candidates.iter().find(|c| {
                    let norm_src = normalize_rel_path(&c.1);
                    profile.file_overrides.get(&norm_src) == Some(&c.0)
                })
            })
            // Priority 2: explicit category owner
            .or_else(|| {
                profile
                    .category_sources
                    .get(&category)
                    .and_then(|cat_pack| candidates.iter().find(|c| c.0 == *cat_pack))
            })
            // Priority 3: last pack in source_packs priority order
            .or_else(|| candidates.last())
            .cloned();

        if let Some((source_pack, source_entry_path, _source_format, cat, size)) = chosen {
            if candidates.len() > 1 {
                conflicts.push(MixConflict {
                    path: out_path.clone(),
                    category: cat,
                    candidates: candidates.iter().map(|c| c.0.clone()).collect(),
                    winner: source_pack.clone(),
                });
            }
            resolved.insert(
                out_path.clone(),
                ResolvedEntry {
                    output_path: out_path,
                    source_pack,
                    source_entry_path,
                    category: cat,
                    size,
                },
            );
        }
    }

    Ok((resolved, conflicts, converted_paths))
}

pub fn preview_mix(profile: &MixProfile) -> Result<MixPreview> {
    if profile.source_packs.is_empty() {
        return Ok(MixPreview {
            total_files: 0,
            total_bytes: 0,
            conflict_count: 0,
            converted_paths: 0,
            category_counts: HashMap::new(),
            sample_conflicts: Vec::new(),
        });
    }

    let packs = load_summaries(&profile.source_packs)?;
    let (resolved, conflicts, converted_paths) = resolve_entries(profile, &packs)?;
    let mut category_counts = HashMap::new();
    let mut total_bytes = 0u64;

    for item in resolved.values() {
        *category_counts.entry(item.category).or_insert(0) += 1;
        total_bytes += item.size;
    }

    Ok(MixPreview {
        total_files: resolved.len() + 1, // + pack.mcmeta
        total_bytes,
        conflict_count: conflicts.len(),
        converted_paths,
        category_counts,
        sample_conflicts: conflicts.into_iter().take(25).collect(),
    })
}

pub fn execute_mix(
    profile: &MixProfile,
    output_path: &Path,
    export_format: ExportFormat,
) -> Result<MixResult> {
    if profile.source_packs.is_empty() {
        return Err(PackForgeError::InvalidInput(
            "Dodaj przynajmniej jedna paczke do miksera.".into(),
        ));
    }

    let target = find_by_id(&profile.target_version_id)
        .ok_or_else(|| PackForgeError::InvalidInput(format!("Nieznana wersja: {}", profile.target_version_id)))?;
    let packs = load_summaries(&profile.source_packs)?;
    let (resolved, conflicts, converted_paths) = resolve_entries(profile, &packs)?;

    let mut out_files: BTreeMap<String, Vec<u8>> = BTreeMap::new();
    let mut warnings = Vec::new();
    let mut saw_legacy_glint = false;
    let mut saw_modern_glint = false;

    // Group needed entries by source pack so each ZIP archive is opened and scanned only ONCE.
    let mut by_pack: HashMap<String, Vec<(String, String)>> = HashMap::new();
    for entry in resolved.values() {
        by_pack
            .entry(entry.source_pack.clone())
            .or_default()
            .push((entry.source_entry_path.clone(), entry.output_path.clone()));
    }

    for (pack_path, pairs) in by_pack {
        let wanted: Vec<String> = pairs.iter().map(|(src, _)| src.clone()).collect();
        match read_pack_entries_bulk(Path::new(&pack_path), &wanted) {
            Ok(mut loaded) => {
                for (src_rel, out_rel) in pairs {
                    let norm_src = normalize_rel_path(&src_rel);
                    if let Some(data) = loaded.remove(&norm_src) {
                        if out_rel == "assets/minecraft/textures/misc/enchanted_item_glint.png" {
                            saw_legacy_glint = true;
                        } else if out_rel == "assets/minecraft/textures/misc/enchanted_glint_item.png"
                            || out_rel == "assets/minecraft/textures/misc/enchanted_glint_entity.png"
                        {
                            saw_modern_glint = true;
                        }
                        out_files.insert(out_rel, data);
                    } else {
                        warnings.push(format!("Pominięto {}: brak pliku w paczce", src_rel));
                    }
                }
            }
            Err(err) => {
                warnings.push(format!("Błąd odczytu paczki {}: {}", pack_path, err));
            }
        }
    }

    // Harmonize glints if target version expects split/legacy glint naming.
    if target.pack_format >= 13 && saw_legacy_glint {
        apply_glint_conversion(&mut out_files, 1, target.pack_format);
    } else if target.pack_format < 13 && saw_modern_glint {
        apply_glint_conversion(&mut out_files, 34, target.pack_format);
    }

    let mcmeta = rewrite_pack_mcmeta(
        None,
        target.pack_format,
        target.uses_min_max_format,
        target.minor_format,
        if profile.description.trim().is_empty() {
            "Paczka złożona w RCraft"
        } else {
            &profile.description
        },
    )?;
    out_files.insert("pack.mcmeta".into(), mcmeta);

    let total_files_written = write_pack(&out_files, output_path, export_format)?;

    Ok(MixResult {
        output_path: output_path.display().to_string(),
        total_files_written,
        conflicts_resolved: conflicts.len(),
        converted_paths,
        target_version_id: target.id,
        warnings,
    })
}

pub fn save_profile(profile: &MixProfile, path: &Path) -> Result<()> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    let json = serde_json::to_vec_pretty(profile)?;
    fs::write(path, json)?;
    Ok(())
}

pub fn load_profile(path: &Path) -> Result<MixProfile> {
    let data = fs::read(path)?;
    Ok(serde_json::from_slice(&data)?)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn resolves_cross_version_file_override_by_source_path() {
        let mut overrides = HashMap::new();
        overrides.insert(
            "assets/minecraft/textures/items/gold_sword.png".to_string(),
            "pack_a.zip".to_string(),
        );
        let profile = MixProfile {
            name: "Test".into(),
            description: "".into(),
            target_version_id: "1.21".into(),
            source_packs: vec!["pack_a.zip".into(), "pack_b.zip".into()],
            category_sources: HashMap::new(),
            file_overrides: overrides,
            disabled_categories: vec![],
        };
        let packs = vec![
            PackSummary {
                id: "a".into(),
                name: "A".into(),
                path: "pack_a.zip".into(),
                kind: mc_core::PackKind::Zip,
                description: "".into(),
                pack_format: Some(1),
                detected_version: "1.8".into(),
                icon_data_url: None,
                total_files: 1,
                total_bytes: 10,
                category_counts: HashMap::new(),
                entries: vec![mc_core::PackEntry {
                    path: "assets/minecraft/textures/items/gold_sword.png".into(),
                    size: 10,
                    category: ResourceCategory::SwordsAndTools,
                    is_image: true,
                }],
            },
            PackSummary {
                id: "b".into(),
                name: "B".into(),
                path: "pack_b.zip".into(),
                kind: mc_core::PackKind::Zip,
                description: "".into(),
                pack_format: Some(34),
                detected_version: "1.21".into(),
                icon_data_url: None,
                total_files: 1,
                total_bytes: 10,
                category_counts: HashMap::new(),
                entries: vec![mc_core::PackEntry {
                    path: "assets/minecraft/textures/item/golden_sword.png".into(),
                    size: 10,
                    category: ResourceCategory::SwordsAndTools,
                    is_image: true,
                }],
            },
        ];

        let (resolved, conflicts, _) = resolve_entries(&profile, &packs).unwrap();
        assert_eq!(conflicts.len(), 1);
        let entry = resolved
            .get("assets/minecraft/textures/item/golden_sword.png")
            .unwrap();
        assert_eq!(entry.source_pack, "pack_a.zip");
    }
}
