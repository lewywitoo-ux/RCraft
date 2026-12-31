use std::collections::BTreeMap;
use std::f32::consts::TAU;
use std::fs::{self, File};
use std::io::{BufReader, Cursor};
use std::path::Path;
use std::process::Command;

use base64::engine::general_purpose::STANDARD as BASE64;
use base64::Engine;
use image::codecs::gif::GifDecoder;
use image::imageops::{crop_imm, overlay, resize, FilterType};
use image::{AnimationDecoder, ImageFormat, Rgba, RgbaImage};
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

fn darken(c: Rgba<u8>, k: f32) -> Rgba<u8> {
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
// 1. KREATOR HUD (Crosshair, Hearts, XP bar)
// =========================================================================

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HudOptions {
    pub crosshair_style: String, // "cross" | "dot" | "plus" | "ring" | "x"
    pub crosshair_hex: String,
    pub heart_hex: String,
    pub xp_hex: String,
    pub outline: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HudPreviewResult {
    pub crosshair_data_url: String,
    pub heart_full_data_url: String,
    pub xp_bar_data_url: String,
}

fn draw_crosshair(opts: &HudOptions) -> RgbaImage {
    let mut img = RgbaImage::new(15, 15);
    let c = parse_hex(&opts.crosshair_hex, Rgba([255, 255, 255, 255]));
    let edge = Rgba([0, 0, 0, 210]);
    match opts.crosshair_style.as_str() {
        "dot" => {
            for y in 6..=8 {
                for x in 6..=8 {
                    img.put_pixel(x, y, c);
                }
            }
        }
        "plus" => {
            for d in 3..=11 {
                img.put_pixel(d, 7, c);
                img.put_pixel(7, d, c);
            }
        }
        "ring" => {
            for y in 0..15i32 {
                for x in 0..15i32 {
                    let dx = x - 7;
                    let dy = y - 7;
                    let dist = ((dx * dx + dy * dy) as f32).sqrt();
                    if (dist - 4.0).abs() <= 0.65 {
                        img.put_pixel(x as u32, y as u32, c);
                    }
                }
            }
            img.put_pixel(7, 7, c);
        }
        "x" => {
            for d in 3..=11u32 {
                img.put_pixel(d, d, c);
                img.put_pixel(14 - d, d, c);
            }
        }
        _ => {
            // "cross" with center gap (PvP favorite)
            for d in [2u32, 3, 4, 5, 9, 10, 11, 12] {
                img.put_pixel(d, 7, c);
                img.put_pixel(7, d, c);
            }
            img.put_pixel(7, 7, c);
        }
    }
    if opts.outline {
        let mut out = img.clone();
        for y in 0..15 {
            for x in 0..15 {
                if img.get_pixel(x, y)[3] > 20 {
                    continue;
                }
                let near = (x > 0 && img.get_pixel(x - 1, y)[3] > 20)
                    || (x < 14 && img.get_pixel(x + 1, y)[3] > 20)
                    || (y > 0 && img.get_pixel(x, y - 1)[3] > 20)
                    || (y < 14 && img.get_pixel(x, y + 1)[3] > 20);
                if near {
                    out.put_pixel(x, y, edge);
                }
            }
        }
        return out;
    }
    img
}

fn draw_heart(fill: Rgba<u8>, half: bool, empty_only: bool) -> RgbaImage {
    let mask = [
        "..##.##..",
        ".#######.",
        "#########",
        "#########",
        "#########",
        ".#######.",
        "..#####..",
        "...###...",
        "....#....",
    ];
    let mut img = RgbaImage::new(9, 9);
    let hi = lighten(fill, 72);
    let lo = darken(fill, 0.65);
    let border = Rgba([16, 10, 8, 255]);
    let bg = Rgba([34, 24, 20, 220]);

    for (y, row) in mask.iter().enumerate() {
        for (x, ch) in row.chars().enumerate() {
            if ch != '#' {
                continue;
            }
            let is_edge = y == 0
                || y == 8
                || x == 0
                || x == 8
                || mask[y - 1].as_bytes()[x] != b'#'
                || mask[y + 1].as_bytes()[x] != b'#'
                || mask[y].as_bytes()[x - 1] != b'#'
                || mask[y].as_bytes()[x + 1] != b'#';
            if is_edge {
                img.put_pixel(x as u32, y as u32, border);
            } else if empty_only || (half && x >= 5) {
                img.put_pixel(x as u32, y as u32, bg);
            } else {
                let c = if (x == 2 || x == 3) && (y == 2 || y == 3) {
                    hi
                } else if y >= 6 {
                    lo
                } else {
                    fill
                };
                img.put_pixel(x as u32, y as u32, c);
            }
        }
    }
    img
}

fn draw_xp_bar(color: Rgba<u8>, filled: bool) -> RgbaImage {
    let mut img = RgbaImage::new(182, 5);
    let hi = lighten(color, 55);
    let lo = darken(color, 0.65);
    for y in 0..5u32 {
        for x in 0..182u32 {
            let border = x == 0 || x == 181 || y == 0 || y == 4;
            if border {
                img.put_pixel(x, y, Rgba([14, 10, 8, 255]));
            } else if !filled {
                img.put_pixel(x, y, Rgba([28, 20, 16, 210]));
            } else {
                let c = if y == 1 {
                    hi
                } else if y == 3 {
                    lo
                } else {
                    color
                };
                img.put_pixel(x, y, c);
            }
        }
    }
    img
}

pub fn preview_hud(opts: &HudOptions) -> Result<HudPreviewResult, String> {
    let ch = draw_crosshair(opts);
    let hf = draw_heart(parse_hex(&opts.heart_hex, Rgba([230, 62, 62, 255])), false, false);
    let xp = draw_xp_bar(parse_hex(&opts.xp_hex, Rgba([128, 232, 84, 255])), true);
    Ok(HudPreviewResult {
        crosshair_data_url: png_to_data_url(&rgba_to_png_bytes(&ch)?),
        heart_full_data_url: png_to_data_url(&rgba_to_png_bytes(&hf)?),
        xp_bar_data_url: png_to_data_url(&rgba_to_png_bytes(&xp)?),
    })
}

pub fn export_hud_pack(
    opts: &HudOptions,
    target_version_id: &str,
    pack_name: &str,
    output_path: &Path,
    export_format: ExportFormat,
) -> Result<CreatorExportResult, String> {
    let target = find_by_id(target_version_id)
        .ok_or_else(|| format!("Nieznana wersja: {}", target_version_id))?;
    let heart_c = parse_hex(&opts.heart_hex, Rgba([230, 62, 62, 255]));
    let xp_c = parse_hex(&opts.xp_hex, Rgba([128, 232, 84, 255]));

    let ch = draw_crosshair(opts);
    let h_container = draw_heart(heart_c, false, true);
    let h_full = draw_heart(heart_c, false, false);
    let h_half = draw_heart(heart_c, true, false);
    let xp_bg = draw_xp_bar(xp_c, false);
    let xp_prog = draw_xp_bar(xp_c, true);

    if target.pack_format < 18 {
        return Err(
            "HUD (celownik, serca, pasek XP) zapisuje się jako osobne sprite'y od wersji 1.20.2. Starsze wersje używają jednego atlasu icons.png — RCraft nie podmienia go pustym plikiem, bo zniknąłby cały interfejs (hotbar, głód, pancerz)."
                .into(),
        );
    }

    let mut files: BTreeMap<String, Vec<u8>> = BTreeMap::new();
    files.insert("assets/minecraft/textures/gui/sprites/hud/crosshair.png".into(), rgba_to_png_bytes(&ch)?);
    files.insert("assets/minecraft/textures/gui/sprites/hud/heart/container.png".into(), rgba_to_png_bytes(&h_container)?);
    files.insert("assets/minecraft/textures/gui/sprites/hud/heart/full.png".into(), rgba_to_png_bytes(&h_full)?);
    files.insert("assets/minecraft/textures/gui/sprites/hud/heart/half.png".into(), rgba_to_png_bytes(&h_half)?);
    files.insert("assets/minecraft/textures/gui/sprites/hud/experience_bar_background.png".into(), rgba_to_png_bytes(&xp_bg)?);
    files.insert("assets/minecraft/textures/gui/sprites/hud/experience_bar_progress.png".into(), rgba_to_png_bytes(&xp_prog)?);

    let icon = resize(&h_full, 64, 64, FilterType::Nearest);
    files.insert("pack.png".into(), rgba_to_png_bytes(&icon)?);
    files.insert(
        "pack.mcmeta".into(),
        rewrite_pack_mcmeta(
            None,
            target.pack_format,
            target.uses_min_max_format,
            target.minor_format,
            &format!("{} (HUD RCraft)", pack_name),
        )
        .map_err(|e| e.to_string())?,
    );

    let count = write_pack(&files, output_path, export_format).map_err(|e| e.to_string())?;
    Ok(CreatorExportResult {
        output_path: output_path.display().to_string(),
        total_files_written: count,
        summary: format!("Zapisano HUD ({} pl.) do {}", count, output_path.display()),
    })
}

// =========================================================================
// 2. KREATOR ANIMACJI (GIF -> vertical strip PNG + .mcmeta)
// =========================================================================

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AnimationOptions {
    pub gif_path: String,
    pub target_category: String, // "item" | "block"
    pub target_name: String,     // e.g. "diamond_sword", "totem_of_undying", "obsidian"
    pub frame_size: u32,         // 16 | 32 | 64
    pub frametime: u32,          // ticks per frame (1..=40)
    pub interpolate: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AnimationPreviewResult {
    pub strip_preview_data_url: String,
    pub frame_count: usize,
    pub frame_data_urls: Vec<String>,
}

fn decode_gif_frames(gif_path: &str, size: u32) -> Result<Vec<RgbaImage>, String> {
    let p = Path::new(gif_path);
    if !p.exists() {
        return Err(format!("Nie znaleziono pliku GIF: {}", gif_path));
    }
    let file = File::open(p).map_err(|e| format!("Błąd otwierania GIF: {}", e))?;
    let decoder = GifDecoder::new(BufReader::new(file))
        .map_err(|e| format!("Nieprawidłowy plik GIF: {}", e))?;
    let frames = decoder
        .into_frames()
        .collect_frames()
        .map_err(|e| format!("Błąd dekodowania klatek GIF: {}", e))?;
    if frames.is_empty() {
        return Err("Plik GIF nie zawiera żadnych klatek.".into());
    }
    let s = match size {
        16 | 32 | 64 => size,
        _ => 32,
    };
    let mut out = Vec::with_capacity(frames.len().min(64));
    for frame in frames.into_iter().take(64) {
        let buf = frame.into_buffer();
        let (w, h) = buf.dimensions();
        let side = w.min(h).max(1);
        let cx = (w.saturating_sub(side)) / 2;
        let cy = (h.saturating_sub(side)) / 2;
        let sq = crop_imm(&buf, cx, cy, side, side).to_image();
        out.push(resize(&sq, s, s, FilterType::Triangle));
    }
    Ok(out)
}

pub fn preview_animation(opts: &AnimationOptions) -> Result<AnimationPreviewResult, String> {
    let preview_size = match opts.frame_size {
        16 | 32 | 64 => opts.frame_size,
        _ => 32,
    };
    let frames = decode_gif_frames(&opts.gif_path, preview_size)?;
    let shown = frames.len().min(6);
    let mut strip = RgbaImage::new((shown as u32) * preview_size, preview_size);
    for (i, frame) in frames.iter().take(shown).enumerate() {
        overlay(&mut strip, frame, (i as u32 * preview_size) as i64, 0);
    }
    let mut frame_data_urls = Vec::with_capacity(frames.len().min(24));
    for frame in frames.iter().take(24) {
        let up = resize(frame, 96, 96, FilterType::Nearest);
        frame_data_urls.push(png_to_data_url(&rgba_to_png_bytes(&up)?));
    }
    Ok(AnimationPreviewResult {
        strip_preview_data_url: png_to_data_url(&rgba_to_png_bytes(&strip)?),
        frame_count: frames.len(),
        frame_data_urls,
    })
}

pub fn export_animation_pack(
    opts: &AnimationOptions,
    target_version_id: &str,
    pack_name: &str,
    output_path: &Path,
    export_format: ExportFormat,
) -> Result<CreatorExportResult, String> {
    let target = find_by_id(target_version_id)
        .ok_or_else(|| format!("Nieznana wersja: {}", target_version_id))?;
    let safe_name: String = opts
        .target_name
        .trim()
        .to_ascii_lowercase()
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '_')
        .collect();
    if safe_name.is_empty() {
        return Err("Podaj nazwę przedmiotu lub bloku (np. diamond_sword).".into());
    }

    let size = match opts.frame_size {
        16 | 32 | 64 => opts.frame_size,
        _ => 32,
    };
    let frames = decode_gif_frames(&opts.gif_path, size)?;
    let mut sheet = RgbaImage::new(size, size * frames.len() as u32);
    for (i, frame) in frames.iter().enumerate() {
        overlay(&mut sheet, frame, 0, (i as u32 * size) as i64);
    }

    let folder = match (opts.target_category.as_str(), target.pack_format >= 4) {
        ("block", true) => "block",
        ("block", false) => "blocks",
        (_, true) => "item",
        (_, false) => "items",
    };

    let mcmeta_anim = serde_json::json!({
        "animation": {
            "interpolate": opts.interpolate,
            "frametime": opts.frametime.clamp(1, 40)
        }
    });
    let base_path = format!("assets/minecraft/textures/{}/{}.png", folder, safe_name);
    let mut files: BTreeMap<String, Vec<u8>> = BTreeMap::new();
    files.insert(base_path.clone(), rgba_to_png_bytes(&sheet)?);
    files.insert(
        format!("{}.mcmeta", base_path),
        serde_json::to_vec_pretty(&mcmeta_anim).map_err(|e| e.to_string())?,
    );
    files.insert("pack.png".into(), rgba_to_png_bytes(&resize(&frames[0], 64, 64, FilterType::Nearest))?);
    files.insert(
        "pack.mcmeta".into(),
        rewrite_pack_mcmeta(
            None,
            target.pack_format,
            target.uses_min_max_format,
            target.minor_format,
            &format!("{} (Animacja RCraft: {})", pack_name, safe_name),
        )
        .map_err(|e| e.to_string())?,
    );

    let count = write_pack(&files, output_path, export_format).map_err(|e| e.to_string())?;
    Ok(CreatorExportResult {
        output_path: output_path.display().to_string(),
        total_files_written: count,
        summary: format!(
            "Zapisano animację {} ({} klatek) do {}",
            safe_name,
            frames.len(),
            output_path.display()
        ),
    })
}

// =========================================================================
// 3. KREATOR NIEBA (Sun, Moon Phases, OptiFine Skybox)
// =========================================================================

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SkyOptions {
    pub theme: String, // "amber_dusk" | "nebula" | "aurora" | "blood_moon"
    pub sun_hex: String,
    pub moon_hex: String,
    pub include_optifine_sky: bool,
    pub stars: bool,
}

fn draw_sky_texture(opts: &SkyOptions, w: u32, h: u32) -> RgbaImage {
    let (top, mid, bot) = match opts.theme.as_str() {
        "nebula" => ([10.0f32, 8.0, 28.0], [82.0, 32.0, 118.0], [20.0, 12.0, 42.0]),
        "aurora" => ([8.0, 14.0, 24.0], [32.0, 152.0, 128.0], [10.0, 26.0, 36.0]),
        "blood_moon" => ([24.0, 6.0, 8.0], [136.0, 24.0, 22.0], [18.0, 6.0, 8.0]),
        _ => ([28.0, 18.0, 14.0], [176.0, 102.0, 46.0], [20.0, 14.0, 12.0]),
    };

    let mut img = RgbaImage::new(w, h);
    for y in 0..h {
        let ny = y as f32 / h.max(1) as f32;
        for x in 0..w {
            let nx = x as f32 / w.max(1) as f32;
            let swirl = (nx * TAU * 3.0 + ny * 3.0).sin() * 0.08
                + (nx * TAU * 5.0 - ny * 4.0).cos() * 0.04;
            let t = (ny + swirl).clamp(0.0, 1.0);
            let rgb = if t < 0.55 {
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
            let hash = (x.wrapping_mul(374761393).wrapping_add(y.wrapping_mul(668265263)) ^ 0x9e3779b9) % 419;
            let star = if opts.stars && ny < 0.65 && hash == 0 {
                185.0
            } else if opts.stars && ny < 0.5 && hash == 7 {
                110.0
            } else {
                0.0
            };
            img.put_pixel(
                x,
                y,
                Rgba([
                    (rgb[0] + star).clamp(0.0, 255.0) as u8,
                    (rgb[1] + star).clamp(0.0, 255.0) as u8,
                    (rgb[2] + star).clamp(0.0, 255.0) as u8,
                    255,
                ]),
            );
        }
    }
    img
}

fn draw_celestial_disc(color: Rgba<u8>) -> RgbaImage {
    let mut img = RgbaImage::new(32, 32);
    let hi = lighten(color, 65);
    for y in 0..32u32 {
        for x in 0..32u32 {
            let dx = x as f32 - 15.5;
            let dy = y as f32 - 15.5;
            let dist = (dx * dx + dy * dy).sqrt();
            if dist <= 6.5 {
                img.put_pixel(x, y, hi);
            } else if dist <= 13.5 {
                let a = ((1.0 - (dist - 6.5) / 7.0).clamp(0.0, 1.0) * 200.0) as u8;
                img.put_pixel(x, y, Rgba([color[0], color[1], color[2], a]));
            }
        }
    }
    img
}

fn sample_sky_dir(opts: &SkyOptions, dx: f32, dy: f32, dz: f32) -> Rgba<u8> {
    let (top, mid, bot) = match opts.theme.as_str() {
        "nebula" => ([10.0f32, 8.0, 28.0], [82.0, 32.0, 118.0], [20.0, 12.0, 42.0]),
        "aurora" => ([8.0, 14.0, 24.0], [32.0, 152.0, 128.0], [10.0, 26.0, 36.0]),
        "blood_moon" => ([24.0, 6.0, 8.0], [136.0, 24.0, 22.0], [18.0, 6.0, 8.0]),
        _ => ([28.0, 18.0, 14.0], [176.0, 102.0, 46.0], [20.0, 14.0, 12.0]),
    };

    let len = (dx * dx + dy * dy + dz * dz).sqrt().max(0.0001);
    let nx = dx / len;
    let ny = dy / len;
    let nz = dz / len;
    let elev = (1.0 - ny) * 0.5; // 0 = zenith, 0.5 = horizon, 1 = nadir
    let swirl = (nx * 4.5 + nz * 3.5).sin() * 0.06 + (nz * 6.0 - nx * 3.0).cos() * 0.04;
    let t = (elev + swirl).clamp(0.0, 1.0);
    let rgb = if t < 0.55 {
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

    // Deterministic seamless 3D star dust
    let star = if opts.stars && ny > -0.1 {
        let qx = ((nx + 1.0) * 90.0) as u32;
        let qy = ((ny + 1.0) * 90.0) as u32;
        let qz = ((nz + 1.0) * 90.0) as u32;
        let hash = (qx
            .wrapping_mul(374761393)
            .wrapping_add(qy.wrapping_mul(668265263))
            .wrapping_add(qz.wrapping_mul(2147483647))
            ^ 0x9e3779b9)
            % 503;
        if hash == 0 {
            195.0
        } else if hash == 7 {
            115.0
        } else {
            0.0
        }
    } else {
        0.0
    };

    Rgba([
        (rgb[0] + star).clamp(0.0, 255.0) as u8,
        (rgb[1] + star).clamp(0.0, 255.0) as u8,
        (rgb[2] + star).clamp(0.0, 255.0) as u8,
        255,
    ])
}

/// True OptiFine 3×2 cubemap net (bottom, top, south, west, north, east) — zero seams in game.
fn draw_optifine_sky_cubemap(opts: &SkyOptions, face: u32) -> RgbaImage {
    let mut sheet = RgbaImage::new(face * 3, face * 2);
    // OptiFine layout: row 0 = [bottom, top, south], row 1 = [west, north, east]
    for row in 0..2u32 {
        for col in 0..3u32 {
            let idx = row * 3 + col;
            let ox = col * face;
            let oy = row * face;
            for py in 0..face {
                let v = (py as f32 + 0.5) / face as f32 * 2.0 - 1.0; // -1 (top) .. 1 (bottom)
                for px in 0..face {
                    let u = (px as f32 + 0.5) / face as f32 * 2.0 - 1.0; // -1 (left) .. 1 (right)
                    let (dx, dy, dz) = match idx {
                        0 => (u, -1.0, -v),  // bottom (-Y)
                        1 => (u, 1.0, v),    // top (+Y)
                        2 => (u, -v, 1.0),   // south (+Z)
                        3 => (-1.0, -v, u),  // west (-X)
                        4 => (-u, -v, -1.0), // north (-Z)
                        _ => (1.0, -v, -u),  // east (+X)
                    };
                    sheet.put_pixel(ox + px, oy + py, sample_sky_dir(opts, dx, dy, dz));
                }
            }
        }
    }
    sheet
}

fn draw_moon_phase(color: Rgba<u8>, phase: u32) -> RgbaImage {
    let mut img = RgbaImage::new(32, 32);
    let hi = lighten(color, 60);
    // phase: 0=full, 1=waning gibbous, 2=last quarter, 3=waning crescent,
    // 4=new, 5=waxing crescent, 6=first quarter, 7=waxing gibbous
    let angle = (phase % 8) as f32 / 8.0 * TAU;
    let light_x = angle.sin();
    let light_z = angle.cos();
    let r_body = 9.0f32;
    let r_glow = 14.0f32;
    for y in 0..32u32 {
        for x in 0..32u32 {
            let dx = x as f32 - 15.5;
            let dy = y as f32 - 15.5;
            let dist = (dx * dx + dy * dy).sqrt();
            if dist <= r_body {
                let nx = dx / r_body;
                let ny = dy / r_body;
                let nz = (1.0 - nx * nx - ny * ny).max(0.0).sqrt();
                let lit = nx * light_x + nz * light_z;
                if lit > 0.02 {
                    let shade = (lit * 0.55 + 0.45).clamp(0.45, 1.0);
                    let base = if lit > 0.65 { hi } else { color };
                    img.put_pixel(
                        x,
                        y,
                        Rgba([
                            (base[0] as f32 * shade).clamp(0.0, 255.0) as u8,
                            (base[1] as f32 * shade).clamp(0.0, 255.0) as u8,
                            (base[2] as f32 * shade).clamp(0.0, 255.0) as u8,
                            255,
                        ]),
                    );
                } else {
                    // Soft earthshine so even new moon is faintly visible
                    img.put_pixel(x, y, Rgba([color[0] / 8, color[1] / 8, color[2] / 8, 90]));
                }
            } else if dist <= r_glow && phase != 4 {
                let glow_scale = ((light_z + 1.0) * 0.5).clamp(0.2, 1.0);
                let a = ((1.0 - (dist - r_body) / (r_glow - r_body)).clamp(0.0, 1.0)
                    * 150.0
                    * glow_scale) as u8;
                img.put_pixel(x, y, Rgba([color[0], color[1], color[2], a]));
            }
        }
    }
    img
}

pub fn preview_sky(opts: &SkyOptions) -> Result<String, String> {
    let mut canvas = draw_sky_texture(opts, 320, 120);
    let sun = draw_celestial_disc(parse_hex(&opts.sun_hex, Rgba([255, 206, 112, 255])));
    let moon_c = parse_hex(&opts.moon_hex, Rgba([186, 214, 255, 255]));
    let moon_full = draw_moon_phase(moon_c, 0);
    let moon_crescent = draw_moon_phase(moon_c, 5);
    overlay(&mut canvas, &sun, 42, 22);
    overlay(&mut canvas, &moon_full, 188, 22);
    overlay(&mut canvas, &moon_crescent, 240, 22);
    Ok(png_to_data_url(&rgba_to_png_bytes(&canvas)?))
}

pub fn export_sky_pack(
    opts: &SkyOptions,
    target_version_id: &str,
    pack_name: &str,
    output_path: &Path,
    export_format: ExportFormat,
) -> Result<CreatorExportResult, String> {
    let target = find_by_id(target_version_id)
        .ok_or_else(|| format!("Nieznana wersja: {}", target_version_id))?;
    let sun = draw_celestial_disc(parse_hex(&opts.sun_hex, Rgba([255, 206, 112, 255])));
    let moon_c = parse_hex(&opts.moon_hex, Rgba([186, 214, 255, 255]));

    // Real 8-phase moon atlas (4x2 grid of 32x32 tiles)
    let mut moon_sheet = RgbaImage::new(128, 64);
    for phase in 0..8u32 {
        let row = phase / 4;
        let col = phase % 4;
        let tile = draw_moon_phase(moon_c, phase);
        overlay(&mut moon_sheet, &tile, (col * 32) as i64, (row * 32) as i64);
    }

    let mut files: BTreeMap<String, Vec<u8>> = BTreeMap::new();
    files.insert("assets/minecraft/textures/environment/sun.png".into(), rgba_to_png_bytes(&sun)?);
    files.insert(
        "assets/minecraft/textures/environment/moon_phases.png".into(),
        rgba_to_png_bytes(&moon_sheet)?,
    );

    if opts.include_optifine_sky {
        // Proper 3x2 OptiFine cubemap layout (768x512 = 6 x 256x256 faces)
        let sky_tex = draw_optifine_sky_cubemap(opts, 256);
        let sky_bytes = rgba_to_png_bytes(&sky_tex)?;
        files.insert("assets/minecraft/optifine/sky/world0/sky1.png".into(), sky_bytes);
        let props = "startFadeIn=0:00\nendFadeIn=0:01\nstartFadeOut=23:58\nendFadeOut=23:59\nblend=alpha\nrotate=true\nsource=./sky1.png\n";
        files.insert(
            "assets/minecraft/optifine/sky/world0/sky1.properties".into(),
            props.as_bytes().to_vec(),
        );
    }

    let icon = resize(&draw_sky_texture(opts, 64, 64), 64, 64, FilterType::Triangle);
    files.insert("pack.png".into(), rgba_to_png_bytes(&icon)?);
    files.insert(
        "pack.mcmeta".into(),
        rewrite_pack_mcmeta(
            None,
            target.pack_format,
            target.uses_min_max_format,
            target.minor_format,
            &format!("{} (Niebo RCraft)", pack_name),
        )
        .map_err(|e| e.to_string())?,
    );

    let count = write_pack(&files, output_path, export_format).map_err(|e| e.to_string())?;
    Ok(CreatorExportResult {
        output_path: output_path.display().to_string(),
        total_files_written: count,
        summary: format!("Zapisano niebo ({} pl.) do {}", count, output_path.display()),
    })
}

// =========================================================================
// 4. KREATOR PŁYT (Music Discs)
// =========================================================================

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiscOptions {
    pub audio_path: String,
    pub disc_id: String, // "pigstep" | "otherside" | "cat" | "blocks" | "chirp" | "mall" | "mellohi" | "stal" | "strad" | "ward" | "wait"
    pub subtitle: String,
    pub label_hex: String,
}

fn quiet_command(program: &str) -> Command {
    let mut cmd = Command::new(program);
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    }
    cmd
}

pub fn has_ffmpeg() -> bool {
    quiet_command("ffmpeg")
        .arg("-version")
        .output()
        .map(|o| o.status.success())
        .unwrap_or(false)
}

fn draw_disc_icon(color: Rgba<u8>) -> RgbaImage {
    let mut img = RgbaImage::new(16, 16);
    let ring = Rgba([28, 24, 22, 255]);
    let shine = Rgba([64, 56, 52, 255]);
    for y in 0..16i32 {
        for x in 0..16i32 {
            let dx = x as f32 - 7.5;
            let dy = y as f32 - 7.5;
            let d = (dx * dx + dy * dy).sqrt();
            if d >= 2.2 && d <= 6.8 {
                img.put_pixel(x as u32, y as u32, if (x + y) % 5 == 0 { shine } else { ring });
            } else if d < 2.2 && d > 0.7 {
                img.put_pixel(x as u32, y as u32, color);
            }
        }
    }
    img
}

pub fn preview_disc_icon(label_hex: &str) -> Result<String, String> {
    let icon = draw_disc_icon(parse_hex(label_hex, Rgba([217, 155, 82, 255])));
    let scaled = resize(&icon, 96, 96, FilterType::Nearest);
    Ok(png_to_data_url(&rgba_to_png_bytes(&scaled)?))
}

pub fn export_disc_pack(
    opts: &DiscOptions,
    target_version_id: &str,
    pack_name: &str,
    output_path: &Path,
    export_format: ExportFormat,
) -> Result<CreatorExportResult, String> {
    let target = find_by_id(target_version_id)
        .ok_or_else(|| format!("Nieznana wersja: {}", target_version_id))?;
    let src = Path::new(&opts.audio_path);
    if !src.exists() {
        return Err(format!("Nie znaleziono pliku audio: {}", opts.audio_path));
    }
    let disc_id: String = opts
        .disc_id
        .trim()
        .to_ascii_lowercase()
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '_')
        .collect();
    if disc_id.is_empty() {
        return Err("Wybierz poprawną płytę.".into());
    }

    let ext = src
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    let ogg_bytes = if ext == "ogg" {
        fs::read(src).map_err(|e| format!("Błąd odczytu pliku OGG: {}", e))?
    } else if has_ffmpeg() {
        let nanos = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0);
        let tmp_ogg = std::env::temp_dir().join(format!(
            "rcraft_disc_{}_{}.ogg",
            std::process::id(),
            nanos
        ));
        let status = quiet_command("ffmpeg")
            .args([
                "-y",
                "-i",
                &opts.audio_path,
                "-c:a",
                "libvorbis",
                "-q:a",
                "5",
                &tmp_ogg.to_string_lossy(),
            ])
            .status()
            .map_err(|e| format!("Błąd uruchomienia FFmpeg: {}", e))?;
        if !status.success() {
            let _ = fs::remove_file(&tmp_ogg);
            return Err("Konwersja audio w FFmpeg nie powiodła się.".into());
        }
        let bytes = fs::read(&tmp_ogg).map_err(|e| format!("Błąd odczytu wyniku OGG: {}", e))?;
        let _ = fs::remove_file(&tmp_ogg);
        bytes
    } else {
        return Err(
            "Bez zainstalowanego FFmpeg obsługiwane są bezpośrednio pliki .ogg (zainstaluj FFmpeg, aby konwertować MP3/WAV/FLAC)."
                .into(),
        );
    };

    let sound_event = if target.pack_format >= 4 {
        format!("music_disc.{}", disc_id)
    } else {
        format!("records.{}", disc_id)
    };
    let sounds_json = serde_json::json!({
        sound_event: {
            "replace": true,
            "subtitle": opts.subtitle,
            "sounds": [{
                "name": format!("records/{}", disc_id),
                "stream": true
            }]
        }
    });

    let disc_icon = draw_disc_icon(parse_hex(&opts.label_hex, Rgba([217, 155, 82, 255])));
    let tex_rel = if target.pack_format >= 4 {
        format!("assets/minecraft/textures/item/music_disc_{}.png", disc_id)
    } else {
        format!("assets/minecraft/textures/items/record_{}.png", disc_id)
    };
    let mut files: BTreeMap<String, Vec<u8>> = BTreeMap::new();
    files.insert(format!("assets/minecraft/sounds/records/{}.ogg", disc_id), ogg_bytes);
    files.insert(
        "assets/minecraft/sounds.json".into(),
        serde_json::to_vec_pretty(&sounds_json).map_err(|e| e.to_string())?,
    );
    files.insert(tex_rel, rgba_to_png_bytes(&disc_icon)?);
    files.insert("pack.png".into(), rgba_to_png_bytes(&resize(&disc_icon, 64, 64, FilterType::Nearest))?);
    files.insert(
        "pack.mcmeta".into(),
        rewrite_pack_mcmeta(
            None,
            target.pack_format,
            target.uses_min_max_format,
            target.minor_format,
            &format!("{} (Płyta RCraft: {})", pack_name, disc_id),
        )
        .map_err(|e| e.to_string())?,
    );

    let count = write_pack(&files, output_path, export_format).map_err(|e| e.to_string())?;
    Ok(CreatorExportResult {
        output_path: output_path.display().to_string(),
        total_files_written: count,
        summary: format!("Zapisano płytę music_disc_{} do {}", disc_id, output_path.display()),
    })
}

// =========================================================================
// 5. KREATOR CZCIONEK (Bitmap Font Provider + Accent Style)
// =========================================================================

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FontOptions {
    pub style: String, // "clean_rounded" | "bold_pvp" | "slim_mono"
    pub scale_height: u32, // 7..=11
    pub shift_y: i32,
}

pub fn preview_font(opts: &FontOptions) -> Result<String, String> {
    let sample = crate::font_bitmap::render_font_sample(
        &opts.style,
        "RCraft · ąćęłńóśźż 0123456789",
        3,
    );
    Ok(png_to_data_url(&rgba_to_png_bytes(&sample)?))
}

pub fn export_font_pack(
    opts: &FontOptions,
    target_version_id: &str,
    pack_name: &str,
    output_path: &Path,
    export_format: ExportFormat,
) -> Result<CreatorExportResult, String> {
    let target = find_by_id(target_version_id)
        .ok_or_else(|| format!("Nieznana wersja: {}", target_version_id))?;

    let height = opts.scale_height.clamp(7, 11);
    let ascent = (7 + opts.shift_y.clamp(-2, 2)).clamp(1, height as i32);

    // Build chars map directly from FONT_ROWS so glyphs match our real 5x7 bitmap atlas.
    // Replace space (0,0) and unused padding cells in rows 6-7 with \u{0000} so include/space keeps normal spacing.
    let chars_rows: Vec<String> = crate::font_bitmap::FONT_ROWS
        .iter()
        .enumerate()
        .map(|(row_idx, row)| {
            row.chars()
                .enumerate()
                .map(|(col_idx, ch)| {
                    if ch == ' ' && ((row_idx == 0 && col_idx == 0) || row_idx >= 6) {
                        '\u{0000}'
                    } else {
                        ch
                    }
                })
                .collect()
        })
        .collect();

    // `reference` + minecraft:include/* istnieją od 1.20 (pack format 15).
    // Dla 1.13–1.19.4 dodajemy jawny provider `type: "space"`, żeby spacje nie zniknęły.
    let font_json = if target.pack_format >= 15 {
        serde_json::json!({
            "providers": [
                {
                    "type": "reference",
                    "id": "minecraft:include/space"
                },
                {
                    "type": "bitmap",
                    "file": "minecraft:font/rcraft_bitmap.png",
                    "ascent": ascent,
                    "height": height,
                    "chars": chars_rows
                },
                {
                    "type": "reference",
                    "id": "minecraft:include/default"
                }
            ]
        })
    } else {
        serde_json::json!({
            "providers": [
                {
                    "type": "space",
                    "advances": {
                        " ": 4,
                        "\u{200c}": 0
                    }
                },
                {
                    "type": "bitmap",
                    "file": "minecraft:font/rcraft_bitmap.png",
                    "ascent": ascent,
                    "height": height,
                    "chars": chars_rows
                }
            ]
        })
    };

    let atlas = crate::font_bitmap::build_font_atlas(&opts.style);
    let icon = crate::font_bitmap::render_font_sample(&opts.style, "RC", 3);
    let mut files: BTreeMap<String, Vec<u8>> = BTreeMap::new();
    files.insert(
        "assets/minecraft/font/default.json".into(),
        serde_json::to_vec_pretty(&font_json).map_err(|e| e.to_string())?,
    );
    files.insert(
        "assets/minecraft/textures/font/rcraft_bitmap.png".into(),
        rgba_to_png_bytes(&atlas)?,
    );
    files.insert(
        "pack.png".into(),
        rgba_to_png_bytes(&resize(&icon, 64, 64, FilterType::Nearest))?,
    );
    files.insert(
        "pack.mcmeta".into(),
        rewrite_pack_mcmeta(
            None,
            target.pack_format,
            target.uses_min_max_format,
            target.minor_format,
            &format!("{} (Czcionka RCraft)", pack_name),
        )
        .map_err(|e| e.to_string())?,
    );

    let count = write_pack(&files, output_path, export_format).map_err(|e| e.to_string())?;
    let note = if target.pack_format < 4 {
        " Uwaga: dostawcy bitmap w font/default.json działają od wersji 1.13+."
    } else if target.pack_format < 15 {
        " Uwaga: przed 1.20 nie ma minecraft:include/default, więc ta paczka podmienia alfabet bitmapą 5×7, a znaki spoza atlasu znikną. Pełny zapasowy font jest od 1.20."
    } else {
        ""
    };
    Ok(CreatorExportResult {
        output_path: output_path.display().to_string(),
        total_files_written: count,
        summary: format!(
            "Zapisano czcionkę bitmapową ({}, wys. {} px, ascent {}) do {}.{}",
            opts.style,
            height,
            ascent,
            output_path.display(),
            note
        ),
    })
}

// =========================================================================
// 6. KREATOR OBRYSU BLOKÓW (Core Shader 1.17+)
// =========================================================================

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OutlineOptions {
    pub color_hex: String,
    pub rainbow: bool,
    pub line_width: f32, // 1.0..=6.0
    pub opacity_pct: u32,
}

pub fn export_outline_pack(
    opts: &OutlineOptions,
    target_version_id: &str,
    pack_name: &str,
    output_path: &Path,
    export_format: ExportFormat,
) -> Result<CreatorExportResult, String> {
    let target = find_by_id(target_version_id)
        .ok_or_else(|| format!("Nieznana wersja: {}", target_version_id))?;
    let c = parse_hex(&opts.color_hex, Rgba([217, 155, 82, 255]));
    let rf = c[0] as f32 / 255.0;
    let gf = c[1] as f32 / 255.0;
    let bf = c[2] as f32 / 255.0;
    let af = (opts.opacity_pct.clamp(20, 100) as f32) / 100.0;
    let lw = opts.line_width.clamp(1.0, 6.0);

    let fsh = if opts.rainbow {
        format!(
            r#"#version 150

uniform vec4 ColorModulator;
uniform float GameTime;

in float vertexDistance;
in vec4 vertexColor;

out vec4 fragColor;

vec3 hsv2rgb(vec3 c) {{
    vec4 K = vec4(1.0, 2.0 / 3.0, 1.0 / 3.0, 3.0);
    vec3 p = abs(fract(c.xxx + K.xyz) * 6.0 - K.www);
    return c.z * mix(K.xxx, clamp(p - K.xxx, 0.0, 1.0), c.y);
}}

void main() {{
    vec3 rgb = hsv2rgb(vec3(fract(GameTime * 1200.0), 0.85, 1.0));
    fragColor = vec4(rgb, {af:.3}) * ColorModulator;
}}
"#
        )
    } else {
        format!(
            r#"#version 150

uniform vec4 ColorModulator;

in float vertexDistance;
in vec4 vertexColor;

out vec4 fragColor;

void main() {{
    fragColor = vec4({rf:.3}, {gf:.3}, {bf:.3}, {af:.3}) * ColorModulator;
}}
"#
        )
    };

    let vsh = format!(
        r#"#version 150

in vec3 Position;
in vec4 Color;
in vec3 Normal;

uniform mat4 ModelViewMat;
uniform mat4 ProjMat;
uniform float LineWidth;
uniform vec2 ScreenSize;

out float vertexDistance;
out vec4 vertexColor;

const float VIEW_SHRINK = 1.0 - (1.0 / 256.0);
const mat4 VIEW_SCALE = mat4(
    VIEW_SHRINK, 0.0, 0.0, 0.0,
    0.0, VIEW_SHRINK, 0.0, 0.0,
    0.0, 0.0, VIEW_SHRINK, 0.0,
    0.0, 0.0, 0.0, 1.0
);

void main() {{
    vec4 linePosStart = ProjMat * VIEW_SCALE * ModelViewMat * vec4(Position, 1.0);
    vec4 linePosEnd = ProjMat * VIEW_SCALE * ModelViewMat * vec4(Position + Normal, 1.0);
    vec3 ndc1 = linePosStart.xyz / linePosStart.w;
    vec3 ndc2 = linePosEnd.xyz / linePosEnd.w;
    vec2 lineScreenDirection = normalize((ndc2.xy - ndc1.xy) * ScreenSize);
    vec2 lineOffset = vec2(-lineScreenDirection.y, lineScreenDirection.x) * max(LineWidth, {lw:.2}) / ScreenSize;
    if (lineOffset.x < 0.0) lineOffset *= -1.0;
    if (gl_VertexID % 2 == 0) {{
        gl_Position = vec4((ndc1 + vec3(lineOffset, 0.0)) * linePosStart.w, linePosStart.w);
    }} else {{
        gl_Position = vec4((ndc1 - vec3(lineOffset, 0.0)) * linePosStart.w, linePosStart.w);
    }}
    vertexDistance = length((ModelViewMat * vec4(Position, 1.0)).xyz);
    vertexColor = Color;
}}
"#
    );

    let mut files: BTreeMap<String, Vec<u8>> = BTreeMap::new();
    files.insert("assets/minecraft/shaders/core/rendertype_lines.fsh".into(), fsh.into_bytes());
    files.insert("assets/minecraft/shaders/core/rendertype_lines.vsh".into(), vsh.into_bytes());
    // Without GameTime declared in rendertype_lines.json, Minecraft binds it to 0.0 and RGB freezes red.
    if target.pack_format < 55 {
        let mut uniforms = vec![
            serde_json::json!({ "name": "ModelViewMat", "type": "matrix4x4", "count": 16, "values": [1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0] }),
            serde_json::json!({ "name": "ProjMat", "type": "matrix4x4", "count": 16, "values": [1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0] }),
            serde_json::json!({ "name": "ColorModulator", "type": "float", "count": 4, "values": [1.0, 1.0, 1.0, 1.0] }),
            serde_json::json!({ "name": "LineWidth", "type": "float", "count": 1, "values": [1.0] }),
            serde_json::json!({ "name": "ScreenSize", "type": "float", "count": 2, "values": [1.0, 1.0] }),
        ];
        if opts.rainbow {
            uniforms.push(serde_json::json!({ "name": "GameTime", "type": "float", "count": 1, "values": [0.0] }));
        }
        let shader_json = serde_json::json!({
            "blend": {
                "func": "add",
                "srcrgb": "srcalpha",
                "dstrgb": "1-srcalpha"
            },
            "vertex": "rendertype_lines",
            "fragment": "rendertype_lines",
            "attributes": [
                "Position",
                "Color",
                "Normal"
            ],
            "samplers": [],
            "uniforms": uniforms
        });
        files.insert(
            "assets/minecraft/shaders/core/rendertype_lines.json".into(),
            serde_json::to_vec_pretty(&shader_json).map_err(|e| e.to_string())?,
        );
    }

    let mut icon = RgbaImage::new(64, 64);
    for x in 10..54u32 {
        for t in 0..4u32 {
            icon.put_pixel(x, 10 + t, c);
            icon.put_pixel(x, 50 + t, c);
            icon.put_pixel(10 + t, x, c);
            icon.put_pixel(50 + t, x, c);
        }
    }
    files.insert("pack.png".into(), rgba_to_png_bytes(&icon)?);
    files.insert(
        "pack.mcmeta".into(),
        rewrite_pack_mcmeta(
            None,
            target.pack_format,
            target.uses_min_max_format,
            target.minor_format,
            &format!("{} (Obrys RCraft)", pack_name),
        )
        .map_err(|e| e.to_string())?,
    );

    let count = write_pack(&files, output_path, export_format).map_err(|e| e.to_string())?;
    let summary = if target.pack_format >= 55 {
        format!(
            "Zapisano shader obrysu ({}) do {}. Uwaga: Minecraft 1.21.5+ zmienił format shaderów (UBO) — zalecana wersja do 1.21.4.",
            if opts.rainbow { "RGB" } else { &opts.color_hex },
            output_path.display()
        )
    } else if target.pack_format < 7 {
        format!(
            "Zapisano shader obrysu ({}) do {}. Uwaga: core shaders działają dopiero od wersji 1.17+.",
            if opts.rainbow { "RGB" } else { &opts.color_hex },
            output_path.display()
        )
    } else {
        format!(
            "Zapisano shader obrysu ({}) do {}",
            if opts.rainbow { "RGB" } else { &opts.color_hex },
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
// 7 & 8. EKSPORT PNG Z EDYTORA TEKSTUR ORAZ EDYTORA SKINÓW
// =========================================================================

pub fn export_custom_texture_pack(
    png_base64: &str,
    category: &str, // "item" | "block"
    asset_name: &str,
    target_version_id: &str,
    pack_name: &str,
    output_path: &Path,
    export_format: ExportFormat,
) -> Result<CreatorExportResult, String> {
    let target = find_by_id(target_version_id)
        .ok_or_else(|| format!("Nieznana wersja: {}", target_version_id))?;
    let safe_name: String = asset_name
        .trim()
        .to_ascii_lowercase()
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '_')
        .collect();
    if safe_name.is_empty() {
        return Err("Podaj nazwę tekstury (np. diamond_sword).".into());
    }
    let raw_b64 = png_base64.split(',').nth(1).unwrap_or(png_base64);
    let png_bytes = BASE64
        .decode(raw_b64)
        .map_err(|e| format!("Nieprawidłowe dane PNG: {}", e))?;
    let img = image::load_from_memory(&png_bytes)
        .map_err(|e| format!("Błąd odczytu PNG: {}", e))?
        .to_rgba8();
    let icon = resize(&img, 64, 64, FilterType::Nearest);

    let folder = match (category, target.pack_format >= 4) {
        ("block", true) => "block",
        ("block", false) => "blocks",
        (_, true) => "item",
        (_, false) => "items",
    };

    let mut files: BTreeMap<String, Vec<u8>> = BTreeMap::new();
    files.insert(format!("assets/minecraft/textures/{}/{}.png", folder, safe_name), png_bytes);
    files.insert("pack.png".into(), rgba_to_png_bytes(&icon)?);
    files.insert(
        "pack.mcmeta".into(),
        rewrite_pack_mcmeta(
            None,
            target.pack_format,
            target.uses_min_max_format,
            target.minor_format,
            &format!("{} (Tekstura RCraft: {})", pack_name, safe_name),
        )
        .map_err(|e| e.to_string())?,
    );

    let count = write_pack(&files, output_path, export_format).map_err(|e| e.to_string())?;
    Ok(CreatorExportResult {
        output_path: output_path.display().to_string(),
        total_files_written: count,
        summary: format!("Zapisano teksturę {}/{}.png do {}", folder, safe_name, output_path.display()),
    })
}

pub fn export_skin_png(png_base64: &str, output_path: &Path) -> Result<CreatorExportResult, String> {
    let raw_b64 = png_base64.split(',').nth(1).unwrap_or(png_base64);
    let png_bytes = BASE64
        .decode(raw_b64)
        .map_err(|e| format!("Nieprawidłowe dane PNG: {}", e))?;
    let img = image::load_from_memory(&png_bytes)
        .map_err(|e| format!("Nieprawidłowy plik PNG skina: {}", e))?;
    let (w, h) = (img.width(), img.height());
    if w != 64 || (h != 64 && h != 32) {
        return Err(format!("Skin musi mieć wymiary 64×64 lub 64×32 (otrzymano {}×{}).", w, h));
    }
    if let Some(parent) = output_path.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    fs::write(output_path, &png_bytes).map_err(|e| format!("Błąd zapisu skina: {}", e))?;
    Ok(CreatorExportResult {
        output_path: output_path.display().to_string(),
        total_files_written: 1,
        summary: format!("Zapisano skin {}×{} PNG do {}", w, h, output_path.display()),
    })
}
