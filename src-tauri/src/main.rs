#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod creators;
mod creators_bonus;
mod creators_extra;
mod creators_phase3;
mod font_bitmap;

use std::collections::HashMap;
use std::path::PathBuf;

use creators::{
    export_crit_particles_pack, export_pvp_overlay, export_totem_pack, preview_crit_particles,
    preview_low_fire, preview_totem_from_skin, CreatorExportResult, OverlayOptions,
    ParticleOptions, ParticlePreviewResult, TotemOptions,
};
use creators_bonus::{
    export_armor_pack, export_loading_pack, preview_armor, preview_loading, ArmorOptions,
    ArmorPreviewResult, LoadingOptions,
};
use creators_extra::{
    export_glint_pack, export_gui_pack, export_painting_pack, export_panorama_pack,
    preview_glint, preview_gui, preview_painting, preview_panorama, GlintOptions, GuiOptions,
    PaintingOptions, PanoramaOptions,
};
use creators_phase3::{
    export_animation_pack, export_custom_texture_pack, export_disc_pack, export_font_pack,
    export_hud_pack, export_outline_pack, export_skin_png, export_sky_pack, has_ffmpeg,
    preview_animation, preview_disc_icon, preview_font, preview_hud, preview_sky, AnimationOptions,
    AnimationPreviewResult, DiscOptions, FontOptions, HudOptions, HudPreviewResult, OutlineOptions,
    SkyOptions,
};
use mc_converter::{convert_pack, ConversionReport};
use mc_core::{
    clean_repack, detect_resourcepacks_dir, diagnose_pack, load_pack_summary, read_image_preview,
    read_image_previews, scan_packs_in_dir, version_catalog, ExportFormat, McVersion,
    PackDiagnostics, PackSummary, ResourceCategory,
};
use mc_mixer::{
    execute_mix, load_profile, preview_mix, save_profile, MixPreview, MixProfile, MixResult,
};
use serde::{Deserialize, Serialize};

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct PreviewRequest {
    pack_path: String,
    entry_path: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct CategoryInfo {
    id: ResourceCategory,
    label: String,
}

async fn run_blocking<T, F>(f: F) -> Result<T, String>
where
    T: Send + 'static,
    F: FnOnce() -> Result<T, String> + Send + 'static,
{
    tauri::async_runtime::spawn_blocking(f)
        .await
        .map_err(|e| format!("Błąd wątku roboczego: {}", e))?
}

#[tauri::command]
fn get_versions() -> Vec<McVersion> {
    version_catalog()
}

#[tauri::command]
fn get_categories() -> Vec<CategoryInfo> {
    ResourceCategory::all()
        .iter()
        .map(|cat| CategoryInfo {
            id: *cat,
            label: cat.label_pl().to_string(),
        })
        .collect()
}

#[tauri::command]
fn detect_minecraft_folder() -> Option<String> {
    detect_resourcepacks_dir().map(|p| p.display().to_string())
}

#[tauri::command]
async fn scan_minecraft_packs(dir: String) -> Result<Vec<PackSummary>, String> {
    run_blocking(move || scan_packs_in_dir(&PathBuf::from(dir)).map_err(|e| e.to_string())).await
}

#[tauri::command]
async fn inspect_pack(path: String) -> Result<PackSummary, String> {
    run_blocking(move || load_pack_summary(&PathBuf::from(path)).map_err(|e| e.to_string())).await
}

#[tauri::command]
async fn get_entry_preview(pack_path: String, entry_path: String) -> Result<String, String> {
    run_blocking(move || {
        read_image_preview(&PathBuf::from(pack_path), &entry_path).map_err(|e| e.to_string())
    })
    .await
}

#[tauri::command]
async fn get_entry_previews(requests: Vec<PreviewRequest>) -> Result<HashMap<String, String>, String> {
    run_blocking(move || {
        let pairs: Vec<(PathBuf, String)> = requests
            .into_iter()
            .map(|r| (PathBuf::from(r.pack_path), r.entry_path))
            .collect();
        Ok(read_image_previews(&pairs))
    })
    .await
}

#[tauri::command]
async fn run_mix_preview(profile: MixProfile) -> Result<MixPreview, String> {
    run_blocking(move || preview_mix(&profile).map_err(|e| e.to_string())).await
}

#[tauri::command]
async fn run_mix_export(
    profile: MixProfile,
    output_path: String,
    export_format: ExportFormat,
) -> Result<MixResult, String> {
    run_blocking(move || {
        execute_mix(&profile, &PathBuf::from(output_path), export_format)
            .map_err(|e| e.to_string())
    })
    .await
}

#[tauri::command]
async fn save_mix_profile_cmd(profile: MixProfile, path: String) -> Result<(), String> {
    run_blocking(move || save_profile(&profile, &PathBuf::from(path)).map_err(|e| e.to_string()))
        .await
}

#[tauri::command]
async fn load_mix_profile_cmd(path: String) -> Result<MixProfile, String> {
    run_blocking(move || load_profile(&PathBuf::from(path)).map_err(|e| e.to_string())).await
}

#[tauri::command]
async fn run_version_convert(
    source_path: String,
    target_version_id: String,
    output_path: String,
    export_format: ExportFormat,
    split_hud_sprites: bool,
) -> Result<ConversionReport, String> {
    run_blocking(move || {
        convert_pack(
            &PathBuf::from(source_path),
            &target_version_id,
            &PathBuf::from(output_path),
            export_format,
            split_hud_sprites,
        )
        .map_err(|e| e.to_string())
    })
    .await
}

#[tauri::command]
async fn preview_low_fire_cmd(height_pct: u32) -> Result<String, String> {
    run_blocking(move || preview_low_fire(height_pct)).await
}

#[tauri::command]
async fn create_pvp_overlay_cmd(
    options: OverlayOptions,
    output_path: String,
    export_format: ExportFormat,
) -> Result<CreatorExportResult, String> {
    run_blocking(move || export_pvp_overlay(&options, &PathBuf::from(output_path), export_format))
        .await
}

#[tauri::command]
async fn preview_totem_cmd(options: TotemOptions) -> Result<String, String> {
    run_blocking(move || preview_totem_from_skin(&options)).await
}

#[tauri::command]
async fn export_totem_cmd(
    options: TotemOptions,
    target_version_id: String,
    pack_name: String,
    output_path: String,
    export_format: ExportFormat,
) -> Result<CreatorExportResult, String> {
    run_blocking(move || {
        export_totem_pack(
            &options,
            &target_version_id,
            &pack_name,
            &PathBuf::from(output_path),
            export_format,
        )
    })
    .await
}

#[tauri::command]
async fn preview_particles_cmd(options: ParticleOptions) -> Result<ParticlePreviewResult, String> {
    run_blocking(move || preview_crit_particles(&options)).await
}

#[tauri::command]
async fn export_particles_cmd(
    options: ParticleOptions,
    target_version_id: String,
    pack_name: String,
    output_path: String,
    export_format: ExportFormat,
) -> Result<CreatorExportResult, String> {
    run_blocking(move || {
        export_crit_particles_pack(
            &options,
            &target_version_id,
            &pack_name,
            &PathBuf::from(output_path),
            export_format,
        )
    })
    .await
}

#[tauri::command]
async fn preview_painting_cmd(options: PaintingOptions) -> Result<String, String> {
    run_blocking(move || preview_painting(&options)).await
}

#[tauri::command]
async fn export_painting_cmd(
    options: PaintingOptions,
    target_version_id: String,
    pack_name: String,
    output_path: String,
    export_format: ExportFormat,
) -> Result<CreatorExportResult, String> {
    run_blocking(move || {
        export_painting_pack(
            &options,
            &target_version_id,
            &pack_name,
            &PathBuf::from(output_path),
            export_format,
        )
    })
    .await
}

#[tauri::command]
async fn preview_panorama_cmd(options: PanoramaOptions) -> Result<String, String> {
    run_blocking(move || preview_panorama(&options)).await
}

#[tauri::command]
async fn export_panorama_cmd(
    options: PanoramaOptions,
    target_version_id: String,
    pack_name: String,
    output_path: String,
    export_format: ExportFormat,
) -> Result<CreatorExportResult, String> {
    run_blocking(move || {
        export_panorama_pack(
            &options,
            &target_version_id,
            &pack_name,
            &PathBuf::from(output_path),
            export_format,
        )
    })
    .await
}

#[tauri::command]
async fn preview_gui_cmd(options: GuiOptions, container: Option<String>) -> Result<String, String> {
    run_blocking(move || preview_gui(&options, container.as_deref())).await
}

#[tauri::command]
async fn export_gui_cmd(
    options: GuiOptions,
    target_version_id: String,
    pack_name: String,
    output_path: String,
    export_format: ExportFormat,
) -> Result<CreatorExportResult, String> {
    run_blocking(move || {
        export_gui_pack(
            &options,
            &target_version_id,
            &pack_name,
            &PathBuf::from(output_path),
            export_format,
        )
    })
    .await
}

#[tauri::command]
async fn preview_glint_cmd(options: GlintOptions) -> Result<String, String> {
    run_blocking(move || preview_glint(&options)).await
}

#[tauri::command]
async fn export_glint_cmd(
    options: GlintOptions,
    target_version_id: String,
    pack_name: String,
    output_path: String,
    export_format: ExportFormat,
) -> Result<CreatorExportResult, String> {
    run_blocking(move || {
        export_glint_pack(
            &options,
            &target_version_id,
            &pack_name,
            &PathBuf::from(output_path),
            export_format,
        )
    })
    .await
}

#[tauri::command]
fn check_ffmpeg_cmd() -> bool {
    has_ffmpeg()
}

#[tauri::command]
async fn preview_hud_cmd(options: HudOptions) -> Result<HudPreviewResult, String> {
    run_blocking(move || preview_hud(&options)).await
}

#[tauri::command]
async fn export_hud_cmd(
    options: HudOptions,
    target_version_id: String,
    pack_name: String,
    output_path: String,
    export_format: ExportFormat,
) -> Result<CreatorExportResult, String> {
    run_blocking(move || {
        export_hud_pack(
            &options,
            &target_version_id,
            &pack_name,
            &PathBuf::from(output_path),
            export_format,
        )
    })
    .await
}

#[tauri::command]
async fn preview_animation_cmd(options: AnimationOptions) -> Result<AnimationPreviewResult, String> {
    run_blocking(move || preview_animation(&options)).await
}

#[tauri::command]
async fn export_animation_cmd(
    options: AnimationOptions,
    target_version_id: String,
    pack_name: String,
    output_path: String,
    export_format: ExportFormat,
) -> Result<CreatorExportResult, String> {
    run_blocking(move || {
        export_animation_pack(
            &options,
            &target_version_id,
            &pack_name,
            &PathBuf::from(output_path),
            export_format,
        )
    })
    .await
}

#[tauri::command]
async fn preview_sky_cmd(options: SkyOptions) -> Result<String, String> {
    run_blocking(move || preview_sky(&options)).await
}

#[tauri::command]
async fn export_sky_cmd(
    options: SkyOptions,
    target_version_id: String,
    pack_name: String,
    output_path: String,
    export_format: ExportFormat,
) -> Result<CreatorExportResult, String> {
    run_blocking(move || {
        export_sky_pack(
            &options,
            &target_version_id,
            &pack_name,
            &PathBuf::from(output_path),
            export_format,
        )
    })
    .await
}

#[tauri::command]
async fn preview_disc_icon_cmd(label_hex: String) -> Result<String, String> {
    run_blocking(move || preview_disc_icon(&label_hex)).await
}

#[tauri::command]
async fn preview_font_cmd(options: FontOptions) -> Result<String, String> {
    run_blocking(move || preview_font(&options)).await
}

#[tauri::command]
async fn preview_armor_cmd(options: ArmorOptions) -> Result<ArmorPreviewResult, String> {
    run_blocking(move || preview_armor(&options)).await
}

#[tauri::command]
async fn export_armor_cmd(
    options: ArmorOptions,
    target_version_id: String,
    pack_name: String,
    output_path: String,
    export_format: ExportFormat,
) -> Result<CreatorExportResult, String> {
    run_blocking(move || {
        export_armor_pack(
            &options,
            &target_version_id,
            &pack_name,
            &PathBuf::from(output_path),
            export_format,
        )
    })
    .await
}

#[tauri::command]
async fn preview_loading_cmd(options: LoadingOptions) -> Result<String, String> {
    run_blocking(move || preview_loading(&options)).await
}

#[tauri::command]
async fn export_loading_cmd(
    options: LoadingOptions,
    target_version_id: String,
    pack_name: String,
    output_path: String,
    export_format: ExportFormat,
) -> Result<CreatorExportResult, String> {
    run_blocking(move || {
        export_loading_pack(
            &options,
            &target_version_id,
            &pack_name,
            &PathBuf::from(output_path),
            export_format,
        )
    })
    .await
}

#[tauri::command]
async fn export_disc_cmd(
    options: DiscOptions,
    target_version_id: String,
    pack_name: String,
    output_path: String,
    export_format: ExportFormat,
) -> Result<CreatorExportResult, String> {
    run_blocking(move || {
        export_disc_pack(
            &options,
            &target_version_id,
            &pack_name,
            &PathBuf::from(output_path),
            export_format,
        )
    })
    .await
}

#[tauri::command]
async fn export_font_cmd(
    options: FontOptions,
    target_version_id: String,
    pack_name: String,
    output_path: String,
    export_format: ExportFormat,
) -> Result<CreatorExportResult, String> {
    run_blocking(move || {
        export_font_pack(
            &options,
            &target_version_id,
            &pack_name,
            &PathBuf::from(output_path),
            export_format,
        )
    })
    .await
}

#[tauri::command]
async fn export_outline_cmd(
    options: OutlineOptions,
    target_version_id: String,
    pack_name: String,
    output_path: String,
    export_format: ExportFormat,
) -> Result<CreatorExportResult, String> {
    run_blocking(move || {
        export_outline_pack(
            &options,
            &target_version_id,
            &pack_name,
            &PathBuf::from(output_path),
            export_format,
        )
    })
    .await
}

#[tauri::command]
async fn export_custom_texture_cmd(
    png_base64: String,
    category: String,
    asset_name: String,
    target_version_id: String,
    pack_name: String,
    output_path: String,
    export_format: ExportFormat,
) -> Result<CreatorExportResult, String> {
    run_blocking(move || {
        export_custom_texture_pack(
            &png_base64,
            &category,
            &asset_name,
            &target_version_id,
            &pack_name,
            &PathBuf::from(output_path),
            export_format,
        )
    })
    .await
}

#[tauri::command]
async fn diagnose_pack_cmd(path: String) -> Result<PackDiagnostics, String> {
    run_blocking(move || diagnose_pack(&PathBuf::from(path)).map_err(|e| e.to_string())).await
}

#[tauri::command]
async fn clean_repack_cmd(
    source_path: String,
    output_path: String,
    export_format: ExportFormat,
) -> Result<CreatorExportResult, String> {
    run_blocking(move || {
        let (written, fixed_boms) = clean_repack(
            &PathBuf::from(&source_path),
            &PathBuf::from(&output_path),
            export_format,
        )
        .map_err(|e| e.to_string())?;
        let summary = if fixed_boms > 0 {
            format!(
                "Wyczyszczono paczkę ({} pl., usunięto {}× UTF-8 BOM) i zapisano do {}",
                written, fixed_boms, output_path
            )
        } else {
            format!(
                "Wyczyszczono paczkę ({} pl., bez śmieci systemowych i znaczników) i zapisano do {}",
                written, output_path
            )
        };
        Ok(CreatorExportResult {
            output_path,
            total_files_written: written,
            summary,
        })
    })
    .await
}

#[tauri::command]
fn reveal_in_explorer_cmd(path: String) -> Result<(), String> {
    let p = PathBuf::from(&path);
    #[cfg(target_os = "windows")]
    {
        if p.is_file() {
            std::process::Command::new("explorer")
                .args(["/select,", &p.to_string_lossy()])
                .spawn()
                .map_err(|e| e.to_string())?;
        } else if p.exists() {
            std::process::Command::new("explorer")
                .arg(&p)
                .spawn()
                .map_err(|e| e.to_string())?;
        } else if let Some(parent) = p.parent() {
            std::process::Command::new("explorer")
                .arg(parent)
                .spawn()
                .map_err(|e| e.to_string())?;
        }
        return Ok(());
    }
    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .args(["-R", &p.to_string_lossy()])
            .spawn()
            .map_err(|e| e.to_string())?;
        return Ok(());
    }
    #[cfg(target_os = "linux")]
    {
        let target = p.parent().unwrap_or(&p);
        std::process::Command::new("xdg-open")
            .arg(target)
            .spawn()
            .map_err(|e| e.to_string())?;
        return Ok(());
    }
}

#[tauri::command]
async fn export_skin_cmd(
    png_base64: String,
    output_path: String,
) -> Result<CreatorExportResult, String> {
    run_blocking(move || export_skin_png(&png_base64, &PathBuf::from(output_path))).await
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            get_versions,
            get_categories,
            detect_minecraft_folder,
            scan_minecraft_packs,
            inspect_pack,
            get_entry_preview,
            get_entry_previews,
            run_mix_preview,
            run_mix_export,
            save_mix_profile_cmd,
            load_mix_profile_cmd,
            run_version_convert,
            preview_low_fire_cmd,
            create_pvp_overlay_cmd,
            preview_totem_cmd,
            export_totem_cmd,
            preview_particles_cmd,
            export_particles_cmd,
            preview_painting_cmd,
            export_painting_cmd,
            preview_panorama_cmd,
            export_panorama_cmd,
            preview_gui_cmd,
            export_gui_cmd,
            preview_glint_cmd,
            export_glint_cmd,
            check_ffmpeg_cmd,
            preview_hud_cmd,
            export_hud_cmd,
            preview_animation_cmd,
            export_animation_cmd,
            preview_sky_cmd,
            export_sky_cmd,
            preview_disc_icon_cmd,
            preview_font_cmd,
            export_disc_cmd,
            export_font_cmd,
            export_outline_cmd,
            export_custom_texture_cmd,
            export_skin_cmd,
            preview_armor_cmd,
            export_armor_cmd,
            preview_loading_cmd,
            export_loading_cmd,
            diagnose_pack_cmd,
            clean_repack_cmd,
            reveal_in_explorer_cmd,
        ])
        .run(tauri::generate_context!())
        .expect("error while running RCraft");
}
