pub mod diagnostics;
pub mod error;
pub mod export;
pub mod pack;
pub mod version;

pub use diagnostics::{clean_repack, diagnose_pack, IssueSeverity, PackDiagnostics, PackIssue};
pub use error::{PackForgeError, Result};
pub use export::{sanitize_export_rel_path, write_pack, ExportFormat};
pub use pack::{
    detect_resourcepacks_dir, is_ignored_pack_file, load_pack_summary, normalize_rel_path,
    read_all_pack_entries, read_entry_bytes, read_image_preview, read_image_previews,
    read_pack_entries_bulk, scan_packs_in_dir, strip_utf8_bom, PackEntry, PackKind, PackSummary,
    ResourceCategory,
};
pub use version::{catalog as version_catalog, find_by_format, find_by_id, McVersion};
