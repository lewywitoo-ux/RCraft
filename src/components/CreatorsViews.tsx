import { useEffect, useState } from "react";
import { CheckCircle2, Download, FolderOpen, Shield, Sparkles, WandSparkles } from "lucide-react";
import {
  createPvpOverlay,
  exportParticles,
  exportTotem,
  pickSaveOutput,
  pickSkinPng,
  previewLowFire,
  previewParticles,
  previewTotem,
  revealInExplorer,
} from "../api";
import type {
  CreatorExportResult,
  ExportFormat,
  McVersion,
  ParticleOptions,
  ParticlePreviewResult,
  TotemOptions,
} from "../types";

interface CommonCreatorProps {
  versions: McVersion[];
  tauriMode: boolean;
  onToast: (kind: "success" | "error", text: string) => void;
}

export function OverlaysView({ versions, tauriMode, onToast }: CommonCreatorProps) {
  const [packName, setPackName] = useState("RCraft Nakładka PvP");
  const [targetVersionId, setTargetVersionId] = useState("1.21");
  const [exportFormat, setExportFormat] = useState<ExportFormat>("zip");
  const [miniTotem, setMiniTotem] = useState(true);
  const [lowShield, setLowShield] = useState(true);
  const [lowFire, setLowFire] = useState(true);
  const [bigPearls, setBigPearls] = useState(true);
  const [fireHeightPct, setFireHeightPct] = useState(38);
  const [firePreviewUrl, setFirePreviewUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<CreatorExportResult | null>(null);

  useEffect(() => {
    if (!tauriMode || !lowFire) {
      setFirePreviewUrl(null);
      return;
    }
    let cancelled = false;
    const t = window.setTimeout(() => {
      previewLowFire(fireHeightPct)
        .then((url) => {
          if (!cancelled) setFirePreviewUrl(url);
        })
        .catch(() => {
          if (!cancelled) setFirePreviewUrl(null);
        });
    }, 60);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [tauriMode, lowFire, fireHeightPct]);

  const handleExport = async () => {
    if (!tauriMode) {
      onToast("error", "Eksport działa w aplikacji desktopowej RCraft.");
      return;
    }
    const safeName = (packName || "RCraft-Nakladka").replace(/[^\w\-ąćęłńóśźżĄĆĘŁŃÓŚŹŻ ]+/g, "_");
    const out = await pickSaveOutput(safeName, exportFormat);
    if (!out) return;
    setBusy(true);
    try {
      const res = await createPvpOverlay(
        { packName, targetVersionId, miniTotem, lowShield, lowFire, bigPearls, fireHeightPct },
        out,
        exportFormat
      );
      setResult(res);
      onToast("success", res.summary);
    } catch (err) {
      onToast("error", `Błąd generowania nakładki: ${String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <header className="topbar">
        <div className="topbar-title">
          <h1>Kreator Nakładek PvP</h1>
          <p>Gotowe ulepszenia do nałożenia nad dowolną paczkę w grze lub w Mikserze</p>
        </div>
        <div className="topbar-actions">
          <div className="segmented">
            <button className={exportFormat === "zip" ? "active" : ""} onClick={() => setExportFormat("zip")}>
              .zip
            </button>
            <button
              className={exportFormat === "directory" ? "active" : ""}
              onClick={() => setExportFormat("directory")}
            >
              Folder
            </button>
          </div>
          <button className="btn btn-primary" disabled={busy} onClick={handleExport}>
            <Download size={15} />
            <span>{busy ? "Tworzenie..." : "Generuj nakładkę"}</span>
          </button>
        </div>
      </header>

      <div className="scroll-content">
        <div className="converter-grid">
          <section className="panel">
            <div className="panel-header">
              <h2>
                <Shield size={16} color="var(--accent-emerald)" />
                <span>Wybierz elementy nakładki</span>
              </h2>
            </div>
            <div className="panel-body">
              <div className="field-group">
                <label className="field-label" htmlFor="ov-name">Nazwa paczki</label>
                <input
                  id="ov-name"
                  className="input"
                  value={packName}
                  onChange={(e) => setPackName(e.target.value)}
                />
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="ov-ver">Wersja docelowa</label>
                <select
                  id="ov-ver"
                  className="select"
                  value={targetVersionId}
                  onChange={(e) => setTargetVersionId(e.target.value)}
                >
                  {versions.map((v) => (
                    <option key={v.id} value={v.id}>
                      MC {v.label} (fmt {v.packFormat})
                    </option>
                  ))}
                </select>
              </div>

              <div className="toggle-list">
                <label className="toggle-card">
                  <input type="checkbox" checked={miniTotem} onChange={(e) => setMiniTotem(e.target.checked)} />
                  <div>
                    <div className="toggle-title">Mini Totem</div>
                    <div className="toggle-desc">Zmniejsza totem w ręce, żeby nie zasłaniał pola widzenia.</div>
                  </div>
                </label>

                <label className="toggle-card">
                  <input type="checkbox" checked={lowShield} onChange={(e) => setLowShield(e.target.checked)} />
                  <div>
                    <div className="toggle-title">Niska Tarcza</div>
                    <div className="toggle-desc">Obniża tarczę przy trzymaniu i blokowaniu.</div>
                  </div>
                </label>

                <label className="toggle-card">
                  <input type="checkbox" checked={lowFire} onChange={(e) => setLowFire(e.target.checked)} />
                  <div>
                    <div className="toggle-title">Niski Ogień</div>
                    <div className="toggle-desc">Generuje animowany ogień sięgający niżej ekranu.</div>
                  </div>
                </label>

                {lowFire && (
                  <div className="field-group" style={{ paddingLeft: 28, marginBottom: 4 }}>
                    <label className="field-label" htmlFor="ov-fire">
                      Wysokość ognia: {fireHeightPct}%
                    </label>
                    <input
                      id="ov-fire"
                      type="range"
                      min={20}
                      max={65}
                      value={fireHeightPct}
                      onChange={(e) => setFireHeightPct(Number(e.target.value))}
                    />
                  </div>
                )}

                <label className="toggle-card">
                  <input type="checkbox" checked={bigPearls} onChange={(e) => setBigPearls(e.target.checked)} />
                  <div>
                    <div className="toggle-title">Duże Perły</div>
                    <div className="toggle-desc">Powiększa ender perłę w ekwipunku i dłoni.</div>
                  </div>
                </label>
              </div>
            </div>
          </section>

          <section className="panel">
            <div className="panel-header">
              <h2>Podsumowanie nakładki</h2>
            </div>
            <div className="panel-body">
              <div className="notice-list" style={{ marginTop: 0 }}>
                <div className={`notice-item ${miniTotem ? "ok" : ""}`}>
                  <strong>Mini Totem:</strong> {miniTotem ? "Włączony" : "Wyłączony"}
                </div>
                <div className={`notice-item ${lowShield ? "ok" : ""}`}>
                  <strong>Niska Tarcza:</strong> {lowShield ? "Włączona" : "Wyłączona"}
                </div>
                <div className={`notice-item ${lowFire ? "ok" : ""}`}>
                  <strong>Niski Ogień:</strong> {lowFire ? `Włączony (${fireHeightPct}% wysokości)` : "Wyłączony"}
                </div>
                <div className={`notice-item ${bigPearls ? "ok" : ""}`}>
                  <strong>Duże Perły:</strong> {bigPearls ? "Włączone" : "Wyłączone"}
                </div>
              </div>

              {lowFire && firePreviewUrl && (
                <div className="hud-preview-box" style={{ marginTop: 14 }}>
                  <span className="field-label">Podgląd niskiego ognia ({fireHeightPct}%)</span>
                  <img
                    src={firePreviewUrl}
                    alt="Podgląd niskiego ognia"
                    style={{ width: 96, height: 96, imageRendering: "pixelated" }}
                  />
                </div>
              )}

              {result && (
                <div className="result-banner" style={{ justifyContent: "space-between", alignItems: "center", flexWrap: "wrap" }}>
                  <div style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
                    <CheckCircle2 size={18} color="var(--accent-ok)" />
                    <div>
                      <div style={{ fontWeight: 700 }}>{result.summary}</div>
                      <div style={{ fontSize: 12, color: "var(--text-secondary)", marginTop: 2 }}>
                        Zapisano {result.totalFilesWritten} plików w <code>{result.outputPath}</code>
                      </div>
                    </div>
                  </div>
                  <button className="btn btn-sm" onClick={() => revealInExplorer(result.outputPath)}>
                    <FolderOpen size={13} />
                    <span>Pokaż</span>
                  </button>
                </div>
              )}
            </div>
          </section>
        </div>
      </div>
    </>
  );
}

export function TotemView({ versions, tauriMode, onToast }: CommonCreatorProps) {
  const [skinPath, setSkinPath] = useState("");
  const [mode, setMode] = useState<TotemOptions["mode"]>("full");
  const [miniModel, setMiniModel] = useState(true);
  const [outline, setOutline] = useState(true);
  const [packName, setPackName] = useState("RCraft Totem");
  const [targetVersionId, setTargetVersionId] = useState("1.21");
  const [exportFormat, setExportFormat] = useState<ExportFormat>("zip");
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<CreatorExportResult | null>(null);

  useEffect(() => {
    if (!tauriMode || !skinPath) return;
    let cancelled = false;
    previewTotem({ skinPath, mode, miniModel, outline })
      .then((url) => {
        if (!cancelled) setPreviewUrl(url);
      })
      .catch((err) => {
        if (!cancelled) onToast("error", String(err));
      });
    return () => {
      cancelled = true;
    };
  }, [skinPath, mode, miniModel, outline, tauriMode, onToast]);

  const handlePickSkin = async () => {
    if (!tauriMode) {
      onToast("error", "Wczytywanie skina działa w aplikacji desktopowej RCraft.");
      return;
    }
    const path = await pickSkinPng();
    if (path) {
      setSkinPath(path);
      setResult(null);
    }
  };

  const handleExport = async () => {
    if (!tauriMode || !skinPath) return;
    const safeName = (packName || "RCraft-Totem").replace(/[^\w\-ąćęłńóśźżĄĆĘŁŃÓŚŹŻ ]+/g, "_");
    const out = await pickSaveOutput(safeName, exportFormat);
    if (!out) return;
    setBusy(true);
    try {
      const res = await exportTotem(
        { skinPath, mode, miniModel, outline },
        targetVersionId,
        packName,
        out,
        exportFormat
      );
      setResult(res);
      onToast("success", "Wygenerowano paczkę z własnym totemem.");
    } catch (err) {
      onToast("error", `Błąd eksportu totemu: ${String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <header className="topbar">
        <div className="topbar-title">
          <h1>Kreator Totemu ze skina</h1>
          <p>Tworzy ostry totem 32×32 piksel w piksel z dowolnego skina Minecrafta (64×64 lub 64×32)</p>
        </div>
        <div className="topbar-actions">
          <div className="segmented">
            <button className={exportFormat === "zip" ? "active" : ""} onClick={() => setExportFormat("zip")}>
              .zip
            </button>
            <button
              className={exportFormat === "directory" ? "active" : ""}
              onClick={() => setExportFormat("directory")}
            >
              Folder
            </button>
          </div>
          <button className="btn btn-primary" disabled={!skinPath || busy} onClick={handleExport}>
            <Download size={15} />
            <span>{busy ? "Zapisywanie..." : "Eksportuj totem"}</span>
          </button>
        </div>
      </header>

      <div className="scroll-content">
        <div className="converter-grid">
          <section className="panel">
            <div className="panel-header">
              <h2>
                <Sparkles size={16} color="var(--accent-emerald)" />
                <span>Ustawienia totemu</span>
              </h2>
            </div>
            <div className="panel-body">
              <button className="btn" style={{ width: "100%", marginBottom: 14 }} onClick={handlePickSkin}>
                <FolderOpen size={15} />
                <span>{skinPath ? "Zmień plik skina (.png)" : "Wybierz skin gracza (.png)"}</span>
              </button>

              {skinPath && (
                <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginBottom: 14, wordBreak: "break-all" }}>
                  <code>{skinPath}</code>
                </div>
              )}

              <div className="field-group">
                <label className="field-label">Styl kadru</label>
                <div className="chip-row">
                  <button className={`filter-chip ${mode === "full" ? "active" : ""}`} onClick={() => setMode("full")}>
                    Cała postać
                  </button>
                  <button className={`filter-chip ${mode === "bust" ? "active" : ""}`} onClick={() => setMode("bust")}>
                    Popiersie
                  </button>
                  <button className={`filter-chip ${mode === "head" ? "active" : ""}`} onClick={() => setMode("head")}>
                    Sama głowa
                  </button>
                </div>
              </div>

              <div className="toggle-list" style={{ marginBottom: 14 }}>
                <label className="toggle-card">
                  <input type="checkbox" checked={outline} onChange={(e) => setOutline(e.target.checked)} />
                  <div>
                    <div className="toggle-title">Ciemny kontur</div>
                    <div className="toggle-desc">Wyraźna obwódka pikseli wokół postaci.</div>
                  </div>
                </label>
                <label className="toggle-card">
                  <input type="checkbox" checked={miniModel} onChange={(e) => setMiniModel(e.target.checked)} />
                  <div>
                    <div className="toggle-title">Mini Totem (model w ręce)</div>
                    <div className="toggle-desc">Automatycznie dodaje pomniejszony model trzymania w dłoni.</div>
                  </div>
                </label>
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="tot-name">Nazwa paczki</label>
                <input id="tot-name" className="input" value={packName} onChange={(e) => setPackName(e.target.value)} />
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="tot-ver">Wersja docelowa</label>
                <select
                  id="tot-ver"
                  className="select"
                  value={targetVersionId}
                  onChange={(e) => setTargetVersionId(e.target.value)}
                >
                  {versions.map((v) => (
                    <option key={v.id} value={v.id}>
                      MC {v.label} (fmt {v.packFormat})
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </section>

          <section className="panel">
            <div className="panel-header">
              <h2>Podgląd 32×32 na żywo</h2>
            </div>
            <div className="panel-body" style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 14 }}>
              <div className="spotlight-stage" style={{ height: 280, maxWidth: 320 }}>
                {previewUrl ? (
                  <img src={previewUrl} alt="Podgląd totemu" />
                ) : (
                  <div style={{ textAlign: "center", color: "var(--text-muted)", fontSize: 12.5, padding: 16 }}>
                    Wybierz plik PNG skina po lewej, żeby zobaczyć gotowy totem na żywo.
                  </div>
                )}
              </div>

              {result && (
                <div className="result-banner" style={{ width: "100%", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap" }}>
                  <div style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
                    <CheckCircle2 size={18} color="var(--accent-ok)" />
                    <div>
                      <div style={{ fontWeight: 700 }}>Totem wyeksportowany</div>
                      <div style={{ fontSize: 12, color: "var(--text-secondary)", marginTop: 2 }}>
                        <code>{result.outputPath}</code>
                      </div>
                    </div>
                  </div>
                  <button className="btn btn-sm" onClick={() => revealInExplorer(result.outputPath)}>
                    <FolderOpen size={13} />
                    <span>Pokaż</span>
                  </button>
                </div>
              )}
            </div>
          </section>
        </div>
      </div>
    </>
  );
}

export function ParticlesView({ versions, tauriMode, onToast }: CommonCreatorProps) {
  const [opts, setOpts] = useState<ParticleOptions>({
    shape: "star",
    critHex: "#ffbe55",
    enchantHex: "#6bd4ff",
    outline: true,
    size: 2,
  });
  const [packName, setPackName] = useState("RCraft Krytyki");
  const [targetVersionId, setTargetVersionId] = useState("1.21");
  const [exportFormat, setExportFormat] = useState<ExportFormat>("zip");
  const [preview, setPreview] = useState<ParticlePreviewResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<CreatorExportResult | null>(null);

  useEffect(() => {
    if (!tauriMode) return;
    let cancelled = false;
    previewParticles(opts)
      .then((res) => {
        if (!cancelled) setPreview(res);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [opts, tauriMode]);

  const handleExport = async () => {
    if (!tauriMode) {
      onToast("error", "Eksport działa w aplikacji desktopowej RCraft.");
      return;
    }
    const safeName = (packName || "RCraft-Krytyki").replace(/[^\w\-ąćęłńóśźżĄĆĘŁŃÓŚŹŻ ]+/g, "_");
    const out = await pickSaveOutput(safeName, exportFormat);
    if (!out) return;
    setBusy(true);
    try {
      const res = await exportParticles(opts, targetVersionId, packName, out, exportFormat);
      setResult(res);
      onToast("success", "Zapisano paczkę z cząsteczkami krytyków.");
    } catch (err) {
      onToast("error", `Błąd eksportu cząsteczek: ${String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <header className="topbar">
        <div className="topbar-title">
          <h1>Kreator Krytyków (Particles)</h1>
          <p>Projektuj własne efekty uderzeń ze skoku (critical_hit i enchanted_hit) dla 1.8 oraz 1.14–26.1+</p>
        </div>
        <div className="topbar-actions">
          <div className="segmented">
            <button className={exportFormat === "zip" ? "active" : ""} onClick={() => setExportFormat("zip")}>
              .zip
            </button>
            <button
              className={exportFormat === "directory" ? "active" : ""}
              onClick={() => setExportFormat("directory")}
            >
              Folder
            </button>
          </div>
          <button className="btn btn-primary" disabled={busy} onClick={handleExport}>
            <Download size={15} />
            <span>{busy ? "Zapisywanie..." : "Eksportuj krytyki"}</span>
          </button>
        </div>
      </header>

      <div className="scroll-content">
        <div className="converter-grid">
          <section className="panel">
            <div className="panel-header">
              <h2>
                <WandSparkles size={16} color="var(--accent-emerald)" />
                <span>Kształt i kolory cząsteczek</span>
              </h2>
            </div>
            <div className="panel-body">
              <div className="field-group">
                <label className="field-label">Kształt</label>
                <div className="chip-row">
                  {(
                    [
                      ["star", "Gwiazdka"],
                      ["cross", "Krzyżyk"],
                      ["diamond", "Diament"],
                      ["heart", "Serce"],
                      ["spark", "Iskra"],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      className={`filter-chip ${opts.shape === id ? "active" : ""}`}
                      onClick={() => setOpts((p) => ({ ...p, shape: id }))}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 14 }}>
                <div className="field-group" style={{ marginBottom: 0 }}>
                  <label className="field-label" htmlFor="p-crit">Kolor krytyka (skok)</label>
                  <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                    <input
                      id="p-crit"
                      type="color"
                      value={opts.critHex}
                      onChange={(e) => setOpts((p) => ({ ...p, critHex: e.target.value }))}
                      style={{ width: 42, height: 34, border: "none", background: "transparent", cursor: "pointer" }}
                    />
                    <code style={{ fontSize: 12 }}>{opts.critHex}</code>
                  </div>
                </div>

                <div className="field-group" style={{ marginBottom: 0 }}>
                  <label className="field-label" htmlFor="p-ench">Kolor uderzenia z zaklęciem</label>
                  <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                    <input
                      id="p-ench"
                      type="color"
                      value={opts.enchantHex}
                      onChange={(e) => setOpts((p) => ({ ...p, enchantHex: e.target.value }))}
                      style={{ width: 42, height: 34, border: "none", background: "transparent", cursor: "pointer" }}
                    />
                    <code style={{ fontSize: 12 }}>{opts.enchantHex}</code>
                  </div>
                </div>
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="p-size">Rozmiar: {opts.size}/3</label>
                <input
                  id="p-size"
                  type="range"
                  min={1}
                  max={3}
                  step={1}
                  value={opts.size}
                  onChange={(e) => setOpts((p) => ({ ...p, size: Number(e.target.value) }))}
                />
              </div>

              <label className="toggle-card" style={{ marginBottom: 14 }}>
                <input
                  type="checkbox"
                  checked={opts.outline}
                  onChange={(e) => setOpts((p) => ({ ...p, outline: e.target.checked }))}
                />
                <div>
                  <div className="toggle-title">Wyraźny kontur</div>
                  <div className="toggle-desc">Dodaje ciemną obwódkę, żeby krytyki były widoczne na jasnym niebie.</div>
                </div>
              </label>

              <div className="field-group">
                <label className="field-label" htmlFor="p-name">Nazwa paczki</label>
                <input id="p-name" className="input" value={packName} onChange={(e) => setPackName(e.target.value)} />
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="p-ver">Wersja docelowa</label>
                <select
                  id="p-ver"
                  className="select"
                  value={targetVersionId}
                  onChange={(e) => setTargetVersionId(e.target.value)}
                >
                  {versions.map((v) => (
                    <option key={v.id} value={v.id}>
                      MC {v.label} (fmt {v.packFormat})
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </section>

          <section className="panel">
            <div className="panel-header">
              <h2>Podgląd efektów</h2>
            </div>
            <div className="panel-body">
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
                <div style={{ textAlign: "center" }}>
                  <div className="spotlight-stage" style={{ height: 180 }}>
                    {preview ? <img src={preview.critDataUrl} alt="Critical Hit" /> : null}
                  </div>
                  <div style={{ fontWeight: 600, fontSize: 13 }}>Krytyk (uderzenie ze skoku)</div>
                  <div style={{ fontSize: 11, color: "var(--text-muted)" }}>critical_hit.png</div>
                </div>

                <div style={{ textAlign: "center" }}>
                  <div className="spotlight-stage" style={{ height: 180 }}>
                    {preview ? <img src={preview.enchantDataUrl} alt="Enchanted Hit" /> : null}
                  </div>
                  <div style={{ fontWeight: 600, fontSize: 13 }}>Zaklęte uderzenie</div>
                  <div style={{ fontSize: 11, color: "var(--text-muted)" }}>enchanted_hit.png</div>
                </div>
              </div>

              {result && (
                <div className="result-banner" style={{ marginTop: 16 }}>
                  <CheckCircle2 size={18} color="var(--accent-emerald)" />
                  <div>
                    <div style={{ fontWeight: 700 }}>{result.summary}</div>
                    <div style={{ fontSize: 12, color: "var(--text-secondary)", marginTop: 2 }}>
                      Zapisano {result.totalFilesWritten} plików w <code>{result.outputPath}</code>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </section>
        </div>
      </div>
    </>
  );
}
