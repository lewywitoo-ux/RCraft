import { invoke } from "@tauri-apps/api/core";
import { open, save } from "@tauri-apps/plugin-dialog";
import type {
  AnimationOptions,
  AnimationPreviewResult,
  ArmorOptions,
  ArmorPreviewResult,
  CategoryInfo,
  ConversionReport,
  CreatorExportResult,
  DiscOptions,
  ExportFormat,
  FontOptions,
  GlintOptions,
  GuiOptions,
  HudOptions,
  HudPreviewResult,
  LoadingOptions,
  McVersion,
  MixPreview,
  MixProfile,
  MixResult,
  OutlineOptions,
  OverlayOptions,
  PackDiagnostics,
  PackSummary,
  PaintingOptions,
  PanoramaOptions,
  ParticleOptions,
  ParticlePreviewResult,
  SkyOptions,
  TotemOptions,
} from "./types";

export const isTauri = () =>
  typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

const FALLBACK_VERSIONS: McVersion[] = [
  { id: "1.8", label: "1.6.1 – 1.8.9", packFormat: 1, minorFormat: null, group: "Legacy", usesMinMaxFormat: false, notes: "Klasyczny układ PvP: textures/blocks, textures/items, atlas GUI" },
  { id: "1.11", label: "1.11 – 1.12.2", packFormat: 3, minorFormat: null, group: "Legacy", usesMinMaxFormat: false, notes: "Małe litery w nazwach plików, dodany totem" },
  { id: "1.13", label: "1.13 – 1.14.4", packFormat: 4, minorFormat: null, group: "Flattening", usesMinMaxFormat: false, notes: "Zmiana ścieżek: block/ i item/ zamiast blocks/ i items/" },
  { id: "1.16.2", label: "1.16.2 – 1.16.5", packFormat: 6, minorFormat: null, group: "Modern", usesMinMaxFormat: false, notes: "Nether Update" },
  { id: "1.19.4", label: "1.19.4", packFormat: 13, minorFormat: null, group: "Modern", usesMinMaxFormat: false, notes: "Rozdzielone glinty (item i entity)" },
  { id: "1.20.2", label: "1.20.2", packFormat: 18, minorFormat: null, group: "Sprites", usesMinMaxFormat: false, notes: "Rozbicie atlasu icons.png na osobne sprite'y HUD" },
  { id: "1.21", label: "1.21 – 1.21.1", packFormat: 34, minorFormat: null, group: "1.21+", usesMinMaxFormat: false, notes: "Tricky Trials" },
  { id: "1.21.4", label: "1.21.4", packFormat: 46, minorFormat: null, group: "1.21+", usesMinMaxFormat: false, notes: "Nowe definicje modeli items/*.json" },
  { id: "1.21.9", label: "1.21.9 – 1.21.10", packFormat: 69, minorFormat: 0, group: "1.21.9+ (zakres)", usesMinMaxFormat: true, notes: "Wprowadzenie min_format i max_format" },
  { id: "1.21.11", label: "1.21.11", packFormat: 75, minorFormat: 0, group: "1.21.9+ (zakres)", usesMinMaxFormat: true, notes: "Zakres formatu z min_format/max_format" },
  { id: "26.1", label: "26.1 – 26.1.2", packFormat: 84, minorFormat: 0, group: "26.x", usesMinMaxFormat: true, notes: "Najnowszy format z tablicami [major, minor]" },
];

const FALLBACK_CATEGORIES: CategoryInfo[] = [
  { id: "swordsAndTools", label: "Miecze i narzędzia" },
  { id: "armor", label: "Zbroje" },
  { id: "totem", label: "Totem" },
  { id: "combatParticles", label: "Krytyki i uderzenia" },
  { id: "glints", label: "Połysk (Glinty)" },
  { id: "skyAndEnv", label: "Niebo i otoczenie" },
  { id: "guiAndHud", label: "GUI i HUD" },
  { id: "panorama", label: "Tło menu (Panorama)" },
  { id: "paintings", label: "Obrazy" },
  { id: "fonts", label: "Czcionki" },
  { id: "blocks", label: "Bloki" },
  { id: "items", label: "Przedmioty" },
  { id: "entities", label: "Moby i byty" },
  { id: "particles", label: "Cząsteczki (inne)" },
  { id: "audio", label: "Dźwięki i płyty" },
  { id: "models", label: "Modele i blockstates" },
  { id: "shaders", label: "Shadery i obrysy" },
  { id: "other", label: "Inne pliki" },
];

export async function getVersions(): Promise<McVersion[]> {
  if (!isTauri()) return FALLBACK_VERSIONS;
  return invoke<McVersion[]>("get_versions");
}

export async function getCategories(): Promise<CategoryInfo[]> {
  if (!isTauri()) return FALLBACK_CATEGORIES;
  return invoke<CategoryInfo[]>("get_categories");
}

export async function detectMinecraftFolder(): Promise<string | null> {
  if (!isTauri()) return null;
  return invoke<string | null>("detect_minecraft_folder");
}

export async function scanMinecraftPacks(dir: string): Promise<PackSummary[]> {
  if (!isTauri()) return [];
  return invoke<PackSummary[]>("scan_minecraft_packs", { dir });
}

export async function inspectPack(path: string): Promise<PackSummary> {
  return invoke<PackSummary>("inspect_pack", { path });
}

export async function getEntryPreview(packPath: string, entryPath: string): Promise<string> {
  return invoke<string>("get_entry_preview", { packPath, entryPath });
}

export async function getEntryPreviews(
  requests: { packPath: string; entryPath: string }[]
): Promise<Record<string, string>> {
  if (!isTauri() || requests.length === 0) return {};
  return invoke<Record<string, string>>("get_entry_previews", { requests });
}

/** Remove Minecraft § formatting codes so pack names display cleanly in UI lists and dropdowns. */
export function cleanPackName(name: string): string {
  const cleaned = name.replace(/§[0-9a-fk-or]/gi, "").replace(/\s+/g, " ").trim();
  return cleaned || name;
}

export async function runMixPreview(profile: MixProfile): Promise<MixPreview> {
  if (!isTauri()) {
    return {
      totalFiles: 0,
      totalBytes: 0,
      conflictCount: 0,
      convertedPaths: 0,
      categoryCounts: {},
      sampleConflicts: [],
    };
  }
  return invoke<MixPreview>("run_mix_preview", { profile });
}

export async function runMixExport(
  profile: MixProfile,
  outputPath: string,
  exportFormat: ExportFormat
): Promise<MixResult> {
  return invoke<MixResult>("run_mix_export", { profile, outputPath, exportFormat });
}

export async function saveMixProfile(profile: MixProfile, path: string): Promise<void> {
  return invoke<void>("save_mix_profile_cmd", { profile, path });
}

export async function loadMixProfile(path: string): Promise<MixProfile> {
  return invoke<MixProfile>("load_mix_profile_cmd", { path });
}

export async function runVersionConvert(
  sourcePath: string,
  targetVersionId: string,
  outputPath: string,
  exportFormat: ExportFormat,
  splitHudSprites: boolean
): Promise<ConversionReport> {
  return invoke<ConversionReport>("run_version_convert", {
    sourcePath,
    targetVersionId,
    outputPath,
    exportFormat,
    splitHudSprites,
  });
}

export async function pickPackZip(): Promise<string[] | null> {
  if (!isTauri()) return null;
  const selected = await open({
    multiple: true,
    filters: [{ name: "Paczki Minecraft (ZIP)", extensions: ["zip"] }],
  });
  if (!selected) return null;
  return Array.isArray(selected) ? selected : [selected];
}

export async function pickPackFolder(): Promise<string | null> {
  if (!isTauri()) return null;
  const selected = await open({
    directory: true,
    multiple: false,
  });
  return typeof selected === "string" ? selected : null;
}

export async function pickSaveOutput(defaultName: string, format: ExportFormat): Promise<string | null> {
  if (!isTauri()) return null;
  if (format === "directory") {
    const dir = await open({ directory: true, multiple: false });
    return typeof dir === "string" ? dir : null;
  }
  const path = await save({
    defaultPath: defaultName.endsWith(".zip") ? defaultName : `${defaultName}.zip`,
    filters: [{ name: "Archiwum ZIP", extensions: ["zip"] }],
  });
  return path ?? null;
}

export async function pickProfileSavePath(defaultName: string): Promise<string | null> {
  if (!isTauri()) return null;
  const path = await save({
    defaultPath: `${defaultName}.rcraft.json`,
    filters: [{ name: "Profil RCraft", extensions: ["json"] }],
  });
  return path ?? null;
}

export async function pickProfileOpenPath(): Promise<string | null> {
  if (!isTauri()) return null;
  const path = await open({
    multiple: false,
    filters: [{ name: "Profil RCraft", extensions: ["json"] }],
  });
  return typeof path === "string" ? path : null;
}

export async function pickSkinPng(): Promise<string | null> {
  if (!isTauri()) return null;
  const path = await open({
    multiple: false,
    filters: [{ name: "Skin Minecraft (PNG)", extensions: ["png"] }],
  });
  return typeof path === "string" ? path : null;
}

export async function previewLowFire(heightPct: number): Promise<string> {
  return invoke<string>("preview_low_fire_cmd", { heightPct });
}

export async function createPvpOverlay(
  options: OverlayOptions,
  outputPath: string,
  exportFormat: ExportFormat
): Promise<CreatorExportResult> {
  return invoke<CreatorExportResult>("create_pvp_overlay_cmd", {
    options,
    outputPath,
    exportFormat,
  });
}

export async function previewTotem(options: TotemOptions): Promise<string> {
  return invoke<string>("preview_totem_cmd", { options });
}

export async function exportTotem(
  options: TotemOptions,
  targetVersionId: string,
  packName: string,
  outputPath: string,
  exportFormat: ExportFormat
): Promise<CreatorExportResult> {
  return invoke<CreatorExportResult>("export_totem_cmd", {
    options,
    targetVersionId,
    packName,
    outputPath,
    exportFormat,
  });
}

export async function previewParticles(options: ParticleOptions): Promise<ParticlePreviewResult> {
  return invoke<ParticlePreviewResult>("preview_particles_cmd", { options });
}

export async function exportParticles(
  options: ParticleOptions,
  targetVersionId: string,
  packName: string,
  outputPath: string,
  exportFormat: ExportFormat
): Promise<CreatorExportResult> {
  return invoke<CreatorExportResult>("export_particles_cmd", {
    options,
    targetVersionId,
    packName,
    outputPath,
    exportFormat,
  });
}

export async function pickImageFile(): Promise<string | null> {
  if (!isTauri()) return null;
  const path = await open({
    multiple: false,
    filters: [{ name: "Obrazy (PNG, JPG, WEBP)", extensions: ["png", "jpg", "jpeg", "webp"] }],
  });
  return typeof path === "string" ? path : null;
}

export async function previewPainting(options: PaintingOptions): Promise<string> {
  return invoke<string>("preview_painting_cmd", { options });
}

export async function exportPainting(
  options: PaintingOptions,
  targetVersionId: string,
  packName: string,
  outputPath: string,
  exportFormat: ExportFormat
): Promise<CreatorExportResult> {
  return invoke<CreatorExportResult>("export_painting_cmd", {
    options,
    targetVersionId,
    packName,
    outputPath,
    exportFormat,
  });
}

export async function previewPanorama(options: PanoramaOptions): Promise<string> {
  return invoke<string>("preview_panorama_cmd", { options });
}

export async function exportPanorama(
  options: PanoramaOptions,
  targetVersionId: string,
  packName: string,
  outputPath: string,
  exportFormat: ExportFormat
): Promise<CreatorExportResult> {
  return invoke<CreatorExportResult>("export_panorama_cmd", {
    options,
    targetVersionId,
    packName,
    outputPath,
    exportFormat,
  });
}

export async function previewGui(
  options: GuiOptions,
  container?: "inventory" | "chest" | "crafting" | "furnace"
): Promise<string> {
  return invoke<string>("preview_gui_cmd", { options, container: container ?? "inventory" });
}

export async function exportGui(
  options: GuiOptions,
  targetVersionId: string,
  packName: string,
  outputPath: string,
  exportFormat: ExportFormat
): Promise<CreatorExportResult> {
  return invoke<CreatorExportResult>("export_gui_cmd", {
    options,
    targetVersionId,
    packName,
    outputPath,
    exportFormat,
  });
}

export async function previewGlint(options: GlintOptions): Promise<string> {
  return invoke<string>("preview_glint_cmd", { options });
}

export async function exportGlint(
  options: GlintOptions,
  targetVersionId: string,
  packName: string,
  outputPath: string,
  exportFormat: ExportFormat
): Promise<CreatorExportResult> {
  return invoke<CreatorExportResult>("export_glint_cmd", {
    options,
    targetVersionId,
    packName,
    outputPath,
    exportFormat,
  });
}

export async function checkFfmpeg(): Promise<boolean> {
  if (!isTauri()) return false;
  return invoke<boolean>("check_ffmpeg_cmd");
}

export async function pickGifFile(): Promise<string | null> {
  if (!isTauri()) return null;
  const path = await open({
    multiple: false,
    filters: [{ name: "Animacja GIF", extensions: ["gif"] }],
  });
  return typeof path === "string" ? path : null;
}

export async function pickAudioFile(): Promise<string | null> {
  if (!isTauri()) return null;
  const path = await open({
    multiple: false,
    filters: [{ name: "Audio (OGG, MP3, WAV, FLAC)", extensions: ["ogg", "mp3", "wav", "flac"] }],
  });
  return typeof path === "string" ? path : null;
}

export async function pickSkinSavePath(defaultName: string): Promise<string | null> {
  if (!isTauri()) return null;
  const path = await save({
    defaultPath: defaultName.endsWith(".png") ? defaultName : `${defaultName}.png`,
    filters: [{ name: "Obraz PNG", extensions: ["png"] }],
  });
  return path ?? null;
}

export async function previewHud(options: HudOptions): Promise<HudPreviewResult> {
  return invoke<HudPreviewResult>("preview_hud_cmd", { options });
}

export async function exportHud(
  options: HudOptions,
  targetVersionId: string,
  packName: string,
  outputPath: string,
  exportFormat: ExportFormat
): Promise<CreatorExportResult> {
  return invoke<CreatorExportResult>("export_hud_cmd", {
    options,
    targetVersionId,
    packName,
    outputPath,
    exportFormat,
  });
}

export async function previewAnimation(options: AnimationOptions): Promise<AnimationPreviewResult> {
  return invoke<AnimationPreviewResult>("preview_animation_cmd", { options });
}

export async function exportAnimation(
  options: AnimationOptions,
  targetVersionId: string,
  packName: string,
  outputPath: string,
  exportFormat: ExportFormat
): Promise<CreatorExportResult> {
  return invoke<CreatorExportResult>("export_animation_cmd", {
    options,
    targetVersionId,
    packName,
    outputPath,
    exportFormat,
  });
}

export async function previewSky(options: SkyOptions): Promise<string> {
  return invoke<string>("preview_sky_cmd", { options });
}

export async function exportSky(
  options: SkyOptions,
  targetVersionId: string,
  packName: string,
  outputPath: string,
  exportFormat: ExportFormat
): Promise<CreatorExportResult> {
  return invoke<CreatorExportResult>("export_sky_cmd", {
    options,
    targetVersionId,
    packName,
    outputPath,
    exportFormat,
  });
}

export async function previewDiscIcon(labelHex: string): Promise<string> {
  return invoke<string>("preview_disc_icon_cmd", { labelHex });
}

export async function previewFont(options: FontOptions): Promise<string> {
  return invoke<string>("preview_font_cmd", { options });
}

export async function previewArmor(options: ArmorOptions): Promise<ArmorPreviewResult> {
  return invoke<ArmorPreviewResult>("preview_armor_cmd", { options });
}

export async function exportArmor(
  options: ArmorOptions,
  targetVersionId: string,
  packName: string,
  outputPath: string,
  exportFormat: ExportFormat
): Promise<CreatorExportResult> {
  return invoke<CreatorExportResult>("export_armor_cmd", {
    options,
    targetVersionId,
    packName,
    outputPath,
    exportFormat,
  });
}

export async function previewLoading(options: LoadingOptions): Promise<string> {
  return invoke<string>("preview_loading_cmd", { options });
}

export async function exportLoading(
  options: LoadingOptions,
  targetVersionId: string,
  packName: string,
  outputPath: string,
  exportFormat: ExportFormat
): Promise<CreatorExportResult> {
  return invoke<CreatorExportResult>("export_loading_cmd", {
    options,
    targetVersionId,
    packName,
    outputPath,
    exportFormat,
  });
}

export async function exportDisc(
  options: DiscOptions,
  targetVersionId: string,
  packName: string,
  outputPath: string,
  exportFormat: ExportFormat
): Promise<CreatorExportResult> {
  return invoke<CreatorExportResult>("export_disc_cmd", {
    options,
    targetVersionId,
    packName,
    outputPath,
    exportFormat,
  });
}

export async function exportFont(
  options: FontOptions,
  targetVersionId: string,
  packName: string,
  outputPath: string,
  exportFormat: ExportFormat
): Promise<CreatorExportResult> {
  return invoke<CreatorExportResult>("export_font_cmd", {
    options,
    targetVersionId,
    packName,
    outputPath,
    exportFormat,
  });
}

export async function exportOutline(
  options: OutlineOptions,
  targetVersionId: string,
  packName: string,
  outputPath: string,
  exportFormat: ExportFormat
): Promise<CreatorExportResult> {
  return invoke<CreatorExportResult>("export_outline_cmd", {
    options,
    targetVersionId,
    packName,
    outputPath,
    exportFormat,
  });
}

export async function exportCustomTexture(
  pngBase64: string,
  category: "item" | "block",
  assetName: string,
  targetVersionId: string,
  packName: string,
  outputPath: string,
  exportFormat: ExportFormat
): Promise<CreatorExportResult> {
  return invoke<CreatorExportResult>("export_custom_texture_cmd", {
    pngBase64,
    category,
    assetName,
    targetVersionId,
    packName,
    outputPath,
    exportFormat,
  });
}

export async function exportSkinPng(
  pngBase64: string,
  outputPath: string
): Promise<CreatorExportResult> {
  return invoke<CreatorExportResult>("export_skin_cmd", { pngBase64, outputPath });
}

export async function diagnosePack(path: string): Promise<PackDiagnostics> {
  return invoke<PackDiagnostics>("diagnose_pack_cmd", { path });
}

export async function cleanRepack(
  sourcePath: string,
  outputPath: string,
  exportFormat: ExportFormat
): Promise<CreatorExportResult> {
  return invoke<CreatorExportResult>("clean_repack_cmd", {
    sourcePath,
    outputPath,
    exportFormat,
  });
}

export async function revealInExplorer(path: string): Promise<void> {
  if (!isTauri()) return;
  return invoke<void>("reveal_in_explorer_cmd", { path });
}
