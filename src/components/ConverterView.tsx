import { ArrowRight, CheckCircle2, FileArchive, FolderOpen, RefreshCw } from "lucide-react";
import { cleanPackName } from "../api";
import type { ConversionReport, ExportFormat, McVersion, PackSummary } from "../types";

interface ConverterViewProps {
  versions: McVersion[];
  sourcePack: PackSummary | null;
  targetVersionId: string;
  exportFormat: ExportFormat;
  splitHudSprites: boolean;
  report: ConversionReport | null;
  busy: boolean;
  onTargetChange: (id: string) => void;
  onExportFormatChange: (fmt: ExportFormat) => void;
  onSplitHudChange: (val: boolean) => void;
  onPickZip: () => void;
  onPickFolder: () => void;
  onRunConvert: () => void;
}

export function ConverterView({
  versions,
  sourcePack,
  targetVersionId,
  exportFormat,
  splitHudSprites,
  report,
  busy,
  onTargetChange,
  onExportFormatChange,
  onSplitHudChange,
  onPickZip,
  onPickFolder,
  onRunConvert,
}: ConverterViewProps) {
  const targetVer = versions.find((v) => v.id === targetVersionId);
  const srcFmt = sourcePack?.packFormat ?? 1;
  const tgtFmt = targetVer?.packFormat ?? 34;

  const predictedSteps: string[] = [];
  if (sourcePack && targetVer) {
    predictedSteps.push(
      targetVer.usesMinMaxFormat
        ? `Aktualizacja pack.mcmeta na pack_format ${tgtFmt} oraz min_format/max_format [${tgtFmt}, ${targetVer.minorFormat ?? 0}].`
        : `Aktualizacja pack.mcmeta na pack_format ${tgtFmt}.`
    );
    if (srcFmt < 4 && tgtFmt >= 4) {
      predictedSteps.push("Migracja ścieżek 1.8/1.12 -> 1.13+: blocks/ -> block/, items/ -> item/ oraz nazwy narzędzi/bloków.");
    } else if (srcFmt >= 4 && tgtFmt < 4) {
      predictedSteps.push("Cofnięcie ścieżek 1.13+ -> 1.8/1.12: block/ -> blocks/, item/ -> items/.");
    }
    if (srcFmt < 13 && tgtFmt >= 13) {
      predictedSteps.push("Rozdzielenie enchanted_item_glint.png na enchanted_glint_item.png i enchanted_glint_entity.png.");
    } else if (srcFmt >= 13 && tgtFmt < 13) {
      predictedSteps.push("Połączenie nowoczesnych plików połysku zaklęć do enchanted_item_glint.png.");
    }
    if (splitHudSprites && srcFmt < 18 && tgtFmt >= 18) {
      predictedSteps.push("Rozcięcie atlasów icons.png i widgets.png na osobne sprite'y (serca, głód, celownik, XP, hotbar, przyciski).");
    }
    if (srcFmt < 42 && tgtFmt >= 42) {
      predictedSteps.push("Przeniesienie zbroi z textures/models/armor/ do entity/equipment/humanoid/ i humanoid_leggings/ (1.21.2+).");
    } else if (srcFmt >= 42 && tgtFmt < 42) {
      predictedSteps.push("Cofnięcie zbroi z entity/equipment/ do textures/models/armor/ (*_layer_1 / *_layer_2).");
    }
    if (srcFmt < 46 && tgtFmt >= 46) {
      predictedSteps.push("Uwaga dla 1.21.4+: aplikacja zgłosi ewentualne niestandardowe modele wymagające ręcznego sprawdzenia.");
    }
  }

  return (
    <>
      <header className="topbar">
        <div className="topbar-title">
          <h1>Konwerter Wersji</h1>
          <p>Przenoszenie paczek od 1.8 po 1.21.11 i 26.1+ jako bezpieczna nowa kopia</p>
        </div>

        <div className="topbar-actions">
          <div className="segmented" role="group" aria-label="Format wyjścia">
            <button
              className={exportFormat === "zip" ? "active" : ""}
              onClick={() => onExportFormatChange("zip")}
            >
              .zip
            </button>
            <button
              className={exportFormat === "directory" ? "active" : ""}
              onClick={() => onExportFormatChange("directory")}
            >
              Folder
            </button>
          </div>

          <button
            className="btn btn-amber"
            disabled={!sourcePack || busy}
            onClick={onRunConvert}
          >
            <RefreshCw size={15} />
            <span>{busy ? "Konwertowanie..." : "Konwertuj paczkę"}</span>
          </button>
        </div>
      </header>

      <div className="scroll-content">
        <div className="converter-grid">
          <section className="panel">
            <div className="panel-header">
              <h2>Parametry konwersji</h2>
            </div>
            <div className="panel-body">
              <div style={{ display: "flex", gap: 10, marginBottom: 16 }}>
                <button className="btn" style={{ flex: 1 }} onClick={onPickZip}>
                  <FileArchive size={16} />
                  <span>Wybierz plik .zip</span>
                </button>
                <button className="btn" style={{ flex: 1 }} onClick={onPickFolder}>
                  <FolderOpen size={16} />
                  <span>Wybierz folder</span>
                </button>
              </div>

              <div className="version-banner">
                <div>
                  <div style={{ fontSize: 11, color: "var(--text-muted)", marginBottom: 4 }}>
                    Wykryte źródło
                  </div>
                  <div className="version-chip">
                    {sourcePack ? `${sourcePack.detectedVersion} (fmt ${srcFmt})` : "Brak paczki"}
                  </div>
                </div>
                <ArrowRight size={22} color="var(--accent-amber)" />
                <div style={{ textAlign: "right" }}>
                  <div style={{ fontSize: 11, color: "var(--text-muted)", marginBottom: 4 }}>
                    Cel
                  </div>
                  <div className="version-chip" style={{ borderColor: "var(--accent-amber)" }}>
                    {targetVer ? `${targetVer.label} (fmt ${targetVer.packFormat})` : "Wybierz"}
                  </div>
                </div>
              </div>

              {sourcePack && (
                <div className="pack-card" style={{ marginBottom: 16 }}>
                  <div className="pack-card-icon">
                    {sourcePack.iconDataUrl ? (
                      <img src={sourcePack.iconDataUrl} alt={sourcePack.name} />
                    ) : (
                      <FileArchive size={18} color="var(--text-muted)" />
                    )}
                  </div>
                  <div className="pack-card-info">
                    <div className="pack-card-name" title={sourcePack.name}>
                      {cleanPackName(sourcePack.name)}
                    </div>
                    <div className="pack-card-meta">
                      <span>{sourcePack.description || "Brak opisu w pack.mcmeta"}</span>
                    </div>
                  </div>
                  <span className="priority-pill">{sourcePack.totalFiles} pl.</span>
                </div>
              )}

              <div className="field-group">
                <label className="field-label" htmlFor="conv-target">
                  Docelowa wersja Minecrafta
                </label>
                <select
                  id="conv-target"
                  className="select"
                  value={targetVersionId}
                  onChange={(e) => onTargetChange(e.target.value)}
                >
                  {versions.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label} — format {v.packFormat} ({v.group})
                    </option>
                  ))}
                </select>
                {targetVer && (
                  <span style={{ fontSize: 12, color: "var(--text-muted)" }}>{targetVer.notes}</span>
                )}
              </div>

              <label style={{ display: "flex", alignItems: "center", gap: 9, cursor: "pointer", fontSize: 13 }}>
                <input
                  type="checkbox"
                  checked={splitHudSprites}
                  onChange={(e) => onSplitHudChange(e.target.checked)}
                />
                <span>Rozetnij stare atlasy <code>icons.png</code> i <code>widgets.png</code> na sprite'y dla wersji 1.20.2+</span>
              </label>
            </div>
          </section>

          <section className="panel">
            <div className="panel-header">
              <h2>Co zostanie zmienione</h2>
            </div>
            <div className="panel-body">
              {predictedSteps.length > 0 ? (
                <div className="notice-list" style={{ marginTop: 0 }}>
                  {predictedSteps.map((step, i) => (
                    <div className="notice-item" key={i}>
                      {step}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="empty-box">
                  <RefreshCw size={24} color="var(--text-muted)" />
                  <div style={{ fontSize: 13 }}>
                    Wybierz paczkę źródłową (.zip lub folder), żeby zobaczyć dokładną listę zmian przed konwersją.
                  </div>
                </div>
              )}

              {report && (
                <div style={{ marginTop: 20 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10, color: "var(--accent-emerald)", fontWeight: 700 }}>
                    <CheckCircle2 size={17} />
                    <span>Konwersja zakończona</span>
                  </div>
                  <div className="stat-grid">
                    <div className="stat-tile">
                      <div className="stat-value">{report.totalFilesWritten}</div>
                      <div className="stat-label">Zapisanych plików</div>
                    </div>
                    <div className="stat-tile">
                      <div className="stat-value" style={{ color: "var(--accent-amber)" }}>
                        {report.renamedPaths}
                      </div>
                      <div className="stat-label">Zmienionych ścieżek</div>
                    </div>
                    <div className="stat-tile">
                      <div className="stat-value" style={{ color: "var(--accent-sky)" }}>
                        {report.generatedSprites}
                      </div>
                      <div className="stat-label">Sprite'ów GUI/HUD</div>
                    </div>
                    <div className="stat-tile">
                      <div className="stat-value" style={{ color: "var(--accent-violet)" }}>
                        {report.glintConversions}
                      </div>
                      <div className="stat-label">Konwersji glintów</div>
                    </div>
                  </div>
                  <div style={{ marginTop: 10, fontSize: 12, color: "var(--text-secondary)" }}>
                    Zapisano w: <code>{report.outputPath}</code>
                  </div>
                  {report.notices.length > 0 && (
                    <div className="notice-list">
                      {report.notices.map((n, i) => (
                        <div className="notice-item ok" key={i}>
                          {n}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </section>
        </div>
      </div>
    </>
  );
}
