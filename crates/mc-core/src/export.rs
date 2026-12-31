use std::collections::BTreeMap;
use std::fs::{self, File};
use std::io::Write;
use std::path::{Component, Path, PathBuf};

use serde::{Deserialize, Serialize};
use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipWriter};

use crate::error::{PackForgeError, Result};
use crate::pack::{is_ignored_pack_file, normalize_rel_path};

/// Sanitize a pack-relative path so neither ZIP entries nor folder exports can traverse
/// outside the destination root (rejects `..`, absolute roots, and Windows drive prefixes).
pub fn sanitize_export_rel_path(rel: &str) -> Option<PathBuf> {
    let slash_norm = rel.replace('\\', "/");
    let bytes = slash_norm.as_bytes();
    let has_windows_drive_prefix = bytes.len() >= 2 && bytes[0].is_ascii_alphabetic() && bytes[1] == b':';
    if slash_norm.starts_with('/') || has_windows_drive_prefix {
        return None;
    }
    let norm = normalize_rel_path(&slash_norm);
    if norm.is_empty() || is_ignored_pack_file(&norm) {
        return None;
    }
    let mut clean = PathBuf::new();
    for comp in Path::new(&norm).components() {
        match comp {
            Component::Normal(part) => {
                let s = part.to_string_lossy();
                if s.is_empty() || s == "." || s == ".." {
                    return None;
                }
                clean.push(part);
            }
            Component::CurDir => continue,
            Component::ParentDir | Component::RootDir | Component::Prefix(_) => return None,
        }
    }
    if clean.as_os_str().is_empty() {
        None
    } else {
        Some(clean)
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum ExportFormat {
    Zip,
    Directory,
}

/// Write a map of relative paths -> raw bytes as either a ZIP archive or a plain folder.
/// Never modifies source packs.
pub fn write_pack(
    files: &BTreeMap<String, Vec<u8>>,
    output_path: &Path,
    format: ExportFormat,
) -> Result<usize> {
    match format {
        ExportFormat::Zip => write_zip(files, output_path),
        ExportFormat::Directory => write_dir(files, output_path),
    }
}

fn write_zip(files: &BTreeMap<String, Vec<u8>>, output_path: &Path) -> Result<usize> {
    if let Some(parent) = output_path.parent() {
        fs::create_dir_all(parent)?;
    }
    let file = File::create(output_path)?;
    let buf_writer = std::io::BufWriter::with_capacity(256 * 1024, file);
    let mut writer = ZipWriter::new(buf_writer);
    let stored_opts = SimpleFileOptions::default().compression_method(CompressionMethod::Stored);
    let fast_deflate_opts = SimpleFileOptions::default()
        .compression_method(CompressionMethod::Deflated)
        .compression_level(Some(1));

    let mut written = 0usize;
    for (rel, data) in files {
        let Some(clean_rel) = sanitize_export_rel_path(rel) else {
            continue;
        };
        let name = clean_rel.to_string_lossy().replace('\\', "/");
        let lower = name.to_ascii_lowercase();
        let already_compressed = lower.ends_with(".png")
            || lower.ends_with(".jpg")
            || lower.ends_with(".jpeg")
            || lower.ends_with(".ogg")
            || lower.ends_with(".zip");
        let opts = if already_compressed {
            stored_opts
        } else {
            fast_deflate_opts
        };
        writer.start_file(name, opts)?;
        writer.write_all(data)?;
        written += 1;
    }
    writer.finish()?;
    Ok(written)
}

fn write_dir(files: &BTreeMap<String, Vec<u8>>, output_path: &Path) -> Result<usize> {
    fs::create_dir_all(output_path)?;
    let canon_root = fs::canonicalize(output_path).map_err(PackForgeError::Io)?;
    let mut written = 0usize;
    for (rel, data) in files {
        let Some(clean_rel) = sanitize_export_rel_path(rel) else {
            continue;
        };
        let full = output_path.join(&clean_rel);
        let parent = full
            .parent()
            .ok_or_else(|| PackForgeError::InvalidInput("Nieprawidłowa ścieżka eksportu.".into()))?;
        fs::create_dir_all(parent)?;
        let canon_parent = fs::canonicalize(parent).map_err(PackForgeError::Io)?;
        if !canon_parent.starts_with(&canon_root) {
            return Err(PackForgeError::InvalidInput(format!(
                "Odrzucono ścieżkę spoza folderu docelowego: {}",
                rel
            )));
        }
        fs::write(full, data)?;
        written += 1;
    }
    Ok(written)
}

#[cfg(test)]
mod tests {
    use super::*;
    use zip::ZipArchive;

    #[test]
    fn filters_lisia_nora_and_os_junk_on_export() {
        let mut files = BTreeMap::new();
        files.insert(".lisia-nora".into(), b"watermark".to_vec());
        files.insert("assets/minecraft/.lisia-nora".into(), b"watermark".to_vec());
        files.insert("assets/minecraft/.lisia-nora/".into(), b"dir".to_vec());
        files.insert("nested/lisia-nora.txt".into(), b"watermark".to_vec());
        files.insert("assets/minecraft/textures/item/desktop.ini".into(), b"ini".to_vec());
        files.insert("assets/minecraft/textures/particle/Thumbs.db".into(), b"db".to_vec());
        files.insert(".DS_Store".into(), b"ds".to_vec());
        files.insert("__MACOSX/pack.mcmeta".into(), b"mac".to_vec());
        files.insert("pack.mcmeta".into(), b"{}".to_vec());
        files.insert(
            "assets/minecraft/textures/item/totem_of_undying.png".into(),
            b"png".to_vec(),
        );
        files.insert(
            "assets/minecraft/optifine/cit/sword.properties".into(),
            b"type=item".to_vec(),
        );

        let tmp = std::env::temp_dir().join("rcraft_junk_filter_test.zip");
        let count = write_pack(&files, &tmp, ExportFormat::Zip).unwrap();
        assert_eq!(count, 3);

        let f = File::open(&tmp).unwrap();
        let mut archive = ZipArchive::new(f).unwrap();
        assert_eq!(archive.len(), 3);
        let names: Vec<String> = (0..archive.len())
            .map(|i| archive.by_index(i).unwrap().name().to_string())
            .collect();
        assert!(names.contains(&"pack.mcmeta".to_string()));
        assert!(names.contains(&"assets/minecraft/textures/item/totem_of_undying.png".to_string()));
        assert!(names.contains(&"assets/minecraft/optifine/cit/sword.properties".to_string()));
        assert!(!names.iter().any(|n| n.contains("lisia-nora")));

        let _ = fs::remove_file(&tmp);
    }
}
