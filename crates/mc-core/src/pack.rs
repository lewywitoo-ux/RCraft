use std::collections::HashMap;
use std::fs::{self, File};
use std::io::Read;
use std::path::{Path, PathBuf};

use base64::engine::general_purpose::STANDARD as BASE64;
use base64::Engine;
use serde::{Deserialize, Serialize};
use walkdir::WalkDir;
use zip::ZipArchive;

use crate::error::{PackForgeError, Result};
use crate::version;

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Hash, PartialOrd, Ord)]
#[serde(rename_all = "camelCase")]
pub enum ResourceCategory {
    SwordsAndTools,
    Armor,
    Totem,
    CombatParticles,
    Glints,
    SkyAndEnv,
    GuiAndHud,
    Panorama,
    Paintings,
    Fonts,
    Blocks,
    Items,
    Entities,
    Particles,
    Audio,
    Models,
    Shaders,
    Other,
}

impl ResourceCategory {
    pub fn all() -> &'static [ResourceCategory] {
        &[
            Self::SwordsAndTools,
            Self::Armor,
            Self::Totem,
            Self::CombatParticles,
            Self::Glints,
            Self::SkyAndEnv,
            Self::GuiAndHud,
            Self::Panorama,
            Self::Paintings,
            Self::Fonts,
            Self::Blocks,
            Self::Items,
            Self::Entities,
            Self::Particles,
            Self::Audio,
            Self::Models,
            Self::Shaders,
            Self::Other,
        ]
    }

    pub fn label_pl(self) -> &'static str {
        match self {
            Self::SwordsAndTools => "Miecze i narzędzia",
            Self::Armor => "Zbroje",
            Self::Totem => "Totem",
            Self::CombatParticles => "Krytyki i uderzenia",
            Self::Glints => "Połysk (Glinty)",
            Self::SkyAndEnv => "Niebo i otoczenie",
            Self::GuiAndHud => "GUI i HUD",
            Self::Panorama => "Tło menu (Panorama)",
            Self::Paintings => "Obrazy",
            Self::Fonts => "Czcionki",
            Self::Blocks => "Bloki",
            Self::Items => "Przedmioty",
            Self::Entities => "Moby i byty",
            Self::Particles => "Cząsteczki (inne)",
            Self::Audio => "Dźwięki i płyty",
            Self::Models => "Modele i blockstates",
            Self::Shaders => "Shadery i obrysy",
            Self::Other => "Inne pliki",
        }
    }

    pub fn classify(normalized_path: &str) -> Self {
        let p = normalized_path.to_ascii_lowercase();

        if p.contains("/textures/gui/title/background/panorama") {
            return Self::Panorama;
        }
        if p.contains("/textures/misc/enchant") && p.contains("glint") {
            return Self::Glints;
        }
        if p.contains("/textures/painting/") {
            return Self::Paintings;
        }
        if p.contains("totem_of_undying") || p.ends_with("/totem.png") {
            return Self::Totem;
        }
        if p.contains("/optifine/sky/")
            || p.contains("/mcpatcher/sky/")
            || p.contains("/textures/environment/")
        {
            return Self::SkyAndEnv;
        }
        if p.contains("/textures/gui/") {
            return Self::GuiAndHud;
        }
        if p.contains("/textures/font/") || p.contains("/font/") {
            return Self::Fonts;
        }
        if p.contains("/textures/models/armor/")
            || p.contains("/textures/entity/equipment/")
            || (p.contains("/textures/item/") || p.contains("/textures/items/"))
                && (p.contains("_helmet")
                    || p.contains("_chestplate")
                    || p.contains("_leggings")
                    || p.contains("_boots")
                    || p.contains("elytra"))
        {
            return Self::Armor;
        }
        if (p.contains("/textures/item/") || p.contains("/textures/items/"))
            && (p.contains("sword")
                || p.contains("pickaxe")
                || p.contains("axe")
                || p.contains("shovel")
                || p.contains("hoe")
                || p.contains("bow")
                || p.contains("crossbow")
                || p.contains("trident")
                || p.contains("shield")
                || p.contains("mace")
                || p.contains("fishing_rod"))
        {
            return Self::SwordsAndTools;
        }
        if p.contains("/textures/block/") || p.contains("/textures/blocks/") {
            return Self::Blocks;
        }
        if p.contains("/textures/item/") || p.contains("/textures/items/") {
            return Self::Items;
        }
        if p.contains("/textures/entity/") {
            return Self::Entities;
        }
        if p.contains("/textures/particle/")
            && (p.contains("critical_hit")
                || p.contains("enchanted_hit")
                || p.contains("sweep_")
                || p.ends_with("/damage.png")
                || p.ends_with("/crit.png")
                || p.ends_with("/magic_crit.png")
                || p.ends_with("/particles.png"))
        {
            return Self::CombatParticles;
        }
        if p.contains("/textures/particle/") {
            return Self::Particles;
        }
        if p.contains("/sounds/") || p.ends_with("sounds.json") || p.ends_with(".ogg") {
            return Self::Audio;
        }
        if p.contains("/models/") || p.contains("/blockstates/") || p.contains("/items/") {
            return Self::Models;
        }
        if p.contains("/shaders/") {
            return Self::Shaders;
        }

        Self::Other
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum PackKind {
    Directory,
    Zip,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PackEntry {
    pub path: String,
    pub size: u64,
    pub category: ResourceCategory,
    pub is_image: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PackSummary {
    pub id: String,
    pub name: String,
    pub path: String,
    pub kind: PackKind,
    pub description: String,
    pub pack_format: Option<u32>,
    pub detected_version: String,
    pub icon_data_url: Option<String>,
    pub total_files: usize,
    pub total_bytes: u64,
    pub category_counts: HashMap<ResourceCategory, usize>,
    pub entries: Vec<PackEntry>,
}

/// Normalize archive/filesystem relative paths to forward-slash paths with no leading slash.
pub fn normalize_rel_path(path: &str) -> String {
    path.replace('\\', "/")
        .trim_start_matches("./")
        .trim_start_matches('/')
        .to_string()
}

/// Detect junk / third-party signature files that must never be indexed or exported into packs
/// (e.g. `.lisia-nora` site watermarks, macOS metadata, Windows thumbnail caches).
pub fn is_ignored_pack_file(path: &str) -> bool {
    let norm = normalize_rel_path(path);
    if norm.is_empty() {
        return true;
    }
    let lower = norm.to_ascii_lowercase();
    if lower.starts_with("__macosx/") || lower.contains("/__macosx/") {
        return true;
    }
    let trimmed = lower.trim_matches('/');
    if trimmed.split('/').any(|seg| seg.contains("lisia-nora")) {
        return true;
    }
    let file_name = trimmed.rsplit('/').next().unwrap_or(trimmed);
    if file_name == ".ds_store"
        || file_name == "thumbs.db"
        || file_name == "ehthumbs.db"
        || file_name == "ehthumbs_vista.db"
        || file_name == "desktop.ini"
        || file_name == "icon\r"
        || file_name == ".gitignore"
        || file_name == ".gitkeep"
        || file_name == ".gitattributes"
        || file_name.starts_with("._")
    {
        return true;
    }
    false
}

/// Detect a shared top-level wrapper folder inside a ZIP (e.g. `MyPack/pack.mcmeta`),
/// ignoring `__MACOSX/` and other junk metadata entries.
fn detect_zip_prefix(names: &[String]) -> Option<String> {
    let valid: Vec<&String> = names.iter().filter(|n| !is_ignored_pack_file(n)).collect();
    if valid.iter().any(|n| n.eq_ignore_ascii_case("pack.mcmeta")) {
        return None;
    }
    // Prefer the shallowest valid `.../pack.mcmeta` so nested example packs don't hijack the root.
    let candidate = valid
        .iter()
        .filter(|n| n.to_ascii_lowercase().ends_with("/pack.mcmeta"))
        .min_by_key(|n| n.matches('/').count())?;
    let idx = candidate.rfind('/')?;
    Some(candidate[..=idx].to_string())
}

fn extract_description(value: &serde_json::Value) -> String {
    match value {
        serde_json::Value::String(s) => strip_mc_codes(s),
        serde_json::Value::Object(map) => {
            let mut out = String::new();
            if let Some(text) = map.get("text").and_then(|v| v.as_str()) {
                out.push_str(&strip_mc_codes(text));
            }
            if let Some(extra) = map.get("extra").and_then(|v| v.as_array()) {
                for item in extra {
                    out.push_str(&extract_description(item));
                }
            }
            out
        }
        serde_json::Value::Array(arr) => arr
            .iter()
            .map(extract_description)
            .collect::<Vec<_>>()
            .join(""),
        _ => String::new(),
    }
}

fn strip_mc_codes(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    let mut chars = input.chars().peekable();
    while let Some(ch) = chars.next() {
        if ch == '§' {
            let _ = chars.next();
            continue;
        }
        out.push(ch);
    }
    out.trim().to_string()
}

/// Strip a leading UTF-8 BOM (`EF BB BF`) produced by some Windows text editors.
pub fn strip_utf8_bom(bytes: &[u8]) -> &[u8] {
    bytes.strip_prefix(&[0xEF, 0xBB, 0xBF]).unwrap_or(bytes)
}

fn parse_mcmeta(bytes: &[u8]) -> (Option<u32>, String) {
    let parsed: serde_json::Value = match serde_json::from_slice(strip_utf8_bom(bytes)) {
        Ok(v) => v,
        Err(_) => return (None, String::new()),
    };
    let pack = match parsed.get("pack") {
        Some(p) => p,
        None => return (None, String::new()),
    };
    let pack_format = pack
        .get("pack_format")
        .and_then(|v| match v {
            serde_json::Value::Number(n) => n.as_u64().map(|x| x as u32),
            serde_json::Value::Array(a) => a.first()?.as_u64().map(|x| x as u32),
            _ => None,
        })
        .or_else(|| {
            pack.get("min_format").and_then(|v| match v {
                serde_json::Value::Number(n) => n.as_u64().map(|x| x as u32),
                serde_json::Value::Array(a) => a.first()?.as_u64().map(|x| x as u32),
                _ => None,
            })
        })
        .or_else(|| {
            pack.get("supported_formats").and_then(|v| match v {
                serde_json::Value::Number(n) => n.as_u64().map(|x| x as u32),
                serde_json::Value::Array(a) => a.first()?.as_u64().map(|x| x as u32),
                serde_json::Value::Object(m) => m.get("min_inclusive")?.as_u64().map(|x| x as u32),
                _ => None,
            })
        });
    let description = pack
        .get("description")
        .map(extract_description)
        .unwrap_or_default();
    (pack_format, description)
}

fn png_to_data_url(bytes: &[u8]) -> String {
    format!("data:image/png;base64,{}", BASE64.encode(bytes))
}

fn is_image_path(path: &str) -> bool {
    let lower = path.to_ascii_lowercase();
    lower.ends_with(".png") || lower.ends_with(".jpg") || lower.ends_with(".jpeg")
}

fn make_pack_id(path: &Path) -> String {
    use std::hash::{Hash, Hasher};
    let mut hasher = std::collections::hash_map::DefaultHasher::new();
    path.to_string_lossy().hash(&mut hasher);
    format!("pack-{:x}", hasher.finish())
}

pub fn load_pack_summary(path: &Path) -> Result<PackSummary> {
    if !path.exists() {
        return Err(PackForgeError::PackNotFound(path.display().to_string()));
    }

    if path.is_dir() {
        load_dir_summary(path)
    } else if path
        .extension()
        .map(|e| e.eq_ignore_ascii_case("zip"))
        .unwrap_or(false)
    {
        load_zip_summary(path)
    } else {
        Err(PackForgeError::UnsupportedSource(
            path.display().to_string(),
        ))
    }
}

fn load_dir_summary(dir: &Path) -> Result<PackSummary> {
    let mut entries = Vec::new();
    let mut category_counts: HashMap<ResourceCategory, usize> = HashMap::new();
    let mut total_bytes = 0u64;

    for item in WalkDir::new(dir).follow_links(false).into_iter().filter_map(|e| e.ok()) {
        if !item.file_type().is_file() {
            continue;
        }
        let rel = match item.path().strip_prefix(dir) {
            Ok(r) => normalize_rel_path(&r.to_string_lossy()),
            Err(_) => continue,
        };
        if is_ignored_pack_file(&rel) {
            continue;
        }
        let size = item.metadata().map(|m| m.len()).unwrap_or(0);
        let category = ResourceCategory::classify(&rel);
        total_bytes += size;
        *category_counts.entry(category).or_insert(0) += 1;
        entries.push(PackEntry {
            is_image: is_image_path(&rel),
            path: rel,
            size,
            category,
        });
    }
    entries.sort_by(|a, b| a.path.cmp(&b.path));

    let mcmeta_bytes = fs::read(dir.join("pack.mcmeta")).ok();
    let (pack_format, description) = mcmeta_bytes
        .as_deref()
        .map(parse_mcmeta)
        .unwrap_or((None, String::new()));
    let icon_data_url = fs::read(dir.join("pack.png"))
        .ok()
        .map(|b| png_to_data_url(&b));

    let name = dir
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_else(|| "Folder".into());
    let detected_version = pack_format
        .and_then(version::find_by_format)
        .map(|v| v.label)
        .unwrap_or_else(|| "Nieznana".into());

    Ok(PackSummary {
        id: make_pack_id(dir),
        name,
        path: dir.display().to_string(),
        kind: PackKind::Directory,
        description,
        pack_format,
        detected_version,
        icon_data_url,
        total_files: entries.len(),
        total_bytes,
        category_counts,
        entries,
    })
}

fn load_zip_summary(zip_path: &Path) -> Result<PackSummary> {
    let file = File::open(zip_path)?;
    let mut archive = ZipArchive::new(file)?;

    let mut raw_names = Vec::with_capacity(archive.len());
    for i in 0..archive.len() {
        if let Ok(entry) = archive.by_index(i) {
            if !entry.is_dir() {
                raw_names.push(normalize_rel_path(entry.name()));
            }
        }
    }
    let prefix = detect_zip_prefix(&raw_names);

    let mut entries = Vec::new();
    let mut category_counts: HashMap<ResourceCategory, usize> = HashMap::new();
    let mut total_bytes = 0u64;
    let mut mcmeta_bytes: Option<Vec<u8>> = None;
    let mut icon_bytes: Option<Vec<u8>> = None;

    for i in 0..archive.len() {
        let mut entry = archive.by_index(i)?;
        if entry.is_dir() {
            continue;
        }
        let raw = normalize_rel_path(entry.name());
        if is_ignored_pack_file(&raw) {
            continue;
        }
        let rel = match &prefix {
            Some(pref) => match raw.strip_prefix(pref) {
                Some(stripped) => stripped.to_string(),
                None => continue,
            },
            None => raw,
        };
        if is_ignored_pack_file(&rel) {
            continue;
        }

        if rel.eq_ignore_ascii_case("pack.mcmeta") {
            let mut buf = Vec::new();
            entry.read_to_end(&mut buf)?;
            mcmeta_bytes = Some(buf);
        } else if rel.eq_ignore_ascii_case("pack.png") {
            let mut buf = Vec::new();
            entry.read_to_end(&mut buf)?;
            icon_bytes = Some(buf);
        }

        let size = entry.size();
        let category = ResourceCategory::classify(&rel);
        total_bytes += size;
        *category_counts.entry(category).or_insert(0) += 1;
        entries.push(PackEntry {
            is_image: is_image_path(&rel),
            path: rel,
            size,
            category,
        });
    }
    entries.sort_by(|a, b| a.path.cmp(&b.path));

    let (pack_format, description) = mcmeta_bytes
        .as_deref()
        .map(parse_mcmeta)
        .unwrap_or((None, String::new()));
    let icon_data_url = icon_bytes.as_deref().map(png_to_data_url);

    let name = zip_path
        .file_stem()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_else(|| "Paczka".into());
    let detected_version = pack_format
        .and_then(version::find_by_format)
        .map(|v| v.label)
        .unwrap_or_else(|| "Nieznana".into());

    Ok(PackSummary {
        id: make_pack_id(zip_path),
        name,
        path: zip_path.display().to_string(),
        kind: PackKind::Zip,
        description,
        pack_format,
        detected_version,
        icon_data_url,
        total_files: entries.len(),
        total_bytes,
        category_counts,
        entries,
    })
}

/// Read all files of a pack into memory (or a single file by relative path).
pub fn read_entry_bytes(pack_path: &Path, rel_path: &str) -> Result<Vec<u8>> {
    let target = normalize_rel_path(rel_path);
    if pack_path.is_dir() {
        let full = pack_path.join(&target);
        if !full.exists() {
            return Err(PackForgeError::EntryNotFound(target));
        }
        return Ok(fs::read(full)?);
    }

    let file = File::open(pack_path)?;
    let mut archive = ZipArchive::new(file)?;
    let mut raw_names = Vec::with_capacity(archive.len());
    for i in 0..archive.len() {
        if let Ok(entry) = archive.by_index(i) {
            if !entry.is_dir() {
                raw_names.push(normalize_rel_path(entry.name()));
            }
        }
    }
    let prefix = detect_zip_prefix(&raw_names);

    for i in 0..archive.len() {
        let mut entry = archive.by_index(i)?;
        if entry.is_dir() {
            continue;
        }
        let raw = normalize_rel_path(entry.name());
        let rel = match &prefix {
            Some(pref) => match raw.strip_prefix(pref) {
                Some(s) => s.to_string(),
                None => continue,
            },
            None => raw,
        };
        if rel == target {
            let mut buf = Vec::new();
            entry.read_to_end(&mut buf)?;
            return Ok(buf);
        }
    }

    Err(PackForgeError::EntryNotFound(target))
}

/// Read many entries from a single pack (folder or ZIP) opening the archive only ONCE.
pub fn read_pack_entries_bulk(
    pack_path: &Path,
    wanted_paths: &[String],
) -> Result<HashMap<String, Vec<u8>>> {
    let mut out = HashMap::with_capacity(wanted_paths.len());
    if wanted_paths.is_empty() {
        return Ok(out);
    }

    if pack_path.is_dir() {
        for raw in wanted_paths {
            let norm = normalize_rel_path(raw);
            if let Ok(bytes) = fs::read(pack_path.join(&norm)) {
                out.insert(norm, bytes);
            }
        }
        return Ok(out);
    }

    let wanted: std::collections::HashSet<String> = wanted_paths
        .iter()
        .map(|s| normalize_rel_path(s))
        .collect();
    let file = File::open(pack_path)?;
    let mut archive = ZipArchive::new(file)?;

    let mut raw_names = Vec::with_capacity(archive.len());
    for i in 0..archive.len() {
        if let Ok(entry) = archive.by_index(i) {
            if !entry.is_dir() {
                raw_names.push(normalize_rel_path(entry.name()));
            }
        }
    }
    let prefix = detect_zip_prefix(&raw_names);

    for i in 0..archive.len() {
        let mut entry = match archive.by_index(i) {
            Ok(e) => e,
            Err(_) => continue,
        };
        if entry.is_dir() {
            continue;
        }
        let raw = normalize_rel_path(entry.name());
        let rel = match &prefix {
            Some(pref) => match raw.strip_prefix(pref) {
                Some(s) => s.to_string(),
                None => continue,
            },
            None => raw,
        };
        if is_ignored_pack_file(&rel) || !wanted.contains(&rel) {
            continue;
        }
        let mut buf = Vec::with_capacity(entry.size() as usize);
        if entry.read_to_end(&mut buf).is_ok() {
            out.insert(rel, buf);
        }
    }

    Ok(out)
}

/// Read EVERY file from a pack (folder or ZIP) in a single sequential pass.
pub fn read_all_pack_entries(pack_path: &Path) -> Result<std::collections::BTreeMap<String, Vec<u8>>> {
    let mut out = std::collections::BTreeMap::new();
    if !pack_path.exists() {
        return Err(PackForgeError::PackNotFound(pack_path.display().to_string()));
    }

    if pack_path.is_dir() {
        for item in WalkDir::new(pack_path)
            .follow_links(false)
            .into_iter()
            .filter_map(|e| e.ok())
        {
            if !item.file_type().is_file() {
                continue;
            }
            let rel = match item.path().strip_prefix(pack_path) {
                Ok(r) => normalize_rel_path(&r.to_string_lossy()),
                Err(_) => continue,
            };
            if is_ignored_pack_file(&rel) {
                continue;
            }
            if let Ok(bytes) = fs::read(item.path()) {
                out.insert(rel, bytes);
            }
        }
        return Ok(out);
    }

    let file = File::open(pack_path)?;
    let mut archive = ZipArchive::new(file)?;
    let mut raw_names = Vec::with_capacity(archive.len());
    for i in 0..archive.len() {
        if let Ok(entry) = archive.by_index(i) {
            if !entry.is_dir() {
                raw_names.push(normalize_rel_path(entry.name()));
            }
        }
    }
    let prefix = detect_zip_prefix(&raw_names);

    for i in 0..archive.len() {
        let mut entry = match archive.by_index(i) {
            Ok(e) => e,
            Err(_) => continue,
        };
        if entry.is_dir() {
            continue;
        }
        let raw = normalize_rel_path(entry.name());
        if is_ignored_pack_file(&raw) {
            continue;
        }
        let rel = match &prefix {
            Some(pref) => match raw.strip_prefix(pref) {
                Some(s) => s.to_string(),
                None => continue,
            },
            None => raw,
        };
        if is_ignored_pack_file(&rel) {
            continue;
        }
        let mut buf = Vec::with_capacity(entry.size() as usize);
        if entry.read_to_end(&mut buf).is_ok() {
            out.insert(rel, buf);
        }
    }

    Ok(out)
}

/// Return a base64 data URL preview for an image file inside a pack.
pub fn read_image_preview(pack_path: &Path, rel_path: &str) -> Result<String> {
    let bytes = read_entry_bytes(pack_path, rel_path)?;
    Ok(bytes_to_image_data_url(&bytes, rel_path))
}

fn bytes_to_image_data_url(bytes: &[u8], rel_path: &str) -> String {
    let lower = rel_path.to_ascii_lowercase();
    let mime = if lower.ends_with(".jpg") || lower.ends_with(".jpeg") {
        "image/jpeg"
    } else {
        "image/png"
    };
    format!("data:{};base64,{}", mime, BASE64.encode(bytes))
}

/// Batch-read base64 image previews grouped per pack so each ZIP archive is opened only once.
/// Returns a map keyed by `"{pack_path}||{normalized_rel_path}"`.
pub fn read_image_previews(requests: &[(PathBuf, String)]) -> HashMap<String, String> {
    let mut grouped: HashMap<PathBuf, Vec<String>> = HashMap::new();
    for (pack_path, rel_path) in requests {
        let norm = normalize_rel_path(rel_path);
        grouped.entry(pack_path.clone()).or_default().push(norm);
    }

    let mut out = HashMap::new();
    for (pack_path, rels) in grouped {
        if pack_path.is_dir() {
            for rel in rels {
                if let Ok(bytes) = fs::read(pack_path.join(&rel)) {
                    let key = format!("{}||{}", pack_path.display(), rel);
                    out.insert(key, bytes_to_image_data_url(&bytes, &rel));
                }
            }
            continue;
        }

        let file = match File::open(&pack_path) {
            Ok(f) => f,
            Err(_) => continue,
        };
        let mut archive = match ZipArchive::new(file) {
            Ok(a) => a,
            Err(_) => continue,
        };

        let mut raw_names = Vec::with_capacity(archive.len());
        for i in 0..archive.len() {
            if let Ok(entry) = archive.by_index(i) {
                if !entry.is_dir() {
                    raw_names.push(normalize_rel_path(entry.name()));
                }
            }
        }
        let prefix = detect_zip_prefix(&raw_names);
        let wanted: std::collections::HashSet<String> = rels.into_iter().collect();

        for i in 0..archive.len() {
            let mut entry = match archive.by_index(i) {
                Ok(e) => e,
                Err(_) => continue,
            };
            if entry.is_dir() {
                continue;
            }
            let raw = normalize_rel_path(entry.name());
            let rel = match &prefix {
                Some(pref) => match raw.strip_prefix(pref) {
                    Some(s) => s.to_string(),
                    None => continue,
                },
                None => raw,
            };
            if !wanted.contains(&rel) {
                continue;
            }
            let mut buf = Vec::new();
            if entry.read_to_end(&mut buf).is_ok() {
                let key = format!("{}||{}", pack_path.display(), rel);
                out.insert(key, bytes_to_image_data_url(&buf, &rel));
            }
        }
    }
    out
}

/// Detect the default Minecraft resourcepacks folder on this computer.
pub fn detect_resourcepacks_dir() -> Option<PathBuf> {
    #[cfg(target_os = "windows")]
    {
        if let Some(roaming) = dirs::data_dir() {
            let p = roaming.join(".minecraft").join("resourcepacks");
            if p.exists() {
                return Some(p);
            }
        }
    }
    #[cfg(target_os = "macos")]
    {
        if let Some(home) = dirs::home_dir() {
            let p = home
                .join("Library")
                .join("Application Support")
                .join("minecraft")
                .join("resourcepacks");
            if p.exists() {
                return Some(p);
            }
        }
    }
    #[cfg(target_os = "linux")]
    {
        if let Some(home) = dirs::home_dir() {
            let p = home.join(".minecraft").join("resourcepacks");
            if p.exists() {
                return Some(p);
            }
        }
    }
    None
}

/// Scan a directory (such as `.minecraft/resourcepacks`) for valid pack folders and ZIP files.
pub fn scan_packs_in_dir(dir: &Path) -> Result<Vec<PackSummary>> {
    if !dir.is_dir() {
        return Err(PackForgeError::PackNotFound(dir.display().to_string()));
    }
    let mut results = Vec::new();
    for entry in fs::read_dir(dir)? {
        let entry = match entry {
            Ok(e) => e,
            Err(_) => continue,
        };
        let path = entry.path();
        if path.is_dir() && path.join("pack.mcmeta").exists() {
            if let Ok(summary) = load_pack_summary(&path) {
                results.push(summary);
            }
        } else if path
            .extension()
            .map(|e| e.eq_ignore_ascii_case("zip"))
            .unwrap_or(false)
        {
            if let Ok(summary) = load_pack_summary(&path) {
                results.push(summary);
            }
        }
    }
    results.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    Ok(results)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detect_zip_prefix_ignores_macosx_and_picks_shallowest() {
        let names = vec![
            "__MACOSX/MyPack/pack.mcmeta".to_string(),
            "MyPack/sub/example/pack.mcmeta".to_string(),
            "MyPack/pack.mcmeta".to_string(),
            "MyPack/assets/minecraft/textures/item/totem_of_undying.png".to_string(),
        ];
        assert_eq!(detect_zip_prefix(&names), Some("MyPack/".to_string()));
    }

    #[test]
    fn parse_mcmeta_handles_utf8_bom() {
        let bom_mcmeta = b"\xEF\xBB\xBF{\"pack\":{\"pack_format\":46,\"description\":\"\xc2\xa76RCraft BOM\"}}";
        let (fmt, desc) = parse_mcmeta(bom_mcmeta);
        assert_eq!(fmt, Some(46));
        assert_eq!(desc, "RCraft BOM");
    }
}
