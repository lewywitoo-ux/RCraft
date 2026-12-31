use std::collections::{BTreeMap, HashMap};
use std::io::Cursor;
use std::path::Path;
use std::sync::OnceLock;

use image::imageops::crop_imm;
use image::{ImageFormat, RgbaImage};
use mc_core::{
    find_by_id, is_ignored_pack_file, load_pack_summary, normalize_rel_path, read_all_pack_entries,
    write_pack, ExportFormat, PackForgeError, Result,
};
use serde::{Deserialize, Serialize};

const RULES_JSON: &str = include_str!("rules.json");

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct DirectoryRename {
    from_format: u32,
    old_prefix: String,
    new_prefix: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct FileRename {
    from_format: u32,
    old: String,
    new: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct HudSpriteSplit {
    sprite: String,
    x: u32,
    y: u32,
    w: u32,
    h: u32,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct RulesFile {
    directory_renames: Vec<DirectoryRename>,
    file_renames: Vec<FileRename>,
    hud_icon_splits: Vec<HudSpriteSplit>,
    widget_splits: Vec<HudSpriteSplit>,
}

struct CachedRules {
    raw: RulesFile,
    legacy_up: HashMap<String, (u32, String)>,
    legacy_down: HashMap<String, (u32, String)>,
}

fn rules_cache() -> &'static CachedRules {
    static CACHE: OnceLock<CachedRules> = OnceLock::new();
    CACHE.get_or_init(|| {
        let raw: RulesFile =
            serde_json::from_str(RULES_JSON).expect("Embedded rules.json must be valid");
        let mut legacy_up = HashMap::new();
        let mut legacy_down = HashMap::new();
        for rename in &raw.file_renames {
            if rename.from_format <= 4 {
                legacy_up
                    .entry(rename.old.clone())
                    .or_insert_with(|| (rename.from_format, rename.new.clone()));
            }
        }
        for rename in raw.file_renames.iter().rev() {
            if rename.from_format <= 4 {
                legacy_down
                    .entry(rename.new.clone())
                    .or_insert_with(|| (rename.from_format, rename.old.clone()));
            }
        }
        CachedRules {
            raw,
            legacy_up,
            legacy_down,
        }
    })
}

fn load_rules() -> &'static RulesFile {
    &rules_cache().raw
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConversionReport {
    pub source_name: String,
    pub source_format: u32,
    pub target_version_id: String,
    pub target_format: u32,
    pub output_path: String,
    pub total_files_written: usize,
    pub renamed_paths: usize,
    pub generated_sprites: usize,
    pub glint_conversions: usize,
    pub mcmeta_updated: bool,
    pub notices: Vec<String>,
    pub sample_renames: Vec<String>,
}

/// Convert a single relative path between `source_format` and `target_format` using cached rules.
pub fn map_path_for_version(path: &str, source_format: u32, target_format: u32) -> String {
    let cache = rules_cache();
    let rules = &cache.raw;
    let mut current = normalize_rel_path(path);

    if source_format < target_format {
        // 1) Legacy file renames matching pre-flattening paths (fromFormat <= 4) — O(1) lookup
        if let Some((fmt, new_path)) = cache.legacy_up.get(&current) {
            if source_format < *fmt && target_format >= *fmt {
                current = new_path.clone();
            }
        }
        // 2) Directory renames (e.g. blocks/ -> block/, items/ -> item/)
        for dir in &rules.directory_renames {
            if source_format < dir.from_format
                && target_format >= dir.from_format
                && dir.old_prefix != dir.new_prefix
            {
                if let Some(rest) = current.strip_prefix(&dir.old_prefix) {
                    current = format!("{}{}", dir.new_prefix, rest);
                }
            }
        }
        // 3) Post-flattening file renames (e.g. block/grass.png -> block/short_grass.png)
        for rename in &rules.file_renames {
            if rename.from_format > 4
                && source_format < rename.from_format
                && target_format >= rename.from_format
                && current == rename.old
            {
                current = rename.new.clone();
            }
        }
    } else if source_format > target_format {
        // 1) Reverse post-flattening file renames (e.g. short_grass -> grass)
        for rename in rules.file_renames.iter().rev() {
            if rename.from_format > 4
                && source_format >= rename.from_format
                && target_format < rename.from_format
                && current == rename.new
            {
                current = rename.old.clone();
            }
        }
        // 2) Reverse legacy file renames (items/blocks -> old names) — O(1) lookup
        if let Some((fmt, old_path)) = cache.legacy_down.get(&current) {
            if source_format >= *fmt && target_format < *fmt {
                return old_path.clone();
            }
        }
        // 3) Reverse directory renames (block/ -> blocks/, item/ -> items/)
        for dir in rules.directory_renames.iter().rev() {
            if source_format >= dir.from_format
                && target_format < dir.from_format
                && dir.old_prefix != dir.new_prefix
            {
                if let Some(rest) = current.strip_prefix(&dir.new_prefix) {
                    current = format!("{}{}", dir.old_prefix, rest);
                }
            }
        }
    }

    current
}

/// Rewrite `pack.mcmeta` for the target version, adding `min_format`/`max_format` when required (1.21.9+ / 26.x).
pub fn rewrite_pack_mcmeta(
    existing: Option<&[u8]>,
    target_format: u32,
    uses_min_max: bool,
    minor_format: Option<u32>,
    fallback_desc: &str,
) -> Result<Vec<u8>> {
    let mut json: serde_json::Value = existing
        .and_then(|b| {
            let clean = b.strip_prefix(&[0xEF, 0xBB, 0xBF]).unwrap_or(b);
            serde_json::from_slice(clean).ok()
        })
        .unwrap_or_else(|| {
            serde_json::json!({
                "pack": {
                    "description": fallback_desc
                }
            })
        });

    if let Some(pack_obj) = json
        .as_object_mut()
        .and_then(|root| root.entry("pack").or_insert_with(|| serde_json::json!({})).as_object_mut())
    {
        pack_obj.insert("pack_format".into(), serde_json::json!(target_format));
        if uses_min_max {
            let minor = minor_format.unwrap_or(0);
            pack_obj.insert("min_format".into(), serde_json::json!([target_format, minor]));
            pack_obj.insert("max_format".into(), serde_json::json!([target_format, minor]));
        } else {
            pack_obj.remove("min_format");
            pack_obj.remove("max_format");
        }
        if !pack_obj.contains_key("description") {
            pack_obj.insert("description".into(), serde_json::json!(fallback_desc));
        }
    }

    Ok(serde_json::to_vec_pretty(&json)?)
}

fn split_atlas(bytes: &[u8], specs: &[HudSpriteSplit]) -> Vec<(String, Vec<u8>)> {
    let img = match image::load_from_memory(bytes) {
        Ok(i) => i.to_rgba8(),
        Err(_) => return Vec::new(),
    };
    let (w, h) = img.dimensions();
    if w == 0 || h == 0 {
        return Vec::new();
    }
    let scale_x = w as f32 / 256.0;
    let scale_y = h as f32 / 256.0;
    let mut output = Vec::new();

    for spec in specs {
        let sx = (spec.x as f32 * scale_x).round() as u32;
        let sy = (spec.y as f32 * scale_y).round() as u32;
        let sw = (spec.w as f32 * scale_x).round().max(1.0) as u32;
        let sh = (spec.h as f32 * scale_y).round().max(1.0) as u32;
        if sx + sw > w || sy + sh > h {
            continue;
        }
        let cropped: RgbaImage = crop_imm(&img, sx, sy, sw, sh).to_image();
        let mut buf = Cursor::new(Vec::new());
        if cropped.write_to(&mut buf, ImageFormat::Png).is_ok() {
            output.push((spec.sprite.clone(), buf.into_inner()));
        }
    }

    output
}

/// Split legacy `assets/minecraft/textures/gui/icons.png` into 1.20.2+ individual HUD sprites.
pub fn split_icons_atlas(bytes: &[u8]) -> Vec<(String, Vec<u8>)> {
    let rules = load_rules();
    split_atlas(bytes, &rules.hud_icon_splits)
}

/// Split legacy `assets/minecraft/textures/gui/widgets.png` into 1.20.2+ hotbar and button sprites.
pub fn split_widgets_atlas(bytes: &[u8]) -> Vec<(String, Vec<u8>)> {
    let rules = load_rules();
    split_atlas(bytes, &rules.widget_splits)
}

/// Split legacy `assets/minecraft/textures/particle/particles.png` (128x128 base)
/// into modern 1.14+ critical/enchanted hit sprites (tiles 65, 66, 67).
pub fn split_combat_particles_atlas(bytes: &[u8]) -> Vec<(String, Vec<u8>)> {
    let img = match image::load_from_memory(bytes) {
        Ok(i) => i.to_rgba8(),
        Err(_) => return Vec::new(),
    };
    let (w, h) = img.dimensions();
    if w < 16 || h < 16 {
        return Vec::new();
    }
    let scale_x = w as f32 / 128.0;
    let scale_y = h as f32 / 128.0;
    let tiles = [
        ("assets/minecraft/textures/particle/critical_hit.png", 8u32, 32u32, 8u32, 8u32),
        ("assets/minecraft/textures/particle/enchanted_hit.png", 16u32, 32u32, 8u32, 8u32),
        ("assets/minecraft/textures/particle/damage.png", 24u32, 32u32, 8u32, 8u32),
    ];
    let mut output = Vec::new();
    for (sprite, x, y, tw, th) in tiles {
        let sx = (x as f32 * scale_x).round() as u32;
        let sy = (y as f32 * scale_y).round() as u32;
        let sw = (tw as f32 * scale_x).round().max(1.0) as u32;
        let sh = (th as f32 * scale_y).round().max(1.0) as u32;
        if sx + sw > w || sy + sh > h {
            continue;
        }
        let cropped: RgbaImage = crop_imm(&img, sx, sy, sw, sh).to_image();
        let mut buf = Cursor::new(Vec::new());
        if cropped.write_to(&mut buf, ImageFormat::Png).is_ok() {
            output.push((sprite.to_string(), buf.into_inner()));
        }
    }
    output
}

/// Apply glint file duplication/merge between `< 1.19.4` (format < 13) and `>= 1.19.4` (format >= 13).
pub fn apply_glint_conversion(
    files: &mut BTreeMap<String, Vec<u8>>,
    source_format: u32,
    target_format: u32,
) -> usize {
    let legacy = "assets/minecraft/textures/misc/enchanted_item_glint.png";
    let modern_item = "assets/minecraft/textures/misc/enchanted_glint_item.png";
    let modern_entity = "assets/minecraft/textures/misc/enchanted_glint_entity.png";
    let mut changes = 0;

    if source_format < 13 && target_format >= 13 {
        if let Some(data) = files.remove(legacy) {
            files.entry(modern_item.into()).or_insert_with(|| data.clone());
            files.entry(modern_entity.into()).or_insert(data);
            changes += 1;
        }
    } else if source_format >= 13 && target_format < 13 {
        let picked = files
            .get(modern_item)
            .cloned()
            .or_else(|| files.get(modern_entity).cloned());
        if let Some(data) = picked {
            files.entry(legacy.into()).or_insert(data);
            changes += 1;
        }
    }

    changes
}

/// Convert an entire pack (folder or ZIP) to `target_version_id`, writing a fresh copy.
pub fn convert_pack(
    source_path: &Path,
    target_version_id: &str,
    output_path: &Path,
    export_format: ExportFormat,
    split_hud_sprites: bool,
) -> Result<ConversionReport> {
    let target = find_by_id(target_version_id)
        .ok_or_else(|| PackForgeError::InvalidInput(format!("Nieznana wersja: {}", target_version_id)))?;

    let summary = load_pack_summary(source_path)?;
    let source_format = summary.pack_format.unwrap_or(1);

    // Single sequential pass reading the entire source archive / folder once (huge speedup over per-entry opens).
    let all_entries = read_all_pack_entries(source_path)?;

    let mut out_files: BTreeMap<String, Vec<u8>> = BTreeMap::new();
    let mut renamed_paths = 0usize;
    let mut generated_hud_sprites = 0usize;
    let mut generated_widget_sprites = 0usize;
    let mut generated_particle_sprites = 0usize;
    let mut armor_migrations = 0usize;
    let mut sample_renames = Vec::new();
    let mut notices = Vec::new();
    let mut mcmeta_source: Option<Vec<u8>> = None;

    for (rel_path, data) in all_entries {
        if is_ignored_pack_file(&rel_path) {
            continue;
        }
        if rel_path.eq_ignore_ascii_case("pack.mcmeta") {
            mcmeta_source = Some(data);
            continue;
        }

        let mapped = map_path_for_version(&rel_path, source_format, target.pack_format);
        if mapped != rel_path {
            renamed_paths += 1;
            if rel_path.contains("/models/armor/") || mapped.contains("/models/armor/") {
                armor_migrations += 1;
            }
            if sample_renames.len() < 12 {
                sample_renames.push(format!("{} -> {}", rel_path, mapped));
            }
        }

        // Split legacy icons.png and widgets.png into 1.20.2+ sprites when requested
        if split_hud_sprites && source_format < 18 && target.pack_format >= 18 {
            if rel_path == "assets/minecraft/textures/gui/icons.png" {
                let sprites = split_icons_atlas(&data);
                generated_hud_sprites += sprites.len();
                for (sprite_path, sprite_bytes) in sprites {
                    out_files.entry(sprite_path).or_insert(sprite_bytes);
                }
            } else if rel_path == "assets/minecraft/textures/gui/widgets.png" {
                let sprites = split_widgets_atlas(&data);
                generated_widget_sprites += sprites.len();
                for (sprite_path, sprite_bytes) in sprites {
                    out_files.entry(sprite_path).or_insert(sprite_bytes);
                }
            }
        }

        // Extract combat hit particles from legacy 1.8 particles.png atlas for 1.14+ packs
        if source_format < 4
            && target.pack_format >= 4
            && rel_path == "assets/minecraft/textures/particle/particles.png"
        {
            let sprites = split_combat_particles_atlas(&data);
            generated_particle_sprites += sprites.len();
            for (sprite_path, sprite_bytes) in sprites {
                out_files.entry(sprite_path).or_insert(sprite_bytes);
            }
        }

        out_files.insert(mapped, data);
    }
    let generated_sprites =
        generated_hud_sprites + generated_widget_sprites + generated_particle_sprites;

    let glint_conversions =
        apply_glint_conversion(&mut out_files, source_format, target.pack_format);

    let desc = if summary.description.is_empty() {
        format!("{} (RCraft -> {})", summary.name, target.label)
    } else {
        summary.description.clone()
    };

    let mcmeta_bytes = rewrite_pack_mcmeta(
        mcmeta_source.as_deref(),
        target.pack_format,
        target.uses_min_max_format,
        target.minor_format,
        &desc,
    )?;
    out_files.insert("pack.mcmeta".into(), mcmeta_bytes);

    if source_format < 4 && target.pack_format >= 4 {
        notices.push("Zaktualizowano uklad folderow 1.8/1.12 -> 1.13+ (block/ i item/).".into());
    }
    if source_format >= 4 && target.pack_format < 4 {
        notices.push("Cofnieto uklad folderow 1.13+ -> 1.8/1.12 (blocks/ i items/).".into());
    }
    if generated_hud_sprites > 0 {
        notices.push(format!(
            "Wycieto {} sprite'ow HUD z icons.png (serca, glod, pancerz, celownik, pasek XP).",
            generated_hud_sprites
        ));
    }
    if generated_widget_sprites > 0 {
        notices.push(format!(
            "Wycieto {} sprite'ow z widgets.png (hotbar, zaznaczenie, offhand, przyciski).",
            generated_widget_sprites
        ));
    }
    if generated_particle_sprites > 0 {
        notices.push(format!(
            "Wycieto {} czasteczek uderzen z particles.png (critical_hit, enchanted_hit, damage).",
            generated_particle_sprites
        ));
    }
    if armor_migrations > 0 {
        notices.push(format!(
            "Przeniesiono {} plikow zbroi miedzy models/armor/ a entity/equipment/ (1.21.2+).",
            armor_migrations
        ));
    }
    if glint_conversions > 0 {
        notices.push("Dostosowano pliki polysku zaklec (glinty) pod docelowa wersje.".into());
    }
    if target.uses_min_max_format {
        notices.push(format!(
            "Dodano pola min_format/max_format [{}, {}] wymagane od 1.21.9+.",
            target.pack_format,
            target.minor_format.unwrap_or(0)
        ));
    }
    if source_format < 46 && target.pack_format >= 46 {
        notices.push("Wersja 1.21.4+ uzywa nowych definicji modeli items/*.json — sprawdz niestandardowe modele 3D.".into());
    }

    let total_files_written = write_pack(&out_files, output_path, export_format)?;

    Ok(ConversionReport {
        source_name: summary.name,
        source_format,
        target_version_id: target.id,
        target_format: target.pack_format,
        output_path: output_path.display().to_string(),
        total_files_written,
        renamed_paths,
        generated_sprites,
        glint_conversions,
        mcmeta_updated: true,
        notices,
        sample_renames,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn maps_paths_up_and_down() {
        let up = map_path_for_version("assets/minecraft/textures/items/gold_sword.png", 1, 34);
        assert_eq!(up, "assets/minecraft/textures/item/golden_sword.png");

        let down = map_path_for_version("assets/minecraft/textures/item/golden_sword.png", 34, 1);
        assert_eq!(down, "assets/minecraft/textures/items/gold_sword.png");

        let block_up = map_path_for_version("assets/minecraft/textures/blocks/diamond_block.png", 1, 34);
        assert_eq!(block_up, "assets/minecraft/textures/block/diamond_block.png");

        let grass_up = map_path_for_version("assets/minecraft/textures/blocks/grass.png", 1, 34);
        assert_eq!(grass_up, "assets/minecraft/textures/block/short_grass.png");

        let grass_down = map_path_for_version("assets/minecraft/textures/block/short_grass.png", 34, 1);
        assert_eq!(grass_down, "assets/minecraft/textures/blocks/tallgrass.png");

        // Multi-hop: 1.8 tallgrass -> 1.13 grass -> 1.20.3+ short_grass
        let tallgrass_up = map_path_for_version("assets/minecraft/textures/blocks/tallgrass.png", 1, 75);
        assert_eq!(tallgrass_up, "assets/minecraft/textures/block/short_grass.png");

        // Color & item renames
        assert_eq!(
            map_path_for_version("assets/minecraft/textures/blocks/wool_colored_silver.png", 1, 75),
            "assets/minecraft/textures/block/light_gray_wool.png"
        );
        assert_eq!(
            map_path_for_version("assets/minecraft/textures/items/record_cat.png", 1, 75),
            "assets/minecraft/textures/item/music_disc_cat.png"
        );
        assert_eq!(
            map_path_for_version("assets/minecraft/textures/item/music_disc_cat.png", 75, 1),
            "assets/minecraft/textures/items/record_cat.png"
        );

        // Armor equipment migration (1.21.2+, format 42)
        assert_eq!(
            map_path_for_version("assets/minecraft/textures/models/armor/diamond_layer_1.png", 1, 75),
            "assets/minecraft/textures/entity/equipment/humanoid/diamond.png"
        );
        assert_eq!(
            map_path_for_version("assets/minecraft/textures/models/armor/diamond_layer_2.png", 1, 75),
            "assets/minecraft/textures/entity/equipment/humanoid_leggings/diamond.png"
        );
        assert_eq!(
            map_path_for_version("assets/minecraft/textures/models/armor/turtle_layer_1.png", 34, 75),
            "assets/minecraft/textures/entity/equipment/humanoid/turtle_scute.png"
        );
        assert_eq!(
            map_path_for_version("assets/minecraft/textures/entity/equipment/humanoid_leggings/gold.png", 75, 1),
            "assets/minecraft/textures/models/armor/gold_layer_2.png"
        );
    }

    #[test]
    fn splits_icons_and_widgets_atlases() {
        let img = RgbaImage::from_pixel(256, 256, image::Rgba([255, 0, 0, 255]));
        let mut buf = Cursor::new(Vec::new());
        img.write_to(&mut buf, ImageFormat::Png).unwrap();
        let bytes = buf.into_inner();

        let icons = split_icons_atlas(&bytes);
        assert_eq!(icons.len(), 12);
        let heart = icons.iter().find(|(p, _)| p.ends_with("/heart/full.png")).unwrap();
        let heart_img = image::load_from_memory(&heart.1).unwrap();
        assert_eq!((heart_img.width(), heart_img.height()), (9, 9));

        let widgets = split_widgets_atlas(&bytes);
        assert_eq!(widgets.len(), 7);
        let hotbar = widgets.iter().find(|(p, _)| p.ends_with("/hud/hotbar.png")).unwrap();
        let hotbar_img = image::load_from_memory(&hotbar.1).unwrap();
        assert_eq!((hotbar_img.width(), hotbar_img.height()), (182, 22));
        let btn = widgets.iter().find(|(p, _)| p.ends_with("/widget/button.png")).unwrap();
        let btn_img = image::load_from_memory(&btn.1).unwrap();
        assert_eq!((btn_img.width(), btn_img.height()), (200, 20));
    }

    #[test]
    fn converts_full_zip_pack_18_to_12111() {
        let tmp_dir = std::env::temp_dir().join("packforge_conv_test");
        let _ = std::fs::remove_dir_all(&tmp_dir);
        std::fs::create_dir_all(&tmp_dir).unwrap();
        let src_zip = tmp_dir.join("pvp_18.zip");
        let out_zip = tmp_dir.join("pvp_12111.zip");

        let atlas = RgbaImage::from_pixel(256, 256, image::Rgba([30, 200, 120, 255]));
        let mut png_buf = Cursor::new(Vec::new());
        atlas.write_to(&mut png_buf, ImageFormat::Png).unwrap();
        let png_bytes = png_buf.into_inner();

        let mut files = BTreeMap::new();
        files.insert(
            "pack.mcmeta".into(),
            br#"{"pack":{"pack_format":1,"description":"PvP 1.8 Test"}}"#.to_vec(),
        );
        files.insert("assets/minecraft/textures/items/gold_sword.png".into(), png_bytes.clone());
        files.insert("assets/minecraft/textures/blocks/wool_colored_silver.png".into(), png_bytes.clone());
        files.insert("assets/minecraft/textures/models/armor/diamond_layer_1.png".into(), png_bytes.clone());
        files.insert("assets/minecraft/textures/models/armor/diamond_layer_2.png".into(), png_bytes.clone());
        files.insert("assets/minecraft/textures/misc/enchanted_item_glint.png".into(), png_bytes.clone());
        files.insert("assets/minecraft/textures/gui/icons.png".into(), png_bytes.clone());
        files.insert("assets/minecraft/textures/gui/widgets.png".into(), png_bytes);
        write_pack(&files, &src_zip, ExportFormat::Zip).unwrap();

        let report = convert_pack(&src_zip, "1.21.11", &out_zip, ExportFormat::Zip, true).unwrap();
        assert_eq!(report.target_format, 75);
        assert_eq!(report.generated_sprites, 19);
        assert_eq!(report.glint_conversions, 1);

        let summary = load_pack_summary(&out_zip).unwrap();
        let paths: Vec<&str> = summary.entries.iter().map(|e| e.path.as_str()).collect();
        assert!(paths.contains(&"assets/minecraft/textures/item/golden_sword.png"));
        assert!(paths.contains(&"assets/minecraft/textures/block/light_gray_wool.png"));
        assert!(paths.contains(&"assets/minecraft/textures/entity/equipment/humanoid/diamond.png"));
        assert!(paths.contains(&"assets/minecraft/textures/entity/equipment/humanoid_leggings/diamond.png"));
        assert!(paths.contains(&"assets/minecraft/textures/misc/enchanted_glint_item.png"));
        assert!(paths.contains(&"assets/minecraft/textures/misc/enchanted_glint_entity.png"));
        assert!(paths.contains(&"assets/minecraft/textures/gui/sprites/hud/hotbar.png"));
        assert!(paths.contains(&"assets/minecraft/textures/gui/sprites/widget/button.png"));
        assert!(paths.contains(&"assets/minecraft/textures/gui/sprites/hud/heart/full.png"));

        let mcmeta = mc_core::read_entry_bytes(&out_zip, "pack.mcmeta").unwrap();
        let meta_json: serde_json::Value = serde_json::from_slice(&mcmeta).unwrap();
        assert_eq!(meta_json["pack"]["pack_format"], 75);
        assert_eq!(meta_json["pack"]["min_format"], serde_json::json!([75, 0]));
        assert_eq!(meta_json["pack"]["max_format"], serde_json::json!([75, 0]));

        let _ = std::fs::remove_dir_all(&tmp_dir);
    }

    #[test]
    fn rewrites_mcmeta_with_min_max_for_latest() {
        let bytes = rewrite_pack_mcmeta(None, 84, true, Some(0), "Test pack").unwrap();
        let val: serde_json::Value = serde_json::from_slice(&bytes).unwrap();
        assert_eq!(val["pack"]["pack_format"], 84);
        assert_eq!(val["pack"]["min_format"], serde_json::json!([84, 0]));
        assert_eq!(val["pack"]["max_format"], serde_json::json!([84, 0]));
    }
}
