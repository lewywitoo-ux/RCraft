export type ResourceCategory =
  | "swordsAndTools"
  | "armor"
  | "totem"
  | "combatParticles"
  | "glints"
  | "skyAndEnv"
  | "guiAndHud"
  | "panorama"
  | "paintings"
  | "fonts"
  | "blocks"
  | "items"
  | "entities"
  | "particles"
  | "audio"
  | "models"
  | "shaders"
  | "other";

export type ExportFormat = "zip" | "directory";

export interface McVersion {
  id: string;
  label: string;
  packFormat: number;
  minorFormat: number | null;
  group: string;
  usesMinMaxFormat: boolean;
  notes: string;
}

export interface CategoryInfo {
  id: ResourceCategory;
  label: string;
}

export interface PackEntry {
  path: string;
  size: number;
  category: ResourceCategory;
  isImage: boolean;
}

export interface PackSummary {
  id: string;
  name: string;
  path: string;
  kind: "directory" | "zip";
  description: string;
  packFormat: number | null;
  detectedVersion: string;
  iconDataUrl: string | null;
  totalFiles: number;
  totalBytes: number;
  categoryCounts: Partial<Record<ResourceCategory, number>>;
  entries: PackEntry[];
}

export interface MixProfile {
  name: string;
  description: string;
  targetVersionId: string;
  sourcePacks: string[];
  categorySources: Partial<Record<ResourceCategory, string>>;
  fileOverrides: Record<string, string>;
  disabledCategories: ResourceCategory[];
}

export interface MixConflict {
  path: string;
  category: ResourceCategory;
  candidates: string[];
  winner: string;
}

export interface MixPreview {
  totalFiles: number;
  totalBytes: number;
  conflictCount: number;
  convertedPaths: number;
  categoryCounts: Partial<Record<ResourceCategory, number>>;
  sampleConflicts: MixConflict[];
}

export interface MixResult {
  outputPath: string;
  totalFilesWritten: number;
  conflictsResolved: number;
  convertedPaths: number;
  targetVersionId: string;
  warnings: string[];
}

export interface ConversionReport {
  sourceName: string;
  sourceFormat: number;
  targetVersionId: string;
  targetFormat: number;
  outputPath: string;
  totalFilesWritten: number;
  renamedPaths: number;
  generatedSprites: number;
  glintConversions: number;
  mcmetaUpdated: boolean;
  notices: string[];
  sampleRenames: string[];
}

export type ActiveView =
  | "mixer"
  | "converter"
  | "diagnostics"
  | "overlays"
  | "totem"
  | "particles"
  | "armor"
  | "paintings"
  | "panorama"
  | "gui"
  | "glints"
  | "hud"
  | "loading"
  | "animations"
  | "sky"
  | "discs"
  | "fonts"
  | "outline"
  | "texturepack"
  | "skins"
  | "creators"
  | "profiles";

export interface OverlayOptions {
  packName: string;
  targetVersionId: string;
  miniTotem: boolean;
  lowShield: boolean;
  lowFire: boolean;
  bigPearls: boolean;
  fireHeightPct: number;
}

export interface TotemOptions {
  skinPath: string;
  mode: "full" | "bust" | "head";
  miniModel: boolean;
  outline: boolean;
}

export interface ParticleOptions {
  shape: "star" | "cross" | "diamond" | "heart" | "spark";
  critHex: string;
  enchantHex: string;
  outline: boolean;
  size: number;
}

export interface CreatorExportResult {
  outputPath: string;
  totalFilesWritten: number;
  summary: string;
}

export interface ParticlePreviewResult {
  critDataUrl: string;
  enchantDataUrl: string;
}

export interface PaintingOptions {
  imagePath: string;
  paintingId: string;
  blocksW: number;
  blocksH: number;
  pxPerBlock: number;
  pixelate: boolean;
  frameBorder: boolean;
}

export interface PanoramaOptions {
  imagePath: string | null;
  preset: "warm_oak" | "midnight" | "crimson_nether" | "end_void";
  faceSize: number;
  blurSigma: number;
  brightness: number;
}

export interface GuiOptions {
  imagePath: string | null;
  accentHex: string;
  bgHex: string;
  opacityPct: number;
  dimPct: number;
  includeInventory: boolean;
  includeChest: boolean;
  includeCrafting: boolean;
  includeFurnace: boolean;
}

export interface GlintOptions {
  pattern: "diagonal" | "double" | "wave" | "sparkle" | "plasma";
  primaryHex: string;
  secondaryHex: string;
  intensityPct: number;
  resolution: number;
}

export interface HudOptions {
  crosshairStyle: "cross" | "dot" | "plus" | "ring" | "x";
  crosshairHex: string;
  heartHex: string;
  xpHex: string;
  outline: boolean;
}

export interface HudPreviewResult {
  crosshairDataUrl: string;
  heartFullDataUrl: string;
  xpBarDataUrl: string;
}

export interface AnimationOptions {
  gifPath: string;
  targetCategory: "item" | "block";
  targetName: string;
  frameSize: number;
  frametime: number;
  interpolate: boolean;
}

export interface AnimationPreviewResult {
  stripPreviewDataUrl: string;
  frameCount: number;
  frameDataUrls?: string[];
}

export interface SkyOptions {
  theme: "amber_dusk" | "nebula" | "aurora" | "blood_moon";
  sunHex: string;
  moonHex: string;
  includeOptifineSky: boolean;
  stars: boolean;
}

export interface DiscOptions {
  audioPath: string;
  discId: string;
  subtitle: string;
  labelHex: string;
}

export interface FontOptions {
  style: "clean_rounded" | "bold_pvp" | "slim_mono";
  scaleHeight: number;
  shiftY: number;
}

export interface OutlineOptions {
  colorHex: string;
  rainbow: boolean;
  lineWidth: number;
  opacityPct: number;
}

export interface ArmorOptions {
  material: "diamond" | "netherite" | "iron" | "gold";
  primaryHex: string;
  trimHex: string;
  outline: boolean;
}

export interface ArmorPreviewResult {
  helmetUrl: string;
  chestplateUrl: string;
  leggingsUrl: string;
  bootsUrl: string;
}

export interface LoadingOptions {
  bgHex: string;
  barHex: string;
  outlineHex: string;
  textLabel: string;
  includeOptifineColors: boolean;
}

export interface PackIssue {
  severity: "error" | "warning" | "info";
  code: string;
  title: string;
  detail: string;
  path: string | null;
}

export interface PackDiagnostics {
  packName: string;
  packPath: string;
  detectedVersion: string;
  packFormat: number | null;
  hasMcmeta: boolean;
  hasIcon: boolean;
  totalFiles: number;
  junkFilesCount: number;
  invalidJsonCount: number;
  uppercaseAssetCount: number;
  score: number;
  issues: PackIssue[];
  junkSamples: string[];
}

export interface CreatorModule {
  id: string;
  name: string;
  summary: string;
  phase: 1 | 2 | 3 | 4;
  status: "ready" | "planned";
  targetView?: ActiveView;
  tags: string[];
  icon: string;
  accent: "emerald" | "amber" | "sky" | "violet";
  details: string[];
}
