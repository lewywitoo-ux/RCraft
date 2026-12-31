import { useEffect, useState } from "react";
import { CheckCircle2, Download, FolderOpen, Monitor, Shield } from "lucide-react";
import {
  exportArmor,
  exportLoading,
  pickSaveOutput,
  previewArmor,
  previewLoading,
  revealInExplorer,
} from "../api";
import type {
  ArmorOptions,
  ArmorPreviewResult,
  CreatorExportResult,
  ExportFormat,
  LoadingOptions,
  McVersion,
} from "../types";

interface CommonCreatorProps {
  versions: McVersion[];
  tauriMode: boolean;
  onToast: (kind: "success" | "error", text: string) => void;
}

const MATERIAL_DEFAULTS: Record<
  ArmorOptions["material"],
  { label: string; primary: string; trim: string }
> = {
  diamond: { label: "Diamentowa", primary: "#4fd1c5", trim: "#ebb26b" },
  netherite: { label: "Netherytowa", primary: "#4a4245", trim: "#d99b52" },
  iron: { label: "Żelazna", primary: "#d8dee4", trim: "#9aa5b1" },
  gold: { label: "Złota", primary: "#f5c542", trim: "#fff1a8" },
};

export function ArmorView({ versions, tauriMode, onToast }: CommonCreatorProps) {
  const [packName, setPackName] = useState("RCraft Zbroja");
  const [targetVersionId, setTargetVersionId] = useState("1.21");
  const [exportFormat, setExportFormat] = useState<ExportFormat>("zip");
  const [material, setMaterial] = useState<ArmorOptions["material"]>("diamond");
  const [primaryHex, setPrimaryHex] = useState("#4fd1c5");
  const [trimHex, setTrimHex] = useState("#ebb26b");
  const [outline, setOutline] = useState(true);
  const [preview, setPreview] = useState<ArmorPreviewResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<CreatorExportResult | null>(null);

  const options: ArmorOptions = { material, primaryHex, trimHex, outline };

  useEffect(() => {
    if (!tauriMode) return;
    let cancelled = false;
    const t = window.setTimeout(() => {
      previewArmor(options)
        .then((res) => {
          if (!cancelled) setPreview(res);
        })
        .catch((err) => {
          if (!cancelled) onToast("error", `Błąd podglądu zbroi: ${String(err)}`);
        });
    }, 60);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [tauriMode, material, primaryHex, trimHex, outline]);

  const handleMaterialChange = (next: ArmorOptions["material"]) => {
    setMaterial(next);
    setPrimaryHex(MATERIAL_DEFAULTS[next].primary);
    setTrimHex(MATERIAL_DEFAULTS[next].trim);
  };

  const handleExport = async () => {
    if (!tauriMode) {
      onToast("error", "Eksport działa w aplikacji desktopowej RCraft.");
      return;
    }
    const safeName = (packName || "RCraft-Zbroja").replace(/[^\w\-ąćęłńóśźżĄĆĘŁŃÓŚŹŻ ]+/g, "_");
    const out = await pickSaveOutput(safeName, exportFormat);
    if (!out) return;
    setBusy(true);
    try {
      const res = await exportArmor(options, targetVersionId, packName, out, exportFormat);
      setResult(res);
      onToast("success", res.summary);
    } catch (err) {
      onToast("error", `Błąd eksportu zbroi: ${String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <header className="topbar">
        <div className="topbar-title">
          <h1>Kreator Zbroi</h1>
          <p>Ikony w ekwipunku oraz warstwy na postaci pod 1.8–1.21.1 i 1.21.2–26.1+</p>
        </div>
        <div className="topbar-actions">
          <div className="segmented">
            <button className={exportFormat === "zip" ? "active" : ""} onClick={() => setExportFormat("zip")}>
              .zip
            </button>
            <button className={exportFormat === "directory" ? "active" : ""} onClick={() => setExportFormat("directory")}>
              Folder
            </button>
          </div>
          <button className="btn btn-primary" disabled={busy} onClick={handleExport}>
            <Download size={15} />
            <span>{busy ? "Generowanie..." : "Eksportuj zbroję"}</span>
          </button>
        </div>
      </header>

      <div className="scroll-content">
        <div className="converter-grid">
          <section className="panel">
            <div className="panel-header">
              <h2>
                <Shield size={16} color="var(--accent-emerald)" />
                <span>Materiał i kolory</span>
              </h2>
            </div>
            <div className="panel-body">
              <div className="field-group">
                <label className="field-label" htmlFor="ar-mat">Zestaw zbroi</label>
                <select
                  id="ar-mat"
                  className="select"
                  value={material}
                  onChange={(e) => handleMaterialChange(e.target.value as ArmorOptions["material"])}
                >
                  {(Object.keys(MATERIAL_DEFAULTS) as ArmorOptions["material"][]).map((m) => (
                    <option key={m} value={m}>
                      {MATERIAL_DEFAULTS[m].label}
                    </option>
                  ))}
                </select>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <div className="field-group">
                  <label className="field-label" htmlFor="ar-main">Kolor główny</label>
                  <input
                    id="ar-main"
                    type="color"
                    className="input"
                    style={{ padding: 2, height: 38 }}
                    value={primaryHex}
                    onChange={(e) => setPrimaryHex(e.target.value)}
                  />
                </div>
                <div className="field-group">
                  <label className="field-label" htmlFor="ar-trim">Kolor zdobień</label>
                  <input
                    id="ar-trim"
                    type="color"
                    className="input"
                    style={{ padding: 2, height: 38 }}
                    value={trimHex}
                    onChange={(e) => setTrimHex(e.target.value)}
                  />
                </div>
              </div>

              <label className="toggle-row">
                <input type="checkbox" checked={outline} onChange={(e) => setOutline(e.target.checked)} />
                <span>Ciemny kontur wokół ikon (lepsza widoczność w PvP)</span>
              </label>

              <div className="field-group">
                <label className="field-label" htmlFor="ar-name">Nazwa paczki</label>
                <input id="ar-name" className="input" value={packName} onChange={(e) => setPackName(e.target.value)} />
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="ar-ver">Wersja docelowa</label>
                <select
                  id="ar-ver"
                  className="select"
                  value={targetVersionId}
                  onChange={(e) => setTargetVersionId(e.target.value)}
                >
                  {versions.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label} (format {v.packFormat})
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </section>

          <section className="panel">
            <div className="panel-header">
              <h2><span>Podgląd kompletu zbroi</span></h2>
            </div>
            <div className="panel-body" style={{ gap: 14 }}>
              {preview ? (
                <div className="armor-grid">
                  <div className="armor-piece-card">
                    <img src={preview.helmetUrl} alt="Hełm" />
                    <span className="field-label">Hełm</span>
                  </div>
                  <div className="armor-piece-card">
                    <img src={preview.chestplateUrl} alt="Napierśnik" />
                    <span className="field-label">Napierśnik</span>
                  </div>
                  <div className="armor-piece-card">
                    <img src={preview.leggingsUrl} alt="Nogawice" />
                    <span className="field-label">Nogawice</span>
                  </div>
                  <div className="armor-piece-card">
                    <img src={preview.bootsUrl} alt="Buty" />
                    <span className="field-label">Buty</span>
                  </div>
                </div>
              ) : (
                <div className="empty-state">Podgląd działa w aplikacji desktopowej RCraft.</div>
              )}

              <div className="notice-item ok">
                Dla 1.8–1.21.1 zapisuje <code>models/armor/{material}_layer_1/2.png</code>, a dla 1.21.2+ automatycznie nowy układ <code>entity/equipment/humanoid/</code>.
              </div>

              {result && (
                <div className="notice-item ok" style={{ display: "flex", gap: 8, alignItems: "center", justifyContent: "space-between", flexWrap: "wrap" }}>
                  <span style={{ display: "flex", gap: 8, alignItems: "center" }}>
                    <CheckCircle2 size={15} />
                    <span>{result.summary}</span>
                  </span>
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

export function LoadingView({ versions, tauriMode, onToast }: CommonCreatorProps) {
  const [packName, setPackName] = useState("RCraft Ekran");
  const [targetVersionId, setTargetVersionId] = useState("1.21");
  const [exportFormat, setExportFormat] = useState<ExportFormat>("zip");
  const [bgHex, setBgHex] = useState("#1c130d");
  const [barHex, setBarHex] = useState("#d99b52");
  const [outlineHex, setOutlineHex] = useState("#f6efe6");
  const [textLabel, setTextLabel] = useState("RCRAFT");
  const [includeOptifineColors, setIncludeOptifineColors] = useState(true);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<CreatorExportResult | null>(null);

  const options: LoadingOptions = {
    bgHex,
    barHex,
    outlineHex,
    textLabel,
    includeOptifineColors,
  };

  useEffect(() => {
    if (!tauriMode) return;
    let cancelled = false;
    const t = window.setTimeout(() => {
      previewLoading(options)
        .then((url) => {
          if (!cancelled) setPreviewUrl(url);
        })
        .catch((err) => {
          if (!cancelled) onToast("error", `Błąd podglądu ekranu: ${String(err)}`);
        });
    }, 80);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [tauriMode, bgHex, barHex, outlineHex, textLabel]);

  const handleExport = async () => {
    if (!tauriMode) {
      onToast("error", "Eksport działa w aplikacji desktopowej RCraft.");
      return;
    }
    const safeName = (packName || "RCraft-Ekran").replace(/[^\w\-ąćęłńóśźżĄĆĘŁŃÓŚŹŻ ]+/g, "_");
    const out = await pickSaveOutput(safeName, exportFormat);
    if (!out) return;
    setBusy(true);
    try {
      const res = await exportLoading(options, targetVersionId, packName, out, exportFormat);
      setResult(res);
      onToast("success", res.summary);
    } catch (err) {
      onToast("error", `Błąd eksportu ekranu: ${String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <header className="topbar">
        <div className="topbar-title">
          <h1>Kreator Ekranu Ładowania</h1>
          <p>Własny napis <code>mojangstudios.png</code> oraz kolory paska i tła startowego</p>
        </div>
        <div className="topbar-actions">
          <div className="segmented">
            <button className={exportFormat === "zip" ? "active" : ""} onClick={() => setExportFormat("zip")}>
              .zip
            </button>
            <button className={exportFormat === "directory" ? "active" : ""} onClick={() => setExportFormat("directory")}>
              Folder
            </button>
          </div>
          <button className="btn btn-primary" disabled={busy} onClick={handleExport}>
            <Download size={15} />
            <span>{busy ? "Generowanie..." : "Eksportuj ekran"}</span>
          </button>
        </div>
      </header>

      <div className="scroll-content">
        <div className="converter-grid">
          <section className="panel">
            <div className="panel-header">
              <h2>
                <Monitor size={16} color="var(--accent-emerald)" />
                <span>Wygląd ekranu startowego</span>
              </h2>
            </div>
            <div className="panel-body">
              <div className="field-group">
                <label className="field-label" htmlFor="ld-text">Napis na ekranie</label>
                <input
                  id="ld-text"
                  className="input"
                  maxLength={18}
                  value={textLabel}
                  onChange={(e) => setTextLabel(e.target.value)}
                  placeholder="RCRAFT"
                />
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
                <div className="field-group">
                  <label className="field-label" htmlFor="ld-bg">Tło</label>
                  <input id="ld-bg" type="color" className="input" style={{ padding: 2, height: 36 }} value={bgHex} onChange={(e) => setBgHex(e.target.value)} />
                </div>
                <div className="field-group">
                  <label className="field-label" htmlFor="ld-bar">Pasek</label>
                  <input id="ld-bar" type="color" className="input" style={{ padding: 2, height: 36 }} value={barHex} onChange={(e) => setBarHex(e.target.value)} />
                </div>
                <div className="field-group">
                  <label className="field-label" htmlFor="ld-out">Obwódka</label>
                  <input id="ld-out" type="color" className="input" style={{ padding: 2, height: 36 }} value={outlineHex} onChange={(e) => setOutlineHex(e.target.value)} />
                </div>
              </div>

              <label className="toggle-row">
                <input
                  type="checkbox"
                  checked={includeOptifineColors}
                  onChange={(e) => setIncludeOptifineColors(e.target.checked)}
                />
                <span>Dołącz kolory tła i paska (<code>optifine/color.properties</code>)</span>
              </label>

              <div className="field-group">
                <label className="field-label" htmlFor="ld-name">Nazwa paczki</label>
                <input id="ld-name" className="input" value={packName} onChange={(e) => setPackName(e.target.value)} />
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="ld-ver">Wersja docelowa</label>
                <select
                  id="ld-ver"
                  className="select"
                  value={targetVersionId}
                  onChange={(e) => setTargetVersionId(e.target.value)}
                >
                  {versions.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label} (format {v.packFormat})
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </section>

          <section className="panel">
            <div className="panel-header">
              <h2><span>Podgląd ekranu ładowania</span></h2>
            </div>
            <div className="panel-body" style={{ gap: 14 }}>
              {previewUrl ? (
                <img
                  src={previewUrl}
                  alt="Podgląd ekranu ładowania"
                  style={{
                    width: "100%",
                    height: "auto",
                    borderRadius: 10,
                    border: "1px solid var(--line-strong)",
                    imageRendering: "pixelated",
                  }}
                />
              ) : (
                <div className="empty-state">Podgląd działa w aplikacji desktopowej RCraft.</div>
              )}

              <div className="notice-item ok">
                Od 1.16+ napis trafia do <code>mojangstudios.png</code> (podzielony automatycznie na dwie połówki dla poprawnego wyśrodkowania). Dla starszych wersji zapisywany jest jako <code>mojang.png</code>. Kolory tła i paska idą przez <code>optifine/color.properties</code>.
              </div>

              {result && (
                <div className="notice-item ok" style={{ display: "flex", gap: 8, alignItems: "center", justifyContent: "space-between", flexWrap: "wrap" }}>
                  <span style={{ display: "flex", gap: 8, alignItems: "center" }}>
                    <CheckCircle2 size={15} />
                    <span>{result.summary}</span>
                  </span>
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
