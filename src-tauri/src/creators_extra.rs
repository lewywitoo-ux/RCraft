use std::collections::BTreeMap;
use std::f32::consts::TAU;
use std::io::Cursor;
use std::path::Path;

use base64::engine::general_purpose::STANDARD as BASE64;
use base64::Engine;
use image::imageops::{blur, crop_imm, overlay, resize, FilterType};
use image::{ImageFormat, Rgba, RgbaImage};
use mc_converter::rewrite_pack_mcmeta;
use mc_core::{find_by_id, write_pack, ExportFormat};
use serde::Deserialize;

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

fn blend_rgba(dst: Rgba<u8>, src: Rgba<u8>) -> Rgba<u8> {
    let sa = src[3] as f32 / 255.0;
    let da = dst[3] as f32 / 255.0;
    let out_a = sa + da * (1.0 - sa);
    if out_a <= 0.0001 {
        return Rgba([0, 0, 0, 0]);
    }
    let r = (src[0] as f32 * sa + dst[0] as f32 * da * (1.0 - sa)) / out_a;
    let g = (src[1] as f32 * sa + dst[1] as f32 * da * (1.0 - sa)) / out_a;
    let b = (src[2] as f32 * sa + dst[2] as f32 * da * (1.0 - sa)) / out_a;
    Rgba([
        r.clamp(0.0, 255.0) as u8,
        g.clamp(0.0, 255.0) as u8,
        b.clamp(0.0, 255.0) as u8,
        (out_a * 255.0).clamp(0.0, 255.0) as u8,
    ])
}

fn crop_cover(img: &RgbaImage, target_w: u32, target_h: u32, filter: FilterType) -> RgbaImage {
    let (sw, sh) = img.dimensions();
    if sw == 0 || sh == 0 || target_w == 0 || target_h == 0 {
        return RgbaImage::new(target_w.max(1), target_h.max(1));
    }
    let src_ratio = sw as f32 / sh as f32;
    let dst_ratio = target_w as f32 / target_h as f32;
    let (cw, ch, cx, cy) = if src_ratio > dst_ratio {
        let new_w = ((sh as f32) * dst_ratio).round().max(1.0) as u32;
        (new_w.min(sw), sh, (sw.saturating_sub(new_w)) / 2, 0)
    } else {
        let new_h = ((sw as f32) / dst_ratio).round().max(1.0) as u32;
        (sw, new_h.min(sh), 0, (sh.saturating_sub(new_h)) / 2)
    };
    let cropped = crop_imm(img, cx, cy, cw, ch).to_image();
    resize(&cropped, target_w, target_h, filter)
}

fn load_image_file(path: &str) -> Result<RgbaImage, String> {
    let p = Path::new(path);
    if !p.exists() {
        return Err(format!("Nie znaleziono pliku: {}", path));
    }
    image::open(p)
        .map(|i| i.to_rgba8())
        .map_err(|e| format!("Nie udało się otworzyć obrazu: {}", e))
}

// =========================================================================
// 1. KREATOR OBRAZÓW (Paintings)
// =========================================================================

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PaintingOptions {
    pub image_path: String,
    pub painting_id: String,
    pub blocks_w: u32,
    pub blocks_h: u32,
    pub px_per_block: u32, // 16 | 32 | 64
    pub pixelate: bool,
    pub frame_border: bool,
}

fn build_painting_image(opts: &PaintingOptions) -> Result<RgbaImage, String> {
    let src = load_image_file(&opts.image_path)?;
    let bw = opts.blocks_w.clamp(1, 4);
    let bh = opts.blocks_h.clamp(1, 4);
    let ppb = match opts.px_per_block {
        16 | 32 | 64 => opts.px_per_block,
        _ => 32,
    };
    let target_w = bw * ppb;
    let target_h = bh * ppb;

    let mut img = if opts.pixelate {
        let low_w = bw * 16;
        let low_h = bh * 16;
        let tiny = crop_cover(&src, low_w, low_h, FilterType::Triangle);
        resize(&tiny, target_w, target_h, FilterType::Nearest)
    } else {
        crop_cover(&src, target_w, target_h, FilterType::CatmullRom)
    };

    if opts.frame_border && target_w >= 4 && target_h >= 4 {
        let outer = Rgba([58, 38, 24, 255]);
        let inner = Rgba([138, 98, 60, 255]);
        for x in 0..target_w {
            img.put_pixel(x, 0, outer);
            img.put_pixel(x, target_h - 1, outer);
            if x > 0 && x < target_w - 1 {
                img.put_pixel(x, 1, inner);
                img.put_pixel(x, target_h - 2, inner);
            }
        }
        for y in 0..target_h {
            img.put_pixel(0, y, outer);
            img.put_pixel(target_w - 1, y, outer);
            if y > 0 && y < target_h - 1 {
                img.put_pixel(1, y, inner);
                img.put_pixel(target_w - 2, y, inner);
            }
        }
    }

    Ok(img)
}

pub fn preview_painting(opts: &PaintingOptions) -> Result<String, String> {
    let img = build_painting_image(opts)?;
    Ok(png_to_data_url(&rgba_to_png_bytes(&img)?))
}

pub fn export_painting_pack(
    opts: &PaintingOptions,
    target_version_id: &str,
    pack_name: &str,
    output_path: &Path,
    export_format: ExportFormat,
) -> Result<CreatorExportResult, String> {
    let target = find_by_id(target_version_id)
        .ok_or_else(|| format!("Nieznana wersja: {}", target_version_id))?;
    let safe_id: String = opts
        .painting_id
        .trim()
        .to_ascii_lowercase()
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '_')
        .collect();
    if safe_id.is_empty() {
        return Err("Wybierz poprawną nazwę obrazu.".into());
    }

    let img = build_painting_image(opts)?;
    let png = rgba_to_png_bytes(&img)?;
    let icon = crop_cover(&img, 64, 64, FilterType::Nearest);

    let mut files: BTreeMap<String, Vec<u8>> = BTreeMap::new();
    files.insert(
        format!("assets/minecraft/textures/painting/{}.png", safe_id),
        png,
    );
    files.insert("pack.png".into(), rgba_to_png_bytes(&icon)?);
    let mcmeta = rewrite_pack_mcmeta(
        None,
        target.pack_format,
        target.uses_min_max_format,
        target.minor_format,
        &format!("{} (Obraz RCraft: {})", pack_name, safe_id),
    )
    .map_err(|e| e.to_string())?;
    files.insert("pack.mcmeta".into(), mcmeta);

    let count = write_pack(&files, output_path, export_format).map_err(|e| e.to_string())?;
    let summary = if target.pack_format < 4 {
        format!(
            "Zapisano obraz {} ({}×{} bl.) do {}. Uwaga: wersje 1.8–1.12 używają jednego atlasu obrazów zamiast osobnych PNG.",
            safe_id,
            opts.blocks_w,
            opts.blocks_h,
            output_path.display()
        )
    } else {
        format!(
            "Zapisano obraz {} ({}×{} bl.) do {}",
            safe_id,
            opts.blocks_w,
            opts.blocks_h,
            output_path.display()
        )
    };
    Ok(CreatorExportResult {
        output_path: output_path.display().to_string(),
        total_files_written: count,
        summary,
    })
}

// =========================================================================
// 2. KREATOR TŁA MENU (Panorama)
// =========================================================================

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PanoramaOptions {
    pub image_path: Option<String>,
    pub preset: String, // "warm_oak" | "midnight" | "crimson_nether" | "end_void"
    pub face_size: u32, // 256 | 512 | 1024
    pub blur_sigma: f32,
    pub brightness: f32,
}

fn generate_preset_panorama(preset: &str, w: u32, h: u32) -> RgbaImage {
    let (top, mid, bot, accent) = match preset {
        "midnight" => (
            [11.0f32, 16.0, 38.0],
            [24.0, 38.0, 78.0],
            [14.0, 18.0, 30.0],
            [140.0, 185.0, 255.0],
        ),
        "crimson_nether" => (
            [42.0, 12.0, 16.0],
            [128.0, 34.0, 24.0],
            [30.0, 10.0, 12.0],
            [255.0, 148.0, 68.0],
        ),
        "end_void" => (
            [10.0, 8.0, 18.0],
            [46.0, 24.0, 68.0],
            [12.0, 10.0, 20.0],
            [208.0, 140.0, 255.0],
        ),
        _ => (
            // warm_oak
            [34.0, 22.0, 16.0],
            [156.0, 96.0, 48.0],
            [24.0, 16.0, 12.0],
            [248.0, 200.0, 122.0],
        ),
    };

    let mut img = RgbaImage::new(w, h);
    for y in 0..h {
        let ny = y as f32 / (h.max(1) - 1).max(1) as f32;
        for x in 0..w {
            let nx = x as f32 / w.max(1) as f32;
            let wave = (nx * TAU * 2.0).sin() * 0.04 + (nx * TAU * 5.0).cos() * 0.02;
            let t = (ny + wave).clamp(0.0, 1.0);
            let base = if t < 0.55 {
                let k = t / 0.55;
                [
                    top[0] + (mid[0] - top[0]) * k,
                    top[1] + (mid[1] - top[1]) * k,
                    top[2] + (mid[2] - top[2]) * k,
                ]
            } else {
                let k = (t - 0.55) / 0.45;
                [
                    mid[0] + (bot[0] - mid[0]) * k,
                    mid[1] + (bot[1] - mid[1]) * k,
                    mid[2] + (bot[2] - mid[2]) * k,
                ]
            };

            // Sun/moon glow centered near the front face
            let dx = ((nx - 0.14).rem_euclid(1.0) - 0.0).min((1.0 - (nx - 0.14).rem_euclid(1.0)).abs());
            let dy = (ny - 0.46) * 0.55;
            let dist = (dx * dx * 18.0 + dy * dy * 12.0).sqrt();
            let glow = (1.0 - dist * 3.0).clamp(0.0, 1.0).powi(2);

            // Subtle deterministic star dust in upper sky
            let hash = ((x.wrapping_mul(374761393).wrapping_add(y.wrapping_mul(668265263))) ^ 0x5bf03635) % 997;
            let star = if ny < 0.42 && hash == 0 { 110.0 } else { 0.0 };

            let r = (base[0] + accent[0] * glow * 0.65 + star).clamp(0.0, 255.0) as u8;
            let g = (base[1] + accent[1] * glow * 0.65 + star).clamp(0.0, 255.0) as u8;
            let b = (base[2] + accent[2] * glow * 0.65 + star).clamp(0.0, 255.0) as u8;
            img.put_pixel(x, y, Rgba([r, g, b, 255]));
        }
    }
    img
}

fn average_row_color(img: &RgbaImage, y: u32) -> Rgba<u8> {
    let w = img.width().max(1);
    let yy = y.min(img.height().saturating_sub(1));
    let mut r = 0u64;
    let mut g = 0u64;
    let mut b = 0u64;
    for x in 0..w {
        let p = img.get_pixel(x, yy);
        r += p[0] as u64;
        g += p[1] as u64;
        b += p[2] as u64;
    }
    Rgba([(r / w as u64) as u8, (g / w as u64) as u8, (b / w as u64) as u8, 255])
}

fn build_cap_face(strip: &RgbaImage, face: u32, is_top: bool) -> RgbaImage {
    let row_y = if is_top { 0 } else { strip.height().saturating_sub(1) };
    let center = average_row_color(strip, row_y);
    let sw = strip.width().max(1);
    let mut cap = RgbaImage::new(face, face);
    let half = (face as f32) * 0.5;
    for y in 0..face {
        let ny = (y as f32 + 0.5 - half) / half; // -1..1
        for x in 0..face {
            let nx = (x as f32 + 0.5 - half) / half; // -1..1
            let edge_t = nx.abs().max(ny.abs()).clamp(0.0, 1.0);
            let angle = ny.atan2(nx); // -PI..PI
            let u = ((angle / TAU) + 0.5).rem_euclid(1.0);
            let sx = ((u * (sw as f32)).floor() as u32).min(sw - 1);
            let edge_px = *strip.get_pixel(sx, row_y);
            let k = edge_t * edge_t;
            let r = (center[0] as f32 * (1.0 - k) + edge_px[0] as f32 * k).clamp(0.0, 255.0) as u8;
            let g = (center[1] as f32 * (1.0 - k) + edge_px[1] as f32 * k).clamp(0.0, 255.0) as u8;
            let b = (center[2] as f32 * (1.0 - k) + edge_px[2] as f32 * k).clamp(0.0, 255.0) as u8;
            cap.put_pixel(x, y, Rgba([r, g, b, 255]));
        }
    }
    cap
}

fn build_panorama_faces(opts: &PanoramaOptions) -> Result<[RgbaImage; 6], String> {
    let face = match opts.face_size {
        256 | 512 | 1024 => opts.face_size,
        _ => 256,
    };
    let strip_w = face * 4;
    let strip_h = face;

    let mut strip = if let Some(ref p) = opts.image_path {
        if !p.trim().is_empty() {
            let src = load_image_file(p)?;
            crop_cover(&src, strip_w, strip_h, FilterType::Triangle)
        } else {
            generate_preset_panorama(&opts.preset, strip_w, strip_h)
        }
    } else {
        generate_preset_panorama(&opts.preset, strip_w, strip_h)
    };

    let bright = opts.brightness.clamp(0.4, 1.6);
    if (bright - 1.0).abs() > 0.01 {
        for px in strip.pixels_mut() {
            px[0] = (px[0] as f32 * bright).clamp(0.0, 255.0) as u8;
            px[1] = (px[1] as f32 * bright).clamp(0.0, 255.0) as u8;
            px[2] = (px[2] as f32 * bright).clamp(0.0, 255.0) as u8;
        }
    }

    let sigma = opts.blur_sigma.clamp(0.0, 6.0);
    if sigma >= 0.25 {
        // Horizontal wrap-around padding eliminates the vertical seam between panorama_3 and panorama_0
        let pad = ((sigma * 3.0).ceil() as u32).clamp(8, face / 2);
        let mut padded = RgbaImage::new(strip_w + pad * 2, strip_h);
        let left_tail = crop_imm(&strip, strip_w - pad, 0, pad, strip_h).to_image();
        let right_head = crop_imm(&strip, 0, 0, pad, strip_h).to_image();
        overlay(&mut padded, &left_tail, 0, 0);
        overlay(&mut padded, &strip, pad as i64, 0);
        overlay(&mut padded, &right_head, (pad + strip_w) as i64, 0);
        let blurred = blur(&padded, sigma);
        strip = crop_imm(&blurred, pad, 0, strip_w, strip_h).to_image();
    }

    let f0 = crop_imm(&strip, 0, 0, face, face).to_image();
    let f1 = crop_imm(&strip, face, 0, face, face).to_image();
    let f2 = crop_imm(&strip, face * 2, 0, face, face).to_image();
    let f3 = crop_imm(&strip, face * 3, 0, face, face).to_image();

    // Smooth radial zenith (panorama_4) & nadir (panorama_5) matched to the strip edges
    let f4 = build_cap_face(&strip, face, true);
    let f5 = build_cap_face(&strip, face, false);

    Ok([f0, f1, f2, f3, f4, f5])
}

pub fn preview_panorama(opts: &PanoramaOptions) -> Result<String, String> {
    let mut preview_opts = opts.clone();
    preview_opts.face_size = 256;
    let faces = build_panorama_faces(&preview_opts)?;
    let mut strip = RgbaImage::new(256 * 4, 256);
    for (i, face) in faces.iter().take(4).enumerate() {
        overlay(&mut strip, face, (i as u32 * 256) as i64, 0);
    }
    let small = resize(&strip, 640, 160, FilterType::Triangle);
    Ok(png_to_data_url(&rgba_to_png_bytes(&small)?))
}

pub fn export_panorama_pack(
    opts: &PanoramaOptions,
    target_version_id: &str,
    pack_name: &str,
    output_path: &Path,
    export_format: ExportFormat,
) -> Result<CreatorExportResult, String> {
    let target = find_by_id(target_version_id)
        .ok_or_else(|| format!("Nieznana wersja: {}", target_version_id))?;
    let faces = build_panorama_faces(opts)?;
    let mut files: BTreeMap<String, Vec<u8>> = BTreeMap::new();
    for (idx, img) in faces.iter().enumerate() {
        files.insert(
            format!("assets/minecraft/textures/gui/title/background/panorama_{}.png", idx),
            rgba_to_png_bytes(img)?,
        );
    }
    let icon = crop_cover(&faces[0], 64, 64, FilterType::Triangle);
    files.insert("pack.png".into(), rgba_to_png_bytes(&icon)?);
    let mcmeta = rewrite_pack_mcmeta(
        None,
        target.pack_format,
        target.uses_min_max_format,
        target.minor_format,
        &format!("{} (Panorama RCraft)", pack_name),
    )
    .map_err(|e| e.to_string())?;
    files.insert("pack.mcmeta".into(), mcmeta);

    let count = write_pack(&files, output_path, export_format).map_err(|e| e.to_string())?;
    Ok(CreatorExportResult {
        output_path: output_path.display().to_string(),
        total_files_written: count,
        summary: format!(
            "Zapisano panoramę 6 ścian ({}px) do {}",
            opts.face_size,
            output_path.display()
        ),
    })
}

// =========================================================================
// 3. KREATOR GUI (Inventory / Chest / Crafting Table / Furnace)
// =========================================================================

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GuiOptions {
    pub image_path: Option<String>,
    pub accent_hex: String,
    pub bg_hex: String,
    pub opacity_pct: u32,
    pub dim_pct: u32,
    pub include_inventory: bool,
    pub include_chest: bool,
    pub include_crafting: bool,
    pub include_furnace: bool,
}

fn fill_rect(img: &mut RgbaImage, x: u32, y: u32, w: u32, h: u32, color: Rgba<u8>) {
    let mw = img.width();
    let mh = img.height();
    for py in y..(y + h).min(mh) {
        for px in x..(x + w).min(mw) {
            let prev = *img.get_pixel(px, py);
            img.put_pixel(px, py, blend_rgba(prev, color));
        }
    }
}

fn draw_rect_border(img: &mut RgbaImage, x: u32, y: u32, w: u32, h: u32, color: Rgba<u8>) {
    if w == 0 || h == 0 {
        return;
    }
    fill_rect(img, x, y, w, 1, color);
    fill_rect(img, x, y + h - 1, w, 1, color);
    fill_rect(img, x, y, 1, h, color);
    fill_rect(img, x + w - 1, y, 1, h, color);
}

fn draw_slot(img: &mut RgbaImage, x: u32, y: u32, accent: Rgba<u8>) {
    fill_rect(img, x, y, 18, 18, Rgba([10, 8, 6, 135]));
    draw_rect_border(img, x, y, 18, 18, Rgba([accent[0], accent[1], accent[2], 145]));
}

fn draw_player_inventory(img: &mut RgbaImage, top_y: u32, accent: Rgba<u8>) {
    for row in 0..3u32 {
        for col in 0..9u32 {
            draw_slot(img, 7 + col * 18, top_y + row * 18, accent);
        }
    }
    let hotbar_y = top_y + 58;
    for col in 0..9u32 {
        draw_slot(img, 7 + col * 18, hotbar_y, accent);
    }
}

fn build_gui_panel(panel_w: u32, panel_h: u32, opts: &GuiOptions, bg_src: Option<&RgbaImage>) -> RgbaImage {
    let mut sheet = RgbaImage::new(256, 256);
    let accent = parse_hex(&opts.accent_hex, Rgba([217, 155, 82, 255]));
    let base_bg = parse_hex(&opts.bg_hex, Rgba([30, 22, 16, 255]));
    let alpha = ((opts.opacity_pct.clamp(15, 100) as f32 / 100.0) * 255.0) as u8;
    let dim_alpha = ((opts.dim_pct.clamp(0, 85) as f32 / 100.0) * 255.0) as u8;

    let mut panel = if let Some(src) = bg_src {
        crop_cover(src, panel_w, panel_h, FilterType::Triangle)
    } else {
        let mut grad = RgbaImage::new(panel_w, panel_h);
        for y in 0..panel_h {
            let k = y as f32 / panel_h.max(1) as f32;
            let r = (base_bg[0] as f32 * (1.12 - 0.35 * k)).clamp(0.0, 255.0) as u8;
            let g = (base_bg[1] as f32 * (1.12 - 0.35 * k)).clamp(0.0, 255.0) as u8;
            let b = (base_bg[2] as f32 * (1.12 - 0.35 * k)).clamp(0.0, 255.0) as u8;
            for x in 0..panel_w {
                grad.put_pixel(x, y, Rgba([r, g, b, 255]));
            }
        }
        grad
    };

    for p in panel.pixels_mut() {
        p[3] = ((p[3] as f32) * (alpha as f32 / 255.0)).clamp(0.0, 255.0) as u8;
    }
    overlay(&mut sheet, &panel, 0, 0);
    fill_rect(&mut sheet, 0, 0, panel_w, panel_h, Rgba([8, 6, 4, dim_alpha]));
    draw_rect_border(&mut sheet, 0, 0, panel_w, panel_h, Rgba([18, 12, 8, 255]));
    draw_rect_border(&mut sheet, 1, 1, panel_w - 2, panel_h - 2, accent);

    sheet
}

fn build_gui_inventory(opts: &GuiOptions, bg_src: Option<&RgbaImage>) -> RgbaImage {
    let accent = parse_hex(&opts.accent_hex, Rgba([217, 155, 82, 255]));
    let mut img = build_gui_panel(176, 166, opts, bg_src);
    // Armor slots
    for row in 0..4u32 {
        draw_slot(&mut img, 7, 7 + row * 18, accent);
    }
    // Player preview frame
    fill_rect(&mut img, 25, 7, 51, 72, Rgba([10, 8, 6, 165]));
    draw_rect_border(&mut img, 25, 7, 51, 72, Rgba([accent[0], accent[1], accent[2], 145]));
    // Offhand slot
    draw_slot(&mut img, 76, 61, accent);
    // 2x2 crafting grid + result
    for r in 0..2u32 {
        for c in 0..2u32 {
            draw_slot(&mut img, 97 + c * 18, 17 + r * 18, accent);
        }
    }
    draw_slot(&mut img, 153, 27, accent);
    draw_player_inventory(&mut img, 83, accent);
    img
}

fn build_gui_chest(opts: &GuiOptions, bg_src: Option<&RgbaImage>) -> RgbaImage {
    let accent = parse_hex(&opts.accent_hex, Rgba([217, 155, 82, 255]));
    let mut img = build_gui_panel(176, 222, opts, bg_src);
    for row in 0..6u32 {
        for col in 0..9u32 {
            draw_slot(&mut img, 7 + col * 18, 17 + row * 18, accent);
        }
    }
    draw_player_inventory(&mut img, 139, accent);
    img
}

fn build_gui_crafting(opts: &GuiOptions, bg_src: Option<&RgbaImage>) -> RgbaImage {
    let accent = parse_hex(&opts.accent_hex, Rgba([217, 155, 82, 255]));
    let mut img = build_gui_panel(176, 166, opts, bg_src);
    for r in 0..3u32 {
        for c in 0..3u32 {
            draw_slot(&mut img, 29 + c * 18, 16 + r * 18, accent);
        }
    }
    fill_rect(&mut img, 119, 30, 26, 26, Rgba([10, 8, 6, 150]));
    draw_rect_border(&mut img, 119, 30, 26, 26, accent);
    draw_player_inventory(&mut img, 83, accent);
    img
}

fn draw_furnace_flame(accent: Rgba<u8>) -> RgbaImage {
    let mut img = RgbaImage::new(14, 14);
    let core = Rgba([255, 232, 128, 255]);
    let mid = Rgba([
        ((accent[0] as u16 + 255) / 2) as u8,
        ((accent[1] as u16 + 140) / 2) as u8,
        42,
        255,
    ]);
    let rows = [
        "..............",
        "......##......",
        ".....###......",
        "....#####.....",
        "...######..#..",
        "..########.##.",
        ".############.",
        ".#####**#####.",
        ".####****####.",
        "..###****###..",
        "..###****###..",
        "...##****##...",
        "....######....",
        "..............",
    ];
    for (y, row) in rows.iter().enumerate() {
        for (x, ch) in row.chars().enumerate() {
            if ch == '#' {
                img.put_pixel(x as u32, y as u32, mid);
            } else if ch == '*' {
                img.put_pixel(x as u32, y as u32, core);
            }
        }
    }
    img
}

fn draw_furnace_arrow(accent: Rgba<u8>) -> RgbaImage {
    let mut img = RgbaImage::new(24, 16);
    fill_rect(&mut img, 0, 5, 16, 6, accent);
    for step in 0..8u32 {
        let h = 15u32.saturating_sub(step * 2).max(1);
        let y = (16 - h) / 2;
        fill_rect(&mut img, 16 + step, y, 1, h, accent);
    }
    img
}

fn build_gui_furnace(opts: &GuiOptions, bg_src: Option<&RgbaImage>) -> RgbaImage {
    let accent = parse_hex(&opts.accent_hex, Rgba([217, 155, 82, 255]));
    let mut img = build_gui_panel(176, 166, opts, bg_src);
    draw_slot(&mut img, 55, 16, accent);
    // Faint flame indicator background
    let flame_bg = draw_furnace_flame(Rgba([45, 34, 26, 255]));
    for (x, y, px) in flame_bg.enumerate_pixels() {
        if px[3] > 0 {
            img.put_pixel(56 + x, 36 + y, Rgba([18, 12, 10, 120]));
        }
    }
    draw_slot(&mut img, 55, 52, accent);
    fill_rect(&mut img, 111, 30, 26, 26, Rgba([10, 8, 6, 150]));
    draw_rect_border(&mut img, 111, 30, 26, 26, accent);
    // Lit flame & burn arrow sprites stored at standard legacy UV coordinates (176, 0) & (176, 14)
    let flame = draw_furnace_flame(accent);
    let arrow = draw_furnace_arrow(accent);
    overlay(&mut img, &flame, 176, 0);
    overlay(&mut img, &arrow, 176, 14);
    // Also subtle arrow silhouette inside the panel
    fill_rect(&mut img, 79, 39, 18, 4, Rgba([accent[0], accent[1], accent[2], 95]));
    draw_player_inventory(&mut img, 83, accent);
    img
}

fn load_optional_bg(path: &Option<String>) -> Result<Option<RgbaImage>, String> {
    match path {
        Some(p) if !p.trim().is_empty() => Ok(Some(load_image_file(p)?)),
        _ => Ok(None),
    }
}

pub fn preview_gui(opts: &GuiOptions, container: Option<&str>) -> Result<String, String> {
    let bg = load_optional_bg(&opts.image_path)?;
    let (sheet, w, h) = match container.unwrap_or("inventory") {
        "chest" => (build_gui_chest(opts, bg.as_ref()), 176, 222),
        "crafting" => (build_gui_crafting(opts, bg.as_ref()), 176, 166),
        "furnace" => (build_gui_furnace(opts, bg.as_ref()), 176, 166),
        _ => (build_gui_inventory(opts, bg.as_ref()), 176, 166),
    };
    let cropped = crop_imm(&sheet, 0, 0, w, h).to_image();
    let scaled = resize(&cropped, w * 2, h * 2, FilterType::Nearest);
    Ok(png_to_data_url(&rgba_to_png_bytes(&scaled)?))
}

pub fn export_gui_pack(
    opts: &GuiOptions,
    target_version_id: &str,
    pack_name: &str,
    output_path: &Path,
    export_format: ExportFormat,
) -> Result<CreatorExportResult, String> {
    let target = find_by_id(target_version_id)
        .ok_or_else(|| format!("Nieznana wersja: {}", target_version_id))?;
    let bg = load_optional_bg(&opts.image_path)?;
    let mut files: BTreeMap<String, Vec<u8>> = BTreeMap::new();

    if opts.include_inventory {
        files.insert(
            "assets/minecraft/textures/gui/container/inventory.png".into(),
            rgba_to_png_bytes(&build_gui_inventory(opts, bg.as_ref()))?,
        );
    }
    if opts.include_chest {
        files.insert(
            "assets/minecraft/textures/gui/container/generic_54.png".into(),
            rgba_to_png_bytes(&build_gui_chest(opts, bg.as_ref()))?,
        );
    }
    if opts.include_crafting {
        files.insert(
            "assets/minecraft/textures/gui/container/crafting_table.png".into(),
            rgba_to_png_bytes(&build_gui_crafting(opts, bg.as_ref()))?,
        );
    }
    if opts.include_furnace {
        files.insert(
            "assets/minecraft/textures/gui/container/furnace.png".into(),
            rgba_to_png_bytes(&build_gui_furnace(opts, bg.as_ref()))?,
        );
        if target.pack_format >= 18 {
            let accent = parse_hex(&opts.accent_hex, Rgba([217, 155, 82, 255]));
            files.insert(
                "assets/minecraft/textures/gui/sprites/container/furnace/lit_progress.png".into(),
                rgba_to_png_bytes(&draw_furnace_flame(accent))?,
            );
            files.insert(
                "assets/minecraft/textures/gui/sprites/container/furnace/burn_progress.png".into(),
                rgba_to_png_bytes(&draw_furnace_arrow(accent))?,
            );
        }
    }
    if files.is_empty() {
        return Err("Zaznacz przynajmniej jedno okno GUI do eksportu.".into());
    }

    let icon_src = build_gui_inventory(opts, bg.as_ref());
    let icon = crop_cover(&crop_imm(&icon_src, 0, 0, 166, 166).to_image(), 64, 64, FilterType::Triangle);
    files.insert("pack.png".into(), rgba_to_png_bytes(&icon)?);

    let mcmeta = rewrite_pack_mcmeta(
        None,
        target.pack_format,
        target.uses_min_max_format,
        target.minor_format,
        &format!("{} (GUI RCraft)", pack_name),
    )
    .map_err(|e| e.to_string())?;
    files.insert("pack.mcmeta".into(), mcmeta);

    let count = write_pack(&files, output_path, export_format).map_err(|e| e.to_string())?;
    Ok(CreatorExportResult {
        output_path: output_path.display().to_string(),
        total_files_written: count,
        summary: format!("Zapisano własne GUI ({} pl.) do {}", count, output_path.display()),
    })
}

// =========================================================================
// 4. KREATOR GLINTÓW (Enchantment Glint)
// =========================================================================

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GlintOptions {
    pub pattern: String, // "diagonal" | "double" | "wave" | "sparkle" | "plasma"
    pub primary_hex: String,
    pub secondary_hex: String,
    pub intensity_pct: u32,
    pub resolution: u32, // 64 | 128 | 256
}

fn draw_glint_texture(opts: &GlintOptions) -> RgbaImage {
    let size = match opts.resolution {
        64 | 128 | 256 => opts.resolution,
        _ => 128,
    };
    let c1 = parse_hex(&opts.primary_hex, Rgba([214, 122, 255, 255]));
    let c2 = parse_hex(&opts.secondary_hex, Rgba([96, 198, 255, 255]));
    let gain = opts.intensity_pct.clamp(20, 100) as f32 / 100.0;

    let mut img = RgbaImage::new(size, size);
    for y in 0..size {
        let v = y as f32 / size as f32;
        for x in 0..size {
            let u = x as f32 / size as f32;
            let val = match opts.pattern.as_str() {
                "double" => {
                    let a = ((u + v) * TAU * 3.0).sin() * 0.5 + 0.5;
                    let b = ((u - v) * TAU * 3.0).sin() * 0.5 + 0.5;
                    (a.powf(2.4) * 0.65 + b.powf(2.4) * 0.65).clamp(0.0, 1.0)
                }
                "wave" => {
                    let warp = (v * TAU * 2.0).sin() * 0.14;
                    let w = ((u + v + warp) * TAU * 3.0).sin() * 0.5 + 0.5;
                    w.powf(2.0)
                }
                "sparkle" => {
                    let a = ((u * TAU * 4.0).sin() * (v * TAU * 4.0).cos()).abs();
                    let b = (((u + v) * TAU * 2.0).cos() * 0.5 + 0.5).powf(2.2);
                    (a.powf(1.8) * 0.8 + b * 0.5).clamp(0.0, 1.0)
                }
                "plasma" => {
                    let a = (u * TAU * 2.0).sin();
                    let b = (v * TAU * 2.0).cos();
                    let c = ((u + v) * TAU * 2.0).sin();
                    let d = ((u - v) * TAU * 3.0).cos();
                    ((a + b + c + d) * 0.125 + 0.5).clamp(0.0, 1.0).powf(1.35)
                }
                _ => {
                    // "diagonal"
                    let w = ((u + v) * TAU * 2.0).sin() * 0.5 + 0.5;
                    let hi = ((u + v) * TAU * 4.0 + 1.1).sin() * 0.5 + 0.5;
                    (w.powf(2.1) * 0.78 + hi.powf(4.0) * 0.35).clamp(0.0, 1.0)
                }
            };

            let mix = ((u * TAU).sin() * 0.25 + (v * TAU).cos() * 0.25 + 0.5).clamp(0.0, 1.0);
            let cr = c1[0] as f32 * (1.0 - mix) + c2[0] as f32 * mix;
            let cg = c1[1] as f32 * (1.0 - mix) + c2[1] as f32 * mix;
            let cb = c1[2] as f32 * (1.0 - mix) + c2[2] as f32 * mix;

            let strength = (val * gain).clamp(0.0, 1.0);
            img.put_pixel(
                x,
                y,
                Rgba([
                    (cr * strength).clamp(0.0, 255.0) as u8,
                    (cg * strength).clamp(0.0, 255.0) as u8,
                    (cb * strength).clamp(0.0, 255.0) as u8,
                    255,
                ]),
            );
        }
    }
    img
}

pub fn preview_glint(opts: &GlintOptions) -> Result<String, String> {
    let mut p = opts.clone();
    p.resolution = 128;
    let img = draw_glint_texture(&p);
    Ok(png_to_data_url(&rgba_to_png_bytes(&img)?))
}

pub fn export_glint_pack(
    opts: &GlintOptions,
    target_version_id: &str,
    pack_name: &str,
    output_path: &Path,
    export_format: ExportFormat,
) -> Result<CreatorExportResult, String> {
    let target = find_by_id(target_version_id)
        .ok_or_else(|| format!("Nieznana wersja: {}", target_version_id))?;
    let img = draw_glint_texture(opts);
    let png = rgba_to_png_bytes(&img)?;
    let icon = resize(&img, 64, 64, FilterType::Triangle);

    let mut files: BTreeMap<String, Vec<u8>> = BTreeMap::new();
    if target.pack_format >= 13 {
        files.insert(
            "assets/minecraft/textures/misc/enchanted_glint_item.png".into(),
            png.clone(),
        );
        files.insert(
            "assets/minecraft/textures/misc/enchanted_glint_entity.png".into(),
            png,
        );
    } else {
        files.insert(
            "assets/minecraft/textures/misc/enchanted_item_glint.png".into(),
            png,
        );
    }
    files.insert("pack.png".into(), rgba_to_png_bytes(&icon)?);

    let mcmeta = rewrite_pack_mcmeta(
        None,
        target.pack_format,
        target.uses_min_max_format,
        target.minor_format,
        &format!("{} (Glint RCraft)", pack_name),
    )
    .map_err(|e| e.to_string())?;
    files.insert("pack.mcmeta".into(), mcmeta);

    let count = write_pack(&files, output_path, export_format).map_err(|e| e.to_string())?;
    Ok(CreatorExportResult {
        output_path: output_path.display().to_string(),
        total_files_written: count,
        summary: format!(
            "Zapisano glint ({}, {}px) do {}",
            opts.pattern,
            opts.resolution,
            output_path.display()
        ),
    })
}
