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

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OverlayOptions {
    pub pack_name: String,
    pub target_version_id: String,
    pub mini_totem: bool,
    pub low_shield: bool,
    pub low_fire: bool,
    pub big_pearls: bool,
    pub fire_height_pct: u32,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TotemOptions {
    pub skin_path: String,
    pub mode: String, // "full" | "bust" | "head"
    pub mini_model: bool,
    pub outline: bool,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ParticleOptions {
    pub shape: String, // "star" | "cross" | "diamond" | "heart" | "spark"
    pub crit_hex: String,
    pub enchant_hex: String,
    pub outline: bool,
    pub size: u32, // 1..=3
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CreatorExportResult {
    pub output_path: String,
    pub total_files_written: usize,
    pub summary: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ParticlePreviewResult {
    pub crit_data_url: String,
    pub enchant_data_url: String,
}

fn rgba_to_png_bytes(img: &RgbaImage) -> Result<Vec<u8>, String> {
    let mut buf = Cursor::new(Vec::new());
    img.write_to(&mut buf, ImageFormat::Png)
        .map_err(|e| format!("Błąd zapisu PNG: {}", e))?;
    Ok(buf.into_inner())
}

fn png_to_data_url(bytes: &[u8]) -> String {
    format!("data:image/png;base64,{}", BASE64.encode(bytes))
}

fn parse_hex_color(hex: &str, fallback: Rgba<u8>) -> Rgba<u8> {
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

fn darken(c: Rgba<u8>, factor: f32) -> Rgba<u8> {
    Rgba([
        (c[0] as f32 * factor).clamp(0.0, 255.0) as u8,
        (c[1] as f32 * factor).clamp(0.0, 255.0) as u8,
        (c[2] as f32 * factor).clamp(0.0, 255.0) as u8,
        255,
    ])
}

fn lighten(c: Rgba<u8>, amount: u8) -> Rgba<u8> {
    Rgba([
        c[0].saturating_add(amount),
        c[1].saturating_add(amount),
        c[2].saturating_add(amount),
        255,
    ])
}

fn make_low_fire_strip(height_pct: u32, phase: u32) -> RgbaImage {
    let frame = 16u32;
    let frames = 8u32;
    let mut img = RgbaImage::new(frame, frame * frames);
    let visible_rows = ((height_pct.clamp(15, 70) as f32 / 100.0) * frame as f32)
        .round()
        .max(3.0) as f32;

    for f in 0..frames {
        let base_y = f * frame;
        let t = ((f + phase) as f32 / frames as f32) * std::f32::consts::TAU;
        for x in 0..frame {
            let xf = x as f32 / frame as f32 * std::f32::consts::TAU;
            // Smooth looping dual-sine flame flicker
            let wave = (xf * 2.0 + t).sin() * 0.9 + (xf * 3.0 - t * 2.0).cos() * 0.65;
            let col_h = (visible_rows + wave).round().clamp(2.0, frame as f32 - 1.0) as u32;
            for dy in 0..col_h {
                let y = base_y + (frame - 1 - dy);
                let ratio = dy as f32 / col_h as f32;
                let color = if ratio < 0.28 {
                    Rgba([255, 244, 168, 255])
                } else if ratio < 0.62 {
                    Rgba([255, 164, 48, 248])
                } else if ratio < 0.85 {
                    Rgba([228, 86, 26, 224])
                } else {
                    Rgba([196, 52, 18, 172])
                };
                img.put_pixel(x, y, color);
            }
        }
    }
    img
}

pub fn preview_low_fire(height_pct: u32) -> Result<String, String> {
    let strip = make_low_fire_strip(height_pct, 0);
    let frame = image::imageops::crop_imm(&strip, 0, 0, 16, 16).to_image();
    let scaled = resize(&frame, 96, 96, FilterType::Nearest);
    Ok(png_to_data_url(&rgba_to_png_bytes(&scaled)?))
}

fn mini_totem_model_json(legacy_names: bool) -> Vec<u8> {
    let tex = if legacy_names {
        "items/totem"
    } else {
        "item/totem_of_undying"
    };
    serde_json::to_vec_pretty(&serde_json::json!({
        "parent": "minecraft:item/generated",
        "textures": {
            "layer0": tex
        },
        "display": {
            "thirdperson_righthand": {
                "rotation": [0, 0, 0],
                "translation": [0, 2.0, 0.5],
                "scale": [0.42, 0.42, 0.42]
            },
            "thirdperson_lefthand": {
                "rotation": [0, 0, 0],
                "translation": [0, 2.0, 0.5],
                "scale": [0.42, 0.42, 0.42]
            },
            "firstperson_righthand": {
                "rotation": [0, -90, 20],
                "translation": [1.4, 1.4, 1.1],
                "scale": [0.36, 0.36, 0.36]
            },
            "firstperson_lefthand": {
                "rotation": [0, 90, -20],
                "translation": [1.4, 1.4, 1.1],
                "scale": [0.36, 0.36, 0.36]
            }
        }
    }))
    .unwrap_or_default()
}

pub fn export_pvp_overlay(
    opts: &OverlayOptions,
    output_path: &Path,
    export_format: ExportFormat,
) -> Result<CreatorExportResult, String> {
    let target = find_by_id(&opts.target_version_id)
        .ok_or_else(|| format!("Nieznana wersja: {}", opts.target_version_id))?;
    let legacy = target.pack_format < 4;

    let mut files: BTreeMap<String, Vec<u8>> = BTreeMap::new();
    let mut parts = Vec::new();

    if opts.mini_totem {
        let model_path = if legacy {
            "assets/minecraft/models/item/totem.json"
        } else {
            "assets/minecraft/models/item/totem_of_undying.json"
        };
        files.insert(model_path.into(), mini_totem_model_json(legacy));
        parts.push("Mini Totem");
    }

    if opts.low_shield {
        let mut normal_obj = serde_json::json!({
            "parent": "builtin/entity",
            "gui_light": "front",
            "display": {
                "firstperson_righthand": {
                    "rotation": [0, 180, 5],
                    "translation": [-10, -3.5, -10],
                    "scale": [1.0, 1.0, 1.0]
                },
                "firstperson_lefthand": {
                    "rotation": [0, 180, 5],
                    "translation": [10, -3.5, -10],
                    "scale": [1.0, 1.0, 1.0]
                },
                "thirdperson_righthand": {
                    "rotation": [0, 90, 0],
                    "translation": [10, 6, -4],
                    "scale": [1, 1, 1]
                },
                "thirdperson_lefthand": {
                    "rotation": [0, 90, 0],
                    "translation": [10, 6, 12],
                    "scale": [1, 1, 1]
                }
            }
        });
        // Minecraft 1.21.4+ (format 46+) removed legacy model overrides in favor of items/shield.json
        if target.pack_format < 46 {
            normal_obj.as_object_mut().unwrap().insert(
                "overrides".into(),
                serde_json::json!([
                    {
                        "predicate": { "blocking": 1 },
                        "model": "item/shield_blocking"
                    }
                ]),
            );
        }
        let shield_normal = serde_json::to_vec_pretty(&normal_obj).unwrap_or_default();
        let shield_blocking = serde_json::to_vec_pretty(&serde_json::json!({
            "parent": "builtin/entity",
            "gui_light": "front",
            "display": {
                "firstperson_righthand": {
                    "rotation": [0, 180, -5],
                    "translation": [-14, 0, -11],
                    "scale": [1.05, 1.05, 1.05]
                },
                "firstperson_lefthand": {
                    "rotation": [0, 180, -5],
                    "translation": [6, 0, -11],
                    "scale": [1.05, 1.05, 1.05]
                }
            }
        }))
        .unwrap_or_default();
        files.insert("assets/minecraft/models/item/shield.json".into(), shield_normal);
        files.insert(
            "assets/minecraft/models/item/shield_blocking.json".into(),
            shield_blocking,
        );
        // Minecraft 1.21.4+ (format 46+) requires items/shield.json to switch between normal and blocking models.
        if target.pack_format >= 46 {
            let shield_item_def = serde_json::to_vec_pretty(&serde_json::json!({
                "model": {
                    "type": "minecraft:condition",
                    "property": "minecraft:using_item",
                    "on_false": {
                        "type": "minecraft:special",
                        "base": "minecraft:item/shield",
                        "model": {
                            "type": "minecraft:shield"
                        }
                    },
                    "on_true": {
                        "type": "minecraft:special",
                        "base": "minecraft:item/shield_blocking",
                        "model": {
                            "type": "minecraft:shield"
                        }
                    }
                }
            }))
            .unwrap_or_default();
            files.insert("assets/minecraft/items/shield.json".into(), shield_item_def);
        }
        parts.push("Niska Tarcza");
    }

    if opts.low_fire {
        let f0 = rgba_to_png_bytes(&make_low_fire_strip(opts.fire_height_pct, 0))?;
        let f1 = rgba_to_png_bytes(&make_low_fire_strip(opts.fire_height_pct, 2))?;
        let mcmeta = br#"{"animation":{"frametime":2}}"#.to_vec();
        if legacy {
            files.insert("assets/minecraft/textures/blocks/fire_layer_0.png".into(), f0);
            files.insert(
                "assets/minecraft/textures/blocks/fire_layer_0.png.mcmeta".into(),
                mcmeta.clone(),
            );
            files.insert("assets/minecraft/textures/blocks/fire_layer_1.png".into(), f1);
            files.insert(
                "assets/minecraft/textures/blocks/fire_layer_1.png.mcmeta".into(),
                mcmeta,
            );
        } else {
            files.insert("assets/minecraft/textures/block/fire_0.png".into(), f0);
            files.insert(
                "assets/minecraft/textures/block/fire_0.png.mcmeta".into(),
                mcmeta.clone(),
            );
            files.insert("assets/minecraft/textures/block/fire_1.png".into(), f1);
            files.insert(
                "assets/minecraft/textures/block/fire_1.png.mcmeta".into(),
                mcmeta,
            );
        }
        parts.push("Niski Ogień");
    }

    if opts.big_pearls {
        let tex = if legacy {
            "items/ender_pearl"
        } else {
            "item/ender_pearl"
        };
        let pearl = serde_json::to_vec_pretty(&serde_json::json!({
            "parent": "minecraft:item/generated",
            "textures": { "layer0": tex },
            "display": {
                "firstperson_righthand": {
                    "rotation": [0, -90, 25],
                    "translation": [1.13, 3.2, 1.13],
                    "scale": [0.95, 0.95, 0.95]
                },
                "firstperson_lefthand": {
                    "rotation": [0, 90, -25],
                    "translation": [1.13, 3.2, 1.13],
                    "scale": [0.95, 0.95, 0.95]
                },
                "gui": {
                    "scale": [1.22, 1.22, 1.22]
                }
            }
        }))
        .unwrap_or_default();
        files.insert("assets/minecraft/models/item/ender_pearl.json".into(), pearl);
        parts.push("Duże Perły");
    }

    if parts.is_empty() {
        return Err("Zaznacz przynajmniej jedną nakładkę do wygenerowania.".into());
    }

    let desc = format!("{} (RCraft: {})", opts.pack_name, parts.join(", "));
    let mcmeta = rewrite_pack_mcmeta(
        None,
        target.pack_format,
        target.uses_min_max_format,
        target.minor_format,
        &desc,
    )
    .map_err(|e| e.to_string())?;
    files.insert("pack.mcmeta".into(), mcmeta);

    let count = write_pack(&files, output_path, export_format).map_err(|e| e.to_string())?;
    Ok(CreatorExportResult {
        output_path: output_path.display().to_string(),
        total_files_written: count,
        summary: format!("Utworzono nakładkę: {}", parts.join(", ")),
    })
}

fn crop_part(skin: &RgbaImage, x: u32, y: u32, w: u32, h: u32) -> RgbaImage {
    let mut part = RgbaImage::new(w, h);
    let (sw, sh) = skin.dimensions();
    for dy in 0..h {
        for dx in 0..w {
            if x + dx < sw && y + dy < sh {
                part.put_pixel(dx, dy, *skin.get_pixel(x + dx, y + dy));
            }
        }
    }
    part
}

fn render_totem_image(opts: &TotemOptions) -> Result<RgbaImage, String> {
    let skin_raw = image::open(&opts.skin_path)
        .map_err(|e| format!("Nie udało się otworzyć skina: {}", e))?
        .to_rgba8();
    let (sw, sh) = skin_raw.dimensions();
    if sw < 64 || sh < 32 {
        return Err("Skin musi mieć rozmiar co najmniej 64×32 lub 64×64 pikseli.".into());
    }
    let modern = sh >= 64;

    // Composite head (base + hat overlay)
    let mut head = crop_part(&skin_raw, 8, 8, 8, 8);
    let hat = crop_part(&skin_raw, 40, 8, 8, 8);
    overlay(&mut head, &hat, 0, 0);

    let mut body = crop_part(&skin_raw, 20, 20, 8, 12);
    if modern {
        let jacket = crop_part(&skin_raw, 20, 36, 8, 12);
        overlay(&mut body, &jacket, 0, 0);
    }

    // Auto-detect slim (3px arm) skins: column 47 on right arm front is transparent
    let is_slim = modern
        && (20u32..32u32).all(|y| skin_raw.get_pixel(47, y)[3] == 0)
        && (20u32..32u32).all(|y| skin_raw.get_pixel(55, y)[3] == 0);
    let arm_w = if is_slim { 3 } else { 4 };

    let mut r_arm = crop_part(&skin_raw, 44, 20, arm_w, 12);
    if modern {
        let sleeve = crop_part(&skin_raw, 44, 36, arm_w, 12);
        overlay(&mut r_arm, &sleeve, 0, 0);
    }

    let l_arm = if modern {
        let mut a = crop_part(&skin_raw, 36, 52, arm_w, 12);
        let sleeve = crop_part(&skin_raw, 52, 52, arm_w, 12);
        overlay(&mut a, &sleeve, 0, 0);
        a
    } else {
        image::imageops::flip_horizontal(&r_arm)
    };

    let mut r_leg = crop_part(&skin_raw, 4, 20, 4, 12);
    if modern {
        let pants = crop_part(&skin_raw, 4, 36, 4, 12);
        overlay(&mut r_leg, &pants, 0, 0);
    }

    let l_leg = if modern {
        let mut l = crop_part(&skin_raw, 20, 52, 4, 12);
        let pants = crop_part(&skin_raw, 4, 52, 4, 12);
        overlay(&mut l, &pants, 0, 0);
        l
    } else {
        image::imageops::flip_horizontal(&r_leg)
    };

    let mut canvas = RgbaImage::new(32, 32);

    match opts.mode.as_str() {
        "head" => {
            let big_head = resize(&head, 24, 24, FilterType::Nearest);
            overlay(&mut canvas, &big_head, 4, 4);
        }
        "bust" => {
            let head_scaled = resize(&head, 16, 16, FilterType::Nearest);
            let body_scaled = resize(&body, 14, 12, FilterType::Nearest);
            let r_arm_s = resize(&r_arm, 5, 11, FilterType::Nearest);
            let l_arm_s = resize(&l_arm, 5, 11, FilterType::Nearest);
            overlay(&mut canvas, &head_scaled, 8, 2);
            overlay(&mut canvas, &body_scaled, 9, 18);
            overlay(&mut canvas, &r_arm_s, 4, 18);
            overlay(&mut canvas, &l_arm_s, 23, 18);
        }
        _ => {
            // "full": classic crisp 32x32 Minecraft player totem pose
            let head_scaled = resize(&head, 12, 12, FilterType::Nearest);
            let body_scaled = resize(&body, 10, 10, FilterType::Nearest);
            let r_arm_s = resize(&r_arm, 4, 9, FilterType::Nearest);
            let l_arm_s = resize(&l_arm, 4, 9, FilterType::Nearest);
            let r_leg_s = resize(&r_leg, 4, 7, FilterType::Nearest);
            let l_leg_s = resize(&l_leg, 4, 7, FilterType::Nearest);
            overlay(&mut canvas, &head_scaled, 10, 2);
            overlay(&mut canvas, &body_scaled, 11, 14);
            overlay(&mut canvas, &r_arm_s, 7, 14);
            overlay(&mut canvas, &l_arm_s, 21, 14);
            overlay(&mut canvas, &r_leg_s, 11, 24);
            overlay(&mut canvas, &l_leg_s, 17, 24);
        }
    }

    if opts.outline {
        let mut outlined = canvas.clone();
        let edge_color = Rgba([22, 16, 12, 235]);
        for y in 0..32 {
            for x in 0..32 {
                if canvas.get_pixel(x, y)[3] > 20 {
                    continue;
                }
                let has_neighbor = (x > 0 && canvas.get_pixel(x - 1, y)[3] > 20)
                    || (x < 31 && canvas.get_pixel(x + 1, y)[3] > 20)
                    || (y > 0 && canvas.get_pixel(x, y - 1)[3] > 20)
                    || (y < 31 && canvas.get_pixel(x, y + 1)[3] > 20);
                if has_neighbor {
                    outlined.put_pixel(x, y, edge_color);
                }
            }
        }
        return Ok(outlined);
    }

    Ok(canvas)
}

pub fn preview_totem_from_skin(opts: &TotemOptions) -> Result<String, String> {
    let img = render_totem_image(opts)?;
    let bytes = rgba_to_png_bytes(&img)?;
    Ok(png_to_data_url(&bytes))
}

pub fn export_totem_pack(
    opts: &TotemOptions,
    target_version_id: &str,
    pack_name: &str,
    output_path: &Path,
    export_format: ExportFormat,
) -> Result<CreatorExportResult, String> {
    let target = find_by_id(target_version_id)
        .ok_or_else(|| format!("Nieznana wersja: {}", target_version_id))?;
    let legacy = target.pack_format < 4;
    let img = render_totem_image(opts)?;
    let png = rgba_to_png_bytes(&img)?;

    let mut files: BTreeMap<String, Vec<u8>> = BTreeMap::new();
    let tex_path = if legacy {
        "assets/minecraft/textures/items/totem.png"
    } else {
        "assets/minecraft/textures/item/totem_of_undying.png"
    };
    files.insert(tex_path.into(), png.clone());
    files.insert("pack.png".into(), png);

    if opts.mini_model {
        let model_path = if legacy {
            "assets/minecraft/models/item/totem.json"
        } else {
            "assets/minecraft/models/item/totem_of_undying.json"
        };
        files.insert(model_path.into(), mini_totem_model_json(legacy));
    }

    let mcmeta = rewrite_pack_mcmeta(
        None,
        target.pack_format,
        target.uses_min_max_format,
        target.minor_format,
        &format!("{} (Totem RCraft)", pack_name),
    )
    .map_err(|e| e.to_string())?;
    files.insert("pack.mcmeta".into(), mcmeta);

    let count = write_pack(&files, output_path, export_format).map_err(|e| e.to_string())?;
    Ok(CreatorExportResult {
        output_path: output_path.display().to_string(),
        total_files_written: count,
        summary: format!("Zapisano własny totem ({}) do {}", opts.mode, output_path.display()),
    })
}

fn draw_particle_sprite(shape: &str, color: Rgba<u8>, outline: bool, size: u32) -> RgbaImage {
    let mut img = RgbaImage::new(16, 16);
    let hi = lighten(color, 55);
    let lo = darken(color, 0.72);
    let radius = size.clamp(1, 3) as i32;

    match shape {
        "cross" => {
            let arm = 3 + radius;
            for d in -arm..=arm {
                let x = (8 + d) as u32;
                let y = (8 + d) as u32;
                let c = if d.abs() <= 1 { hi } else { color };
                if x < 16 {
                    img.put_pixel(x, 7, c);
                    img.put_pixel(x, 8, lo);
                }
                if y < 16 {
                    img.put_pixel(7, y, c);
                    img.put_pixel(8, y, lo);
                }
            }
        }
        "diamond" => {
            let r = 2 + radius;
            for y in 0..16i32 {
                for x in 0..16i32 {
                    let dist = (x - 7).abs() + (y - 7).abs();
                    if dist <= r {
                        let c = if dist <= 1 { hi } else if dist == r { lo } else { color };
                        img.put_pixel(x as u32, y as u32, c);
                    }
                }
            }
        }
        "heart" => {
            let rows = [
                "..##.##..",
                ".#######.",
                "#########",
                "#########",
                ".#######.",
                "..#####..",
                "...###...",
                "....#....",
            ];
            let mut base = RgbaImage::new(9, 8);
            for (ry, row) in rows.iter().enumerate() {
                for (rx, ch) in row.chars().enumerate() {
                    if ch == '#' {
                        let c = if ry <= 1 && (rx == 2 || rx == 3) {
                            hi
                        } else if ry >= 5 {
                            lo
                        } else {
                            color
                        };
                        base.put_pixel(rx as u32, ry as u32, c);
                    }
                }
            }
            let (tw, th) = match size {
                1 => (7u32, 6u32),
                3 => (13u32, 11u32),
                _ => (9u32, 8u32),
            };
            let scaled = resize(&base, tw, th, FilterType::Nearest);
            overlay(&mut img, &scaled, ((16 - tw) / 2) as i64, ((16 - th) / 2) as i64);
        }
        "spark" => {
            let arm = 3 + radius;
            for d in 0..=arm {
                for (sx, sy) in [
                    (7 - d, 7 - d),
                    (8 + d, 7 - d),
                    (7 - d, 8 + d),
                    (8 + d, 8 + d),
                ] {
                    if sx >= 0 && sx < 16 && sy >= 0 && sy < 16 {
                        img.put_pixel(sx as u32, sy as u32, if d <= 1 { hi } else { color });
                    }
                }
            }
            img.put_pixel(7, 7, hi);
            img.put_pixel(8, 7, hi);
            img.put_pixel(7, 8, hi);
            img.put_pixel(8, 8, hi);
        }
        _ => {
            // "star": crisp Minecraft PvP 4-point crit star
            let arm = 3 + radius;
            for d in -arm..=arm {
                let c = if d.abs() <= 1 { hi } else { color };
                let x = 7 + d;
                let y = 7 + d;
                if x >= 0 && x < 16 {
                    img.put_pixel(x as u32, 7, c);
                }
                if y >= 0 && y < 16 {
                    img.put_pixel(7, y as u32, c);
                }
            }
            for (dx, dy) in [(-1i32, -1i32), (1, -1), (-1, 1), (1, 1), (-2, -2), (2, -2), (-2, 2), (2, 2)] {
                let px = 7 + dx;
                let py = 7 + dy;
                if px >= 0 && px < 16 && py >= 0 && py < 16 && dx.abs() <= radius {
                    img.put_pixel(px as u32, py as u32, if dx.abs() == 1 { color } else { lo });
                }
            }
        }
    }

    if outline {
        let mut out = img.clone();
        let edge = darken(color, 0.28);
        for y in 0..16 {
            for x in 0..16 {
                if img.get_pixel(x, y)[3] > 20 {
                    continue;
                }
                let near = (x > 0 && img.get_pixel(x - 1, y)[3] > 20)
                    || (x < 15 && img.get_pixel(x + 1, y)[3] > 20)
                    || (y > 0 && img.get_pixel(x, y - 1)[3] > 20)
                    || (y < 15 && img.get_pixel(x, y + 1)[3] > 20);
                if near {
                    out.put_pixel(x, y, edge);
                }
            }
        }
        return out;
    }

    img
}

pub fn preview_crit_particles(opts: &ParticleOptions) -> Result<ParticlePreviewResult, String> {
    let crit_c = parse_hex_color(&opts.crit_hex, Rgba([255, 198, 88, 255]));
    let ench_c = parse_hex_color(&opts.enchant_hex, Rgba([112, 214, 255, 255]));
    let crit_img = draw_particle_sprite(&opts.shape, crit_c, opts.outline, opts.size);
    let ench_img = draw_particle_sprite(&opts.shape, ench_c, opts.outline, opts.size);
    Ok(ParticlePreviewResult {
        crit_data_url: png_to_data_url(&rgba_to_png_bytes(&crit_img)?),
        enchant_data_url: png_to_data_url(&rgba_to_png_bytes(&ench_img)?),
    })
}

pub fn export_crit_particles_pack(
    opts: &ParticleOptions,
    target_version_id: &str,
    pack_name: &str,
    output_path: &Path,
    export_format: ExportFormat,
) -> Result<CreatorExportResult, String> {
    let target = find_by_id(target_version_id)
        .ok_or_else(|| format!("Nieznana wersja: {}", target_version_id))?;
    let crit_c = parse_hex_color(&opts.crit_hex, Rgba([255, 198, 88, 255]));
    let ench_c = parse_hex_color(&opts.enchant_hex, Rgba([112, 214, 255, 255]));
    let crit_img = draw_particle_sprite(&opts.shape, crit_c, opts.outline, opts.size);
    let ench_img = draw_particle_sprite(&opts.shape, ench_c, opts.outline, opts.size);

    let mut files: BTreeMap<String, Vec<u8>> = BTreeMap::new();
    let crit_png = rgba_to_png_bytes(&crit_img)?;
    let ench_png = rgba_to_png_bytes(&ench_img)?;

    if target.pack_format < 4 {
        return Err(
            "Krytyki zapisują się jako osobne tekstury od wersji 1.13. Na 1.8–1.12 wszystkie cząsteczki siedzą w jednym particles.png — RCraft nie podmienia go pustym atlasem, bo zniknęłyby płomienie, dym i reszta efektów."
                .into(),
        );
    }
    files.insert(
        "assets/minecraft/textures/particle/critical_hit.png".into(),
        crit_png.clone(),
    );
    files.insert(
        "assets/minecraft/textures/particle/enchanted_hit.png".into(),
        ench_png,
    );
    files.insert("pack.png".into(), crit_png);

    let mcmeta = rewrite_pack_mcmeta(
        None,
        target.pack_format,
        target.uses_min_max_format,
        target.minor_format,
        &format!("{} (Krytyki RCraft)", pack_name),
    )
    .map_err(|e| e.to_string())?;
    files.insert("pack.mcmeta".into(), mcmeta);

    let count = write_pack(&files, output_path, export_format).map_err(|e| e.to_string())?;
    let summary = format!(
        "Zapisano cząsteczki uderzeń ({}) do {}",
        opts.shape,
        output_path.display()
    );
    Ok(CreatorExportResult {
        output_path: output_path.display().to_string(),
        total_files_written: count,
        summary,
    })
}
