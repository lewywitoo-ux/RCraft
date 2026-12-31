use std::collections::BTreeMap;
use std::io::Cursor;
use std::path::Path;

use base64::engine::general_purpose::STANDARD as BASE64;
use base64::Engine;
use image::imageops::{overlay, resize, FilterType};
use image::{ImageFormat, Rgba, RgbaImage};
use mc_converter::rewrite_pack_mcmeta;
use mc_core::{find_by_id, write_pack, ExportFormat};
use serde::{Deserialize, Serialize};

use crate::creators::CreatorExportResult;

fn rgba_to_png_bytes(img: &RgbaImage) -> Result<Vec<u8>, String> {
    let mut buf = Cursor::new(Vec::new());
    img.write_to(&mut buf, ImageFormat::Png)
        .map_err(|e| format!("Błąd zapisu PNG: {}", e))?;
    Ok(buf.into_inner())
}

fn png_to_data_url(bytes: &[u8]) -> String {
    format!("data:image/png;base64,{}", BASE64.encode(bytes))
}

fn parse_hex(hex: &str, fallback: Rgba<u8>) -> Rgba<u8> {
    let clean = hex.trim().trim_start_matches('#');
    if clean.len() != 6 {
        return fallback;
    }
    let r = u8::from_str_radix(&clean[0..2], 16).ok();
    let g = u8::from_str_radix(&clean[2..4], 16).ok();
    let b = u8::from_str_radix(&clean[4..6], 16).ok();
    match (r, g, b) {
        (Some(r), Some(g), Some(b)) => Rgba([r, g, b, 255]),
        _ => fallback,
    }
}

fn shade(c: Rgba<u8>, k: f32) -> Rgba<u8> {
    Rgba([
        (c[0] as f32 * k).clamp(0.0, 255.0) as u8,
        (c[1] as f32 * k).clamp(0.0, 255.0) as u8,
        (c[2] as f32 * k).clamp(0.0, 255.0) as u8,
        c[3],
    ])
}

fn lighten(c: Rgba<u8>, add: u8) -> Rgba<u8> {
    Rgba([
        c[0].saturating_add(add),
        c[1].saturating_add(add),
        c[2].saturating_add(add),
        c[3],
    ])
}

// =========================================================================
// 1. KREATOR ZBROI PvP (Armor Items + Worn Layers for 1.8–26.1+)
// =========================================================================

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ArmorOptions {
    pub material: String, // "diamond" | "netherite" | "iron" | "gold"
    pub primary_hex: String,
    pub trim_hex: String,
    pub outline: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ArmorPreviewResult {
    pub helmet_url: String,
    pub chestplate_url: String,
    pub leggings_url: String,
    pub boots_url: String,
}

fn draw_mask(mask: &[&str], main_c: Rgba<u8>, trim_c: Rgba<u8>, outline: bool) -> RgbaImage {
    let h = mask.len() as u32;
    let w = mask.first().map(|r| r.len()).unwrap_or(16) as u32;
    let mut img = RgbaImage::new(w, h);
    let hi = lighten(main_c, 52);
    let lo = shade(main_c, 0.72);
    let edge = shade(main_c, 0.28);

    for (y, row) in mask.iter().enumerate() {
        for (x, ch) in row.chars().enumerate() {
            let color = match ch {
                '#' => main_c,
                '+' => hi,
                '-' => lo,
                'T' => trim_c,
                'O' => edge,
                _ => continue,
            };
            img.put_pixel(x as u32, y as u32, color);
        }
    }

    if outline {
        let mut out = img.clone();
        for y in 0..h {
            for x in 0..w {
                if img.get_pixel(x, y)[3] > 20 {
                    continue;
                }
                let near = (x > 0 && img.get_pixel(x - 1, y)[3] > 20)
                    || (x + 1 < w && img.get_pixel(x + 1, y)[3] > 20)
                    || (y > 0 && img.get_pixel(x, y - 1)[3] > 20)
                    || (y + 1 < h && img.get_pixel(x, y + 1)[3] > 20);
                if near {
                    out.put_pixel(x, y, edge);
                }
            }
        }
        return out;
    }
    img
}

fn build_armor_items(opts: &ArmorOptions) -> (RgbaImage, RgbaImage, RgbaImage, RgbaImage) {
    let main_c = parse_hex(&opts.primary_hex, Rgba([79, 209, 197, 255]));
    let trim_c = parse_hex(&opts.trim_hex, Rgba([235, 178, 107, 255]));

    let helmet = draw_mask(
        &[
            "................",
            "................",
            "................",
            ".....++++++.....",
            "...++######++...",
            "..+#TTTTTTTT#+..",
            "..+###+##+###+..",
            "..+##--..--##+..",
            "..+##-....-##+..",
            "..+##-....-##+..",
            "..+-........-+..",
            "................",
            "................",
            "................",
            "................",
            "................",
        ],
        main_c,
        trim_c,
        opts.outline,
    );

    let chest = draw_mask(
        &[
            "................",
            "..+++......+++..",
            ".+###+....+###+.",
            ".+####++++####+.",
            ".+#TTT####TTT#+.",
            ".+#####++#####+.",
            ".+####TTTT####+.",
            "..-##########-..",
            "..-##########-..",
            "...##########...",
            "...##TTTTTT##...",
            "...##########...",
            "...-########-...",
            "....--------....",
            "................",
            "................",
        ],
        main_c,
        trim_c,
        opts.outline,
    );

    let legs = draw_mask(
        &[
            "................",
            "...++++++++++...",
            "...#TTTTTTTT#...",
            "...##########...",
            "...####--####...",
            "...###-..-###...",
            "...###-..-###...",
            "...##T-..-T##...",
            "...###-..-###...",
            "...###-..-###...",
            "...###-..-###...",
            "...###-..-###...",
            "...---....---...",
            "................",
            "................",
            "................",
        ],
        main_c,
        trim_c,
        opts.outline,
    );

    let boots = draw_mask(
        &[
            "................",
            "................",
            "................",
            "................",
            "................",
            "..++++....++++..",
            "..#TT#....#TT#..",
            "..####....####..",
            ".+####....####+.",
            ".#####....#####.",
            ".##T##....##T##.",
            ".-----....-----.",
            "................",
            "................",
            "................",
            "................",
        ],
        main_c,
        trim_c,
        opts.outline,
    );

    (helmet, chest, legs, boots)
}

fn fill_shaded_rect(
    img: &mut RgbaImage,
    x: u32,
    y: u32,
    w: u32,
    h: u32,
    main_c: Rgba<u8>,
    trim_c: Rgba<u8>,
) {
    let hi = lighten(main_c, 38);
    let lo = shade(main_c, 0.72);
    for dy in 0..h {
        for dx in 0..w {
            let px = x + dx;
            let py = y + dy;
            if px >= img.width() || py >= img.height() {
                continue;
            }
            let c = if dy == 0 {
                hi
            } else if dy + 1 == h {
                trim_c
            } else if dx == 0 || dx + 1 == w {
                lo
            } else {
                main_c
            };
            img.put_pixel(px, py, c);
        }
    }
}

/// Worn armor layer 1 uses the classic 64×32 player UV:
/// helmet = head, chest = body + right arm, boots = bottom of the legs.
fn build_armor_layer_1(opts: &ArmorOptions) -> RgbaImage {
    let mut img = RgbaImage::new(64, 32);
    let main_c = parse_hex(&opts.primary_hex, Rgba([79, 209, 197, 255]));
    let trim_c = parse_hex(&opts.trim_hex, Rgba([235, 178, 107, 255]));

    // Head: top, bottom, right, front (with open visor so skin face/eyes stay visible), left, back (8×8).
    fill_shaded_rect(&mut img, 8, 0, 8, 8, main_c, trim_c);
    fill_shaded_rect(&mut img, 16, 0, 8, 8, main_c, trim_c);
    fill_shaded_rect(&mut img, 0, 8, 8, 8, main_c, trim_c);
    fill_shaded_rect(&mut img, 8, 8, 8, 3, main_c, trim_c); // brow + trim band
    fill_shaded_rect(&mut img, 8, 11, 1, 5, main_c, trim_c); // left cheek guard
    fill_shaded_rect(&mut img, 15, 11, 1, 5, main_c, trim_c); // right cheek guard
    fill_shaded_rect(&mut img, 11, 10, 2, 2, trim_c, shade(trim_c, 0.8)); // nose bridge accent
    fill_shaded_rect(&mut img, 16, 8, 8, 8, main_c, trim_c);
    fill_shaded_rect(&mut img, 24, 8, 8, 8, main_c, trim_c);

    // Body: top, bottom, right, front, left, back.
    fill_shaded_rect(&mut img, 20, 16, 8, 4, main_c, trim_c);
    fill_shaded_rect(&mut img, 28, 16, 8, 4, main_c, trim_c);
    fill_shaded_rect(&mut img, 16, 20, 4, 12, main_c, trim_c);
    fill_shaded_rect(&mut img, 20, 20, 8, 12, main_c, trim_c);
    fill_shaded_rect(&mut img, 28, 20, 4, 12, main_c, trim_c);
    fill_shaded_rect(&mut img, 32, 20, 8, 12, main_c, trim_c);

    // Right arm (mirrored onto the left arm by the game).
    fill_shaded_rect(&mut img, 44, 16, 4, 4, main_c, trim_c);
    fill_shaded_rect(&mut img, 48, 16, 4, 4, main_c, trim_c);
    fill_shaded_rect(&mut img, 40, 20, 4, 12, main_c, trim_c);
    fill_shaded_rect(&mut img, 44, 20, 4, 12, main_c, trim_c);
    fill_shaded_rect(&mut img, 48, 20, 4, 12, main_c, trim_c);
    fill_shaded_rect(&mut img, 52, 20, 4, 12, main_c, trim_c);

    // Boots: lower 4 px of each leg face, plus the top of the foot.
    fill_shaded_rect(&mut img, 4, 16, 4, 4, main_c, trim_c);
    fill_shaded_rect(&mut img, 8, 16, 4, 4, main_c, trim_c);
    fill_shaded_rect(&mut img, 0, 28, 4, 4, main_c, trim_c);
    fill_shaded_rect(&mut img, 4, 28, 4, 4, main_c, trim_c);
    fill_shaded_rect(&mut img, 8, 28, 4, 4, main_c, trim_c);
    fill_shaded_rect(&mut img, 12, 28, 4, 4, main_c, trim_c);
    img
}

/// Worn armor layer 2 is leggings: upper 8 px of the leg UV, not the boot.
fn build_armor_layer_2(opts: &ArmorOptions) -> RgbaImage {
    let mut img = RgbaImage::new(64, 32);
    let main_c = parse_hex(&opts.primary_hex, Rgba([79, 209, 197, 255]));
    let trim_c = parse_hex(&opts.trim_hex, Rgba([235, 178, 107, 255]));

    fill_shaded_rect(&mut img, 4, 16, 4, 4, main_c, trim_c);
    fill_shaded_rect(&mut img, 8, 16, 4, 4, main_c, trim_c);
    fill_shaded_rect(&mut img, 0, 20, 4, 8, main_c, trim_c);
    fill_shaded_rect(&mut img, 4, 20, 4, 8, main_c, trim_c);
    fill_shaded_rect(&mut img, 8, 20, 4, 8, main_c, trim_c);
    fill_shaded_rect(&mut img, 12, 20, 4, 8, main_c, trim_c);
    img
}

pub fn preview_armor(opts: &ArmorOptions) -> Result<ArmorPreviewResult, String> {
    let (h, c, l, b) = build_armor_items(opts);
    Ok(ArmorPreviewResult {
        helmet_url: png_to_data_url(&rgba_to_png_bytes(&resize(&h, 64, 64, FilterType::Nearest))?),
        chestplate_url: png_to_data_url(&rgba_to_png_bytes(&resize(&c, 64, 64, FilterType::Nearest))?),
        leggings_url: png_to_data_url(&rgba_to_png_bytes(&resize(&l, 64, 64, FilterType::Nearest))?),
        boots_url: png_to_data_url(&rgba_to_png_bytes(&resize(&b, 64, 64, FilterType::Nearest))?),
    })
}

pub fn export_armor_pack(
    opts: &ArmorOptions,
    target_version_id: &str,
    pack_name: &str,
    output_path: &Path,
    export_format: ExportFormat,
) -> Result<CreatorExportResult, String> {
    let target = find_by_id(target_version_id)
        .ok_or_else(|| format!("Nieznana wersja: {}", target_version_id))?;
    let mat = match opts.material.as_str() {
        "netherite" | "iron" | "gold" | "diamond" => opts.material.as_str(),
        _ => "diamond",
    };
    let (helmet, chest, legs, boots) = build_armor_items(opts);
    let layer1 = build_armor_layer_1(opts);
    let layer2 = build_armor_layer_2(opts);

    let item_dir = if target.pack_format >= 4 { "item" } else { "items" };
    let item_mat = if target.pack_format < 4 && mat == "gold" {
        "gold"
    } else if target.pack_format >= 4 && mat == "gold" {
        "golden"
    } else {
        mat
    };

    let mut files: BTreeMap<String, Vec<u8>> = BTreeMap::new();
    files.insert(
        format!("assets/minecraft/textures/{}/{}_helmet.png", item_dir, item_mat),
        rgba_to_png_bytes(&helmet)?,
    );
    files.insert(
        format!("assets/minecraft/textures/{}/{}_chestplate.png", item_dir, item_mat),
        rgba_to_png_bytes(&chest)?,
    );
    files.insert(
        format!("assets/minecraft/textures/{}/{}_leggings.png", item_dir, item_mat),
        rgba_to_png_bytes(&legs)?,
    );
    files.insert(
        format!("assets/minecraft/textures/{}/{}_boots.png", item_dir, item_mat),
        rgba_to_png_bytes(&boots)?,
    );

    if target.pack_format >= 42 {
        files.insert(
            format!("assets/minecraft/textures/entity/equipment/humanoid/{}.png", mat),
            rgba_to_png_bytes(&layer1)?,
        );
        files.insert(
            format!("assets/minecraft/textures/entity/equipment/humanoid_leggings/{}.png", mat),
            rgba_to_png_bytes(&layer2)?,
        );
    } else {
        files.insert(
            format!("assets/minecraft/textures/models/armor/{}_layer_1.png", mat),
            rgba_to_png_bytes(&layer1)?,
        );
        files.insert(
            format!("assets/minecraft/textures/models/armor/{}_layer_2.png", mat),
            rgba_to_png_bytes(&layer2)?,
        );
    }

    files.insert(
        "pack.png".into(),
        rgba_to_png_bytes(&resize(&chest, 64, 64, FilterType::Nearest))?,
    );
    files.insert(
        "pack.mcmeta".into(),
        rewrite_pack_mcmeta(
            None,
            target.pack_format,
            target.uses_min_max_format,
            target.minor_format,
            &format!("{} (Zbroja RCraft: {})", pack_name, mat),
        )
        .map_err(|e| e.to_string())?,
    );

    let count = write_pack(&files, output_path, export_format).map_err(|e| e.to_string())?;
    let note = if mat == "netherite" && target.pack_format < 5 {
        " Uwaga: netherytowa zbroja istnieje dopiero od wersji 1.16+."
    } else {
        ""
    };
    Ok(CreatorExportResult {
        output_path: output_path.display().to_string(),
        total_files_written: count,
        summary: format!(
            "Zapisano komplet zbroi ({}, {} pl.) do {}.{}",
            mat,
            count,
            output_path.display(),
            note
        ),
    })
}

// =========================================================================
// 2. KREATOR EKRANU ŁADOWANIA (Loading Overlay / Mojang Color Screen)
// =========================================================================

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LoadingOptions {
    pub bg_hex: String,
    pub bar_hex: String,
    pub outline_hex: String,
    pub text_label: String,
    pub include_optifine_colors: bool,
}

fn draw_loading_preview_img(opts: &LoadingOptions) -> RgbaImage {
    let w = 320u32;
    let h = 180u32;
    let bg = parse_hex(&opts.bg_hex, Rgba([28, 19, 13, 255]));
    let bar = parse_hex(&opts.bar_hex, Rgba([217, 155, 82, 255]));
    let outline = parse_hex(&opts.outline_hex, Rgba([246, 239, 230, 255]));
    let mut img = RgbaImage::from_pixel(w, h, bg);

    // Subtle wordmark banner rendered with our real bitmap font
    let label = if opts.text_label.trim().is_empty() {
        "RCRAFT"
    } else {
        opts.text_label.trim()
    };
    let word = crate::font_bitmap::render_font_sample("bold_pvp", label, 3);
    let (ww, wh) = word.dimensions();
    let wx = ((w as i64 - ww as i64) / 2).max(4);
    let wy = 56i64.max((h as i64 / 2) - wh as i64 - 8);
    overlay(&mut img, &word, wx, wy);

    // Loading progress bar outline + fill
    let bx = 48u32;
    let by = 132u32;
    let bw = 224u32;
    let bh = 12u32;
    for x in bx..(bx + bw) {
        img.put_pixel(x, by, outline);
        img.put_pixel(x, by + bh - 1, outline);
    }
    for y in by..(by + bh) {
        img.put_pixel(bx, y, outline);
        img.put_pixel(bx + bw - 1, y, outline);
    }
    let fill_w = ((bw - 6) as f32 * 0.68) as u32;
    for y in (by + 3)..(by + bh - 3) {
        for x in (bx + 3)..(bx + 3 + fill_w) {
            img.put_pixel(x, y, bar);
        }
    }
    img
}

pub fn preview_loading(opts: &LoadingOptions) -> Result<String, String> {
    let img = draw_loading_preview_img(opts);
    Ok(png_to_data_url(&rgba_to_png_bytes(&img)?))
}

pub fn export_loading_pack(
    opts: &LoadingOptions,
    target_version_id: &str,
    pack_name: &str,
    output_path: &Path,
    export_format: ExportFormat,
) -> Result<CreatorExportResult, String> {
    let target = find_by_id(target_version_id)
        .ok_or_else(|| format!("Nieznana wersja: {}", target_version_id))?;

    let bg_c = parse_hex(&opts.bg_hex, Rgba([28, 19, 13, 255]));
    let bar_c = parse_hex(&opts.bar_hex, Rgba([217, 155, 82, 255]));
    let outline_c = parse_hex(&opts.outline_hex, Rgba([246, 239, 230, 255]));
    let bg_hex = format!("{:02x}{:02x}{:02x}", bg_c[0], bg_c[1], bg_c[2]);
    let bar_hex = format!("{:02x}{:02x}{:02x}", bar_c[0], bar_c[1], bar_c[2]);
    let outline_hex = format!("{:02x}{:02x}{:02x}", outline_c[0], outline_c[1], outline_c[2]);

    let label = if opts.text_label.trim().is_empty() {
        "RCRAFT"
    } else {
        opts.text_label.trim()
    };

    // Minecraft 1.16+ (pack_format >= 5) uses mojangstudios.png split into two stacked 512x256 halves
    // rendered side-by-side in-game (top half = left half of wordmark, bottom half = right half).
    let uses_studios_logo = target.pack_format >= 5;
    let mut logo_sheet = if uses_studios_logo {
        RgbaImage::new(512, 512)
    } else {
        RgbaImage::new(256, 256)
    };
    let mut rendered = crate::font_bitmap::render_font_sample("bold_pvp", label, if uses_studios_logo { 6 } else { 3 });
    for px in rendered.pixels_mut() {
        if px[3] > 20 {
            px[0] = 255;
            px[1] = 255;
            px[2] = 255;
        }
    }
    if uses_studios_logo {
        let max_total_w = 960u32;
        let scaled = if rendered.width() > max_total_w {
            let new_h = (rendered.height() * max_total_w / rendered.width()).max(16).min(180);
            resize(&rendered, max_total_w, new_h, FilterType::Nearest)
        } else if rendered.height() > 180 {
            let new_w = (rendered.width() * 180 / rendered.height()).max(16);
            resize(&rendered, new_w, 180, FilterType::Nearest)
        } else {
            rendered
        };
        let half_w = (scaled.width() + 1) / 2;
        let left_half = image::imageops::crop_imm(&scaled, 0, 0, half_w.min(scaled.width()), scaled.height()).to_image();
        let right_w = scaled.width().saturating_sub(half_w);
        let top_y = ((256 - scaled.height()) / 2) as i64;
        // Align left half flush to the right edge of the top slice, right half flush to the left edge of the bottom slice
        overlay(&mut logo_sheet, &left_half, (512 - left_half.width()) as i64, top_y);
        if right_w > 0 {
            let right_half = image::imageops::crop_imm(&scaled, half_w, 0, right_w, scaled.height()).to_image();
            overlay(&mut logo_sheet, &right_half, 0, 256 + top_y);
        }
    } else {
        let clamped = if rendered.width() > 232 {
            let new_h = (rendered.height() * 232 / rendered.width()).max(12);
            resize(&rendered, 232, new_h, FilterType::Nearest)
        } else {
            rendered
        };
        let ox = ((256 - clamped.width()) / 2) as i64;
        let oy = ((256 - clamped.height()) / 2) as i64;
        overlay(&mut logo_sheet, &clamped, ox, oy);
    }
    let logo_bytes = rgba_to_png_bytes(&logo_sheet)?;

    let logo_path = if uses_studios_logo {
        "assets/minecraft/textures/gui/title/mojangstudios.png"
    } else {
        "assets/minecraft/textures/gui/title/mojang.png"
    };
    let mut files: BTreeMap<String, Vec<u8>> = BTreeMap::new();
    files.insert(logo_path.into(), logo_bytes);

    if opts.include_optifine_colors {
        let color_props = format!(
            "screen.loading={}\nscreen.loading.bar={}\nscreen.loading.outline={}\nscreen.loading.progress={}\n",
            bg_hex, bg_hex, outline_hex, bar_hex
        );
        files.insert(
            "assets/minecraft/optifine/color.properties".into(),
            color_props.into_bytes(),
        );
    }

    let preview = draw_loading_preview_img(opts);
    files.insert(
        "pack.png".into(),
        rgba_to_png_bytes(&resize(&preview, 64, 64, FilterType::Triangle))?,
    );
    files.insert(
        "pack.mcmeta".into(),
        rewrite_pack_mcmeta(
            None,
            target.pack_format,
            target.uses_min_max_format,
            target.minor_format,
            &format!("{} (Ekran ładowania RCraft)", pack_name),
        )
        .map_err(|e| e.to_string())?,
    );

    let count = write_pack(&files, output_path, export_format).map_err(|e| e.to_string())?;
    Ok(CreatorExportResult {
        output_path: output_path.display().to_string(),
        total_files_written: count,
        summary: format!(
            "Zapisano ekran ładowania ({} pl., {}) do {}",
            count,
            if target.pack_format >= 5 {
                "mojangstudios.png (1.16+)"
            } else {
                "mojang.png (przed 1.16)"
            },
            output_path.display()
        ),
    })
}
