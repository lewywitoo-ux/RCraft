import { useEffect, useState } from "react";
import {
  CheckCircle2,
  Compass,
  Download,
  FolderOpen,
  Image as ImageIcon,
  LayoutGrid,
  Sparkles,
  Trash2,
} from "lucide-react";
import {
  exportGlint,
  exportGui,
  exportPainting,
  exportPanorama,
  pickImageFile,
  pickSaveOutput,
  previewGlint,
  previewGui,
  previewPainting,
  previewPanorama,
} from "../api";
import type {
  CreatorExportResult,
  ExportFormat,
  GlintOptions,
  GuiOptions,
  McVersion,
  PaintingOptions,
  PanoramaOptions,
} from "../types";

interface CommonCreatorProps {
  versions: McVersion[];
  tauriMode: boolean;
  onToast: (kind: "success" | "error", text: string) => void;
}

const PAINTING_SLOTS: { id: string; label: string; w: number; h: number }[] = [
  { id: "kebab", label: "Kebab (1×1)", w: 1, h: 1 },
  { id: "aztec", label: "Aztec (1×1)", w: 1, h: 1 },
  { id: "alban", label: "Alban (1×1)", w: 1, h: 1 },
  { id: "bomb", label: "Bomb (1×1)", w: 1, h: 1 },
  { id: "plant", label: "Plant (1×1)", w: 1, h: 1 },
  { id: "wasteland", label: "Wasteland (1×1)", w: 1, h: 1 },
  { id: "pool", label: "Pool (2×1)", w: 2, h: 1 },
  { id: "courbet", label: "Courbet (2×1)", w: 2, h: 1 },
  { id: "sea", label: "Sea (2×1)", w: 2, h: 1 },
  { id: "sunset", label: "Sunset (2×1)", w: 2, h: 1 },
  { id: "creebet", label: "Creebet (2×1)", w: 2, h: 1 },
  { id: "wanderer", label: "Wanderer (1×2)", w: 1, h: 2 },
  { id: "graham", label: "Graham (1×2)", w: 1, h: 2 },
  { id: "match", label: "Match (2×2)", w: 2, h: 2 },
  { id: "bust", label: "Bust (2×2)", w: 2, h: 2 },
  { id: "void", label: "Void (2×2)", w: 2, h: 2 },
  { id: "skull_and_roses", label: "Skull and Roses (2×2)", w: 2, h: 2 },
  { id: "wither", label: "Wither (2×2)", w: 2, h: 2 },
  { id: "fighters", label: "Fighters (4×2)", w: 4, h: 2 },
  { id: "skeleton", label: "Skeleton (4×3)", w: 4, h: 3 },
  { id: "donkey_kong", label: "Donkey Kong (4×3)", w: 4, h: 3 },
  { id: "pointer", label: "Pointer (4×4)", w: 4, h: 4 },
  { id: "pigscene", label: "Pigscene (4×4)", w: 4, h: 4 },
  { id: "burning_skull", label: "Burning Skull (4×4)", w: 4, h: 4 },
];

export function PaintingsView({ versions, tauriMode, onToast }: CommonCreatorProps) {
  const [packName, setPackName] = useState("RCraft Obraz");
  const [targetVersionId, setTargetVersionId] = useState("1.21");
  const [exportFormat, setExportFormat] = useState<ExportFormat>("zip");
  const [slotId, setSlotId] = useState("fighters");
  const [imagePath, setImagePath] = useState("");
  const [pxPerBlock, setPxPerBlock] = useState(32);
  const [pixelate, setPixelate] = useState(false);
  const [frameBorder, setFrameBorder] = useState(true);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<CreatorExportResult | null>(null);

  const slot = PAINTING_SLOTS.find((s) => s.id === slotId) ?? PAINTING_SLOTS[0];
  const options: PaintingOptions = {
    imagePath,
    paintingId: slot.id,
    blocksW: slot.w,
    blocksH: slot.h,
    pxPerBlock,
    pixelate,
    frameBorder,
  };

  useEffect(() => {
    if (!tauriMode || !imagePath) {
      setPreviewUrl(null);
      return;
    }
    let cancelled = false;
    previewPainting(options)
      .then((url) => {
        if (!cancelled) setPreviewUrl(url);
      })
      .catch((err) => {
        if (!cancelled) onToast("error", `Błąd podglądu obrazu: ${String(err)}`);
      });
    return () => {
      cancelled = true;
    };
  }, [tauriMode, imagePath, slotId, pxPerBlock, pixelate, frameBorder]);

  const handlePick = async () => {
    if (!tauriMode) {
      onToast("error", "Wybór pliku działa w aplikacji desktopowej RCraft.");
      return;
    }
    const p = await pickImageFile();
    if (p) setImagePath(p);
  };

  const handleExport = async () => {
    if (!tauriMode || !imagePath) {
      onToast("error", "Najpierw wybierz grafikę obrazu.");
      return;
    }
    const safeName = (packName || "RCraft-Obraz").replace(/[^\w\-ąćęłńóśźżĄĆĘŁŃÓŚŹŻ ]+/g, "_");
    const out = await pickSaveOutput(safeName, exportFormat);
    if (!out) return;
    setBusy(true);
    try {
      const res = await exportPainting(options, targetVersionId, packName, out, exportFormat);
      setResult(res);
      onToast("success", res.summary);
    } catch (err) {
      onToast("error", `Błąd eksportu obrazu: ${String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <header className="topbar">
        <div className="topbar-title">
          <h1>Kreator Obrazów</h1>
          <p>Własne grafiki na ściany w dokładnych proporcjach bloków Minecrafta</p>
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
          <button className="btn btn-primary" disabled={busy || !imagePath} onClick={handleExport}>
            <Download size={15} />
            <span>{busy ? "Zapisywanie..." : "Eksportuj obraz"}</span>
          </button>
        </div>
      </header>

      <div className="scroll-content">
        <div className="converter-grid">
          <section className="panel">
            <div className="panel-header">
              <h2>
                <ImageIcon size={16} color="var(--accent-emerald)" />
                <span>Ustawienia obrazu</span>
              </h2>
            </div>
            <div className="panel-body">
              <div className="field-group">
                <label className="field-label">Plik graficzny (PNG, JPG, WEBP)</label>
                <button className="btn" onClick={handlePick} style={{ justifyContent: "flex-start" }}>
                  <FolderOpen size={15} />
                  <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {imagePath ? imagePath.split(/[\\/]/).pop() : "Wybierz grafikę z dysku"}
                  </span>
                </button>
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="pt-slot">Obraz do podmiany</label>
                <select id="pt-slot" className="select" value={slotId} onChange={(e) => setSlotId(e.target.value)}>
                  {PAINTING_SLOTS.map((s) => (
                    <option key={s.id} value={s.id}>{s.label}</option>
                  ))}
                </select>
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="pt-ppb">Rozdzielczość (pikseli na blok)</label>
                <select
                  id="pt-ppb"
                  className="select"
                  value={pxPerBlock}
                  onChange={(e) => setPxPerBlock(Number(e.target.value))}
                >
                  <option value={16}>16 px (klasyczny pixel art)</option>
                  <option value={32}>32 px (wyraźniejszy HD)</option>
                  <option value={64}>64 px (wysoka ostrość)</option>
                </select>
              </div>

              <label className="toggle-row">
                <input type="checkbox" checked={pixelate} onChange={(e) => setPixelate(e.target.checked)} />
                <span>Styl pixel art (przeskaluj przez 16 px/blok)</span>
              </label>

              <label className="toggle-row">
                <input type="checkbox" checked={frameBorder} onChange={(e) => setFrameBorder(e.target.checked)} />
                <span>Drewniana ramka wokół obrazu</span>
              </label>

              <div className="field-group">
                <label className="field-label" htmlFor="pt-name">Nazwa paczki</label>
                <input id="pt-name" className="input" value={packName} onChange={(e) => setPackName(e.target.value)} />
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="pt-ver">Wersja docelowa</label>
                <select
                  id="pt-ver"
                  className="select"
                  value={targetVersionId}
                  onChange={(e) => setTargetVersionId(e.target.value)}
                >
                  {versions.map((v) => (
                    <option key={v.id} value={v.id}>{v.label} (format {v.packFormat})</option>
                  ))}
                </select>
              </div>
            </div>
          </section>

          <section className="panel">
            <div className="panel-header">
              <h2>
                <span>Podgląd na ścianie ({slot.w}×{slot.h} bl.)</span>
              </h2>
            </div>
            <div className="panel-body" style={{ alignItems: "center", justifyContent: "center", minHeight: 320 }}>
              {previewUrl ? (
                <img
                  src={previewUrl}
                  alt={slot.label}
                  className="pixel-preview"
                  style={{
                    maxWidth: "100%",
                    maxHeight: 320,
                    width: "auto",
                    height: "auto",
                    imageRendering: pixelate ? "pixelated" : "auto",
                    border: "1px solid var(--line-strong)",
                    borderRadius: 6,
                  }}
                />
              ) : (
                <div className="empty-state">
                  <ImageIcon size={32} style={{ opacity: 0.4 }} />
                  <div>Wybierz grafikę z dysku, aby zobaczyć podgląd obrazu {slot.label}.</div>
                </div>
              )}

              <div className="notice-list" style={{ width: "100%" }}>
                <div className="notice-item ok">
                  Rozmiar wynikowy: <strong>{slot.w * pxPerBlock}×{slot.h * pxPerBlock} px</strong> →{" "}
                  <code>textures/painting/{slot.id}.png</code>
                </div>
                {result && (
                  <div className="notice-item ok" style={{ display: "flex", gap: 8, alignItems: "center" }}>
                    <CheckCircle2 size={15} />
                    <span>{result.summary}</span>
                  </div>
                )}
              </div>
            </div>
          </section>
        </div>
      </div>
    </>
  );
}

export function PanoramaView({ versions, tauriMode, onToast }: CommonCreatorProps) {
  const [packName, setPackName] = useState("RCraft Panorama");
  const [targetVersionId, setTargetVersionId] = useState("1.21");
  const [exportFormat, setExportFormat] = useState<ExportFormat>("zip");
  const [imagePath, setImagePath] = useState<string | null>(null);
  const [preset, setPreset] = useState<PanoramaOptions["preset"]>("warm_oak");
  const [faceSize, setFaceSize] = useState(512);
  const [blurSigma, setBlurSigma] = useState(0);
  const [brightness, setBrightness] = useState(1.0);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<CreatorExportResult | null>(null);

  const options: PanoramaOptions = { imagePath, preset, faceSize, blurSigma, brightness };

  useEffect(() => {
    if (!tauriMode) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      previewPanorama(options)
        .then((url) => {
          if (!cancelled) setPreviewUrl(url);
        })
        .catch((err) => {
          if (!cancelled) onToast("error", `Błąd podglądu panoramy: ${String(err)}`);
        });
    }, 120);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [tauriMode, imagePath, preset, blurSigma, brightness]);

  const handlePick = async () => {
    if (!tauriMode) return;
    const p = await pickImageFile();
    if (p) setImagePath(p);
  };

  const handleExport = async () => {
    if (!tauriMode) {
      onToast("error", "Eksport działa w aplikacji desktopowej RCraft.");
      return;
    }
    const safeName = (packName || "RCraft-Panorama").replace(/[^\w\-ąćęłńóśźżĄĆĘŁŃÓŚŹŻ ]+/g, "_");
    const out = await pickSaveOutput(safeName, exportFormat);
    if (!out) return;
    setBusy(true);
    try {
      const res = await exportPanorama(options, targetVersionId, packName, out, exportFormat);
      setResult(res);
      onToast("success", res.summary);
    } catch (err) {
      onToast("error", `Błąd eksportu panoramy: ${String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <header className="topbar">
        <div className="topbar-title">
          <h1>Kreator Tła Menu (Panorama)</h1>
          <p>6 ścian obracającego się tła menu głównego z własnego zdjęcia albo gotowego nieba</p>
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
            <span>{busy ? "Generowanie..." : "Eksportuj panoramę"}</span>
          </button>
        </div>
      </header>

      <div className="scroll-content">
        <div className="converter-grid">
          <section className="panel">
            <div className="panel-header">
              <h2>
                <Compass size={16} color="var(--accent-emerald)" />
                <span>Źródło i wygląd</span>
              </h2>
            </div>
            <div className="panel-body">
              <div className="field-group">
                <label className="field-label">Własne zdjęcie (opcjonalne, najlepiej szerokie)</label>
                <div style={{ display: "flex", gap: 8 }}>
                  <button className="btn" onClick={handlePick} style={{ flex: 1, justifyContent: "flex-start" }}>
                    <FolderOpen size={15} />
                    <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {imagePath ? imagePath.split(/[\\/]/).pop() : "Użyj gotowego motywu poniżej"}
                    </span>
                  </button>
                  {imagePath && (
                    <button className="btn btn-icon" title="Usuń zdjęcie" onClick={() => setImagePath(null)}>
                      <Trash2 size={15} />
                    </button>
                  )}
                </div>
              </div>

              {!imagePath && (
                <div className="field-group">
                  <label className="field-label" htmlFor="pan-preset">Gotowy motyw nieba</label>
                  <select
                    id="pan-preset"
                    className="select"
                    value={preset}
                    onChange={(e) => setPreset(e.target.value as PanoramaOptions["preset"])}
                  >
                    <option value="warm_oak">Ciepły zachód (Dąb i Mosiądz)</option>
                    <option value="midnight">Nocne niebo (Głęboki Granat)</option>
                    <option value="crimson_nether">Szkarłatny Nether</option>
                    <option value="end_void">Otchłań Endu</option>
                  </select>
                </div>
              )}

              <div className="field-group">
                <label className="field-label" htmlFor="pan-size">Rozdzielczość każdej ściany</label>
                <select
                  id="pan-size"
                  className="select"
                  value={faceSize}
                  onChange={(e) => setFaceSize(Number(e.target.value))}
                >
                  <option value={256}>256×256 px (lekka)</option>
                  <option value={512}>512×512 px (zalecana)</option>
                  <option value={1024}>1024×1024 px (ostra HD)</option>
                </select>
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="pan-blur">Rozmycie tła: {blurSigma.toFixed(1)}</label>
                <input
                  id="pan-blur"
                  type="range"
                  min={0}
                  max={5}
                  step={0.5}
                  value={blurSigma}
                  onChange={(e) => setBlurSigma(Number(e.target.value))}
                />
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="pan-bright">Jasność: {Math.round(brightness * 100)}%</label>
                <input
                  id="pan-bright"
                  type="range"
                  min={0.5}
                  max={1.5}
                  step={0.05}
                  value={brightness}
                  onChange={(e) => setBrightness(Number(e.target.value))}
                />
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="pan-name">Nazwa paczki</label>
                <input id="pan-name" className="input" value={packName} onChange={(e) => setPackName(e.target.value)} />
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="pan-ver">Wersja docelowa</label>
                <select
                  id="pan-ver"
                  className="select"
                  value={targetVersionId}
                  onChange={(e) => setTargetVersionId(e.target.value)}
                >
                  {versions.map((v) => (
                    <option key={v.id} value={v.id}>{v.label} (format {v.packFormat})</option>
                  ))}
                </select>
              </div>
            </div>
          </section>

          <section className="panel">
            <div className="panel-header">
              <h2><span>Podgląd paska 360° (ściany 0–3)</span></h2>
            </div>
            <div className="panel-body" style={{ gap: 14 }}>
              {previewUrl ? (
                <img
                  src={previewUrl}
                  alt="Podgląd panoramy"
                  style={{
                    width: "100%",
                    height: "auto",
                    borderRadius: 8,
                    border: "1px solid var(--line-strong)",
                    display: "block",
                  }}
                />
              ) : (
                <div className="empty-state">Podgląd działa w aplikacji desktopowej RCraft.</div>
              )}

              <div className="notice-list">
                <div className="notice-item ok">
                  Zapisze pliki <code>panorama_0.png</code> .. <code>panorama_5.png</code> w{" "}
                  <code>textures/gui/title/background/</code> (góra i dół dobierane automatycznie pod kolor nieba).
                </div>
                {result && (
                  <div className="notice-item ok" style={{ display: "flex", gap: 8, alignItems: "center" }}>
                    <CheckCircle2 size={15} />
                    <span>{result.summary}</span>
                  </div>
                )}
              </div>
            </div>
          </section>
        </div>
      </div>
    </>
  );
}

export function GuiView({ versions, tauriMode, onToast }: CommonCreatorProps) {
  const [packName, setPackName] = useState("RCraft GUI");
  const [targetVersionId, setTargetVersionId] = useState("1.21");
  const [exportFormat, setExportFormat] = useState<ExportFormat>("zip");
  const [imagePath, setImagePath] = useState<string | null>(null);
  const [accentHex, setAccentHex] = useState("#d99b52");
  const [bgHex, setBgHex] = useState("#211711");
  const [opacityPct, setOpacityPct] = useState(88);
  const [dimPct, setDimPct] = useState(32);
  const [includeInventory, setIncludeInventory] = useState(true);
  const [includeChest, setIncludeChest] = useState(true);
  const [includeCrafting, setIncludeCrafting] = useState(true);
  const [includeFurnace, setIncludeFurnace] = useState(true);
  const [previewContainer, setPreviewContainer] = useState<"inventory" | "chest" | "crafting" | "furnace">("inventory");
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<CreatorExportResult | null>(null);

  const options: GuiOptions = {
    imagePath,
    accentHex,
    bgHex,
    opacityPct,
    dimPct,
    includeInventory,
    includeChest,
    includeCrafting,
    includeFurnace,
  };

  useEffect(() => {
    if (!tauriMode) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      previewGui(options, previewContainer)
        .then((url) => {
          if (!cancelled) setPreviewUrl(url);
        })
        .catch((err) => {
          if (!cancelled) onToast("error", `Błąd podglądu GUI: ${String(err)}`);
        });
    }, 100);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [tauriMode, imagePath, accentHex, bgHex, opacityPct, dimPct, previewContainer]);

  const handlePick = async () => {
    if (!tauriMode) return;
    const p = await pickImageFile();
    if (p) setImagePath(p);
  };

  const handleExport = async () => {
    if (!tauriMode) {
      onToast("error", "Eksport działa w aplikacji desktopowej RCraft.");
      return;
    }
    const safeName = (packName || "RCraft-GUI").replace(/[^\w\-ąćęłńóśźżĄĆĘŁŃÓŚŹŻ ]+/g, "_");
    const out = await pickSaveOutput(safeName, exportFormat);
    if (!out) return;
    setBusy(true);
    try {
      const res = await exportGui(options, targetVersionId, packName, out, exportFormat);
      setResult(res);
      onToast("success", res.summary);
    } catch (err) {
      onToast("error", `Błąd eksportu GUI: ${String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <header className="topbar">
        <div className="topbar-title">
          <h1>Kreator GUI</h1>
          <p>Własne okna ekwipunku, skrzyni, stołu rzemieślniczego i piecyka</p>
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
            <span>{busy ? "Generowanie..." : "Eksportuj GUI"}</span>
          </button>
        </div>
      </header>

      <div className="scroll-content">
        <div className="converter-grid">
          <section className="panel">
            <div className="panel-header">
              <h2>
                <LayoutGrid size={16} color="var(--accent-emerald)" />
                <span>Wygląd i kontenery</span>
              </h2>
            </div>
            <div className="panel-body">
              <div className="field-group">
                <label className="field-label">Tło obrazkowe (opcjonalne)</label>
                <div style={{ display: "flex", gap: 8 }}>
                  <button className="btn" onClick={handlePick} style={{ flex: 1, justifyContent: "flex-start" }}>
                    <FolderOpen size={15} />
                    <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {imagePath ? imagePath.split(/[\\/]/).pop() : "Wybierz obrazek pod sloty"}
                    </span>
                  </button>
                  {imagePath && (
                    <button className="btn btn-icon" title="Usuń tło" onClick={() => setImagePath(null)}>
                      <Trash2 size={15} />
                    </button>
                  )}
                </div>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <div className="field-group">
                  <label className="field-label" htmlFor="gui-accent">Kolor ramek slotów</label>
                  <input
                    id="gui-accent"
                    type="color"
                    className="input"
                    style={{ padding: 2, height: 36 }}
                    value={accentHex}
                    onChange={(e) => setAccentHex(e.target.value)}
                  />
                </div>
                <div className="field-group">
                  <label className="field-label" htmlFor="gui-bg">Kolor bazy tła</label>
                  <input
                    id="gui-bg"
                    type="color"
                    className="input"
                    style={{ padding: 2, height: 36 }}
                    value={bgHex}
                    onChange={(e) => setBgHex(e.target.value)}
                  />
                </div>
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="gui-op">Krycie panelu: {opacityPct}%</label>
                <input
                  id="gui-op"
                  type="range"
                  min={20}
                  max={100}
                  value={opacityPct}
                  onChange={(e) => setOpacityPct(Number(e.target.value))}
                />
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="gui-dim">Przyciemnienie tła: {dimPct}%</label>
                <input
                  id="gui-dim"
                  type="range"
                  min={0}
                  max={80}
                  value={dimPct}
                  onChange={(e) => setDimPct(Number(e.target.value))}
                />
              </div>

              <label className="toggle-row">
                <input type="checkbox" checked={includeInventory} onChange={(e) => setIncludeInventory(e.target.checked)} />
                <span>Ekwipunek gracza (<code>inventory.png</code>)</span>
              </label>
              <label className="toggle-row">
                <input type="checkbox" checked={includeChest} onChange={(e) => setIncludeChest(e.target.checked)} />
                <span>Skrzynia (<code>generic_54.png</code>)</span>
              </label>
              <label className="toggle-row">
                <input type="checkbox" checked={includeCrafting} onChange={(e) => setIncludeCrafting(e.target.checked)} />
                <span>Stół rzemieślniczy (<code>crafting_table.png</code>)</span>
              </label>
              <label className="toggle-row">
                <input type="checkbox" checked={includeFurnace} onChange={(e) => setIncludeFurnace(e.target.checked)} />
                <span>Piecyk (<code>furnace.png</code>)</span>
              </label>

              <div className="field-group">
                <label className="field-label" htmlFor="gui-name">Nazwa paczki</label>
                <input id="gui-name" className="input" value={packName} onChange={(e) => setPackName(e.target.value)} />
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="gui-ver">Wersja docelowa</label>
                <select
                  id="gui-ver"
                  className="select"
                  value={targetVersionId}
                  onChange={(e) => setTargetVersionId(e.target.value)}
                >
                  {versions.map((v) => (
                    <option key={v.id} value={v.id}>{v.label} (format {v.packFormat})</option>
                  ))}
                </select>
              </div>
            </div>
          </section>

          <section className="panel">
            <div className="panel-header">
              <h2><span>Podgląd okna (skala 2×)</span></h2>
              <div className="gui-tab-row">
                {(
                  [
                    ["inventory", "Ekwipunek"],
                    ["chest", "Skrzynia"],
                    ["crafting", "Stół"],
                    ["furnace", "Piecyk"],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    className={`btn btn-sm ${previewContainer === id ? "btn-primary" : ""}`}
                    onClick={() => setPreviewContainer(id)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <div className="panel-body" style={{ alignItems: "center", gap: 14 }}>
              {previewUrl ? (
                <img
                  src={previewUrl}
                  alt="Podgląd ekwipunku GUI"
                  style={{
                    maxWidth: "100%",
                    height: "auto",
                    imageRendering: "pixelated",
                    borderRadius: 6,
                    border: "1px solid var(--line-strong)",
                  }}
                />
              ) : (
                <div className="empty-state">Podgląd działa w aplikacji desktopowej RCraft.</div>
              )}

              <div className="notice-list" style={{ width: "100%" }}>
                <div className="notice-item ok">
                  Standardowy układ UV <code>256×256</code> pasuje bez przeróbek do wersji od 1.8 po 26.1+.
                </div>
                {result && (
                  <div className="notice-item ok" style={{ display: "flex", gap: 8, alignItems: "center" }}>
                    <CheckCircle2 size={15} />
                    <span>{result.summary}</span>
                  </div>
                )}
              </div>
            </div>
          </section>
        </div>
      </div>
    </>
  );
}

export function GlintsView({ versions, tauriMode, onToast }: CommonCreatorProps) {
  const [packName, setPackName] = useState("RCraft Glint");
  const [targetVersionId, setTargetVersionId] = useState("1.21");
  const [exportFormat, setExportFormat] = useState<ExportFormat>("zip");
  const [pattern, setPattern] = useState<GlintOptions["pattern"]>("diagonal");
  const [primaryHex, setPrimaryHex] = useState("#d67aff");
  const [secondaryHex, setSecondaryHex] = useState("#60c6ff");
  const [intensityPct, setIntensityPct] = useState(85);
  const [resolution, setResolution] = useState(128);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<CreatorExportResult | null>(null);

  const options: GlintOptions = { pattern, primaryHex, secondaryHex, intensityPct, resolution };

  useEffect(() => {
    if (!tauriMode) return;
    let cancelled = false;
    previewGlint(options)
      .then((url) => {
        if (!cancelled) setPreviewUrl(url);
      })
      .catch((err) => {
        if (!cancelled) onToast("error", `Błąd podglądu glintu: ${String(err)}`);
      });
    return () => {
      cancelled = true;
    };
  }, [tauriMode, pattern, primaryHex, secondaryHex, intensityPct]);

  const handleExport = async () => {
    if (!tauriMode) {
      onToast("error", "Eksport działa w aplikacji desktopowej RCraft.");
      return;
    }
    const safeName = (packName || "RCraft-Glint").replace(/[^\w\-ąćęłńóśźżĄĆĘŁŃÓŚŹŻ ]+/g, "_");
    const out = await pickSaveOutput(safeName, exportFormat);
    if (!out) return;
    setBusy(true);
    try {
      const res = await exportGlint(options, targetVersionId, packName, out, exportFormat);
      setResult(res);
      onToast("success", res.summary);
    } catch (err) {
      onToast("error", `Błąd eksportu glintu: ${String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <header className="topbar">
        <div className="topbar-title">
          <h1>Kreator Glintów</h1>
          <p>Bezszwowy połysk zaklęć dla przedmiotów i zbroi (1.8–1.19.3 oraz 1.19.4–26.1+)</p>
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
            <span>{busy ? "Generowanie..." : "Eksportuj glint"}</span>
          </button>
        </div>
      </header>

      <div className="scroll-content">
        <div className="converter-grid">
          <section className="panel">
            <div className="panel-header">
              <h2>
                <Sparkles size={16} color="var(--accent-emerald)" />
                <span>Wzór i kolory połysku</span>
              </h2>
            </div>
            <div className="panel-body">
              <div className="field-group">
                <label className="field-label" htmlFor="gl-pat">Wzór</label>
                <select
                  id="gl-pat"
                  className="select"
                  value={pattern}
                  onChange={(e) => setPattern(e.target.value as GlintOptions["pattern"])}
                >
                  <option value="diagonal">Klasyczne pasy ukośne</option>
                  <option value="double">Krzyżowe diamentowe</option>
                  <option value="wave">Falujące wstęgi</option>
                  <option value="sparkle">Iskry i błyski</option>
                  <option value="plasma">Plazma PvP</option>
                </select>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <div className="field-group">
                  <label className="field-label" htmlFor="gl-c1">Kolor 1</label>
                  <input
                    id="gl-c1"
                    type="color"
                    className="input"
                    style={{ padding: 2, height: 36 }}
                    value={primaryHex}
                    onChange={(e) => setPrimaryHex(e.target.value)}
                  />
                </div>
                <div className="field-group">
                  <label className="field-label" htmlFor="gl-c2">Kolor 2</label>
                  <input
                    id="gl-c2"
                    type="color"
                    className="input"
                    style={{ padding: 2, height: 36 }}
                    value={secondaryHex}
                    onChange={(e) => setSecondaryHex(e.target.value)}
                  />
                </div>
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="gl-int">Intensywność połysku: {intensityPct}%</label>
                <input
                  id="gl-int"
                  type="range"
                  min={25}
                  max={100}
                  value={intensityPct}
                  onChange={(e) => setIntensityPct(Number(e.target.value))}
                />
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="gl-res">Rozdzielczość tekstury</label>
                <select
                  id="gl-res"
                  className="select"
                  value={resolution}
                  onChange={(e) => setResolution(Number(e.target.value))}
                >
                  <option value={64}>64×64 px (lekka)</option>
                  <option value={128}>128×128 px (standard)</option>
                  <option value={256}>256×256 px (gładka HD)</option>
                </select>
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="gl-name">Nazwa paczki</label>
                <input id="gl-name" className="input" value={packName} onChange={(e) => setPackName(e.target.value)} />
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="gl-ver">Wersja docelowa</label>
                <select
                  id="gl-ver"
                  className="select"
                  value={targetVersionId}
                  onChange={(e) => setTargetVersionId(e.target.value)}
                >
                  {versions.map((v) => (
                    <option key={v.id} value={v.id}>{v.label} (format {v.packFormat})</option>
                  ))}
                </select>
              </div>
            </div>
          </section>

          <section className="panel">
            <div className="panel-header">
              <h2><span>Podgląd kafelka bezszwowego</span></h2>
            </div>
            <div className="panel-body" style={{ alignItems: "center", gap: 14 }}>
              {previewUrl ? (
                <div
                  style={{
                    width: 240,
                    height: 240,
                    borderRadius: 12,
                    border: "1px solid var(--line-strong)",
                    backgroundImage: `url(${previewUrl})`,
                    backgroundSize: "120px 120px",
                    backgroundRepeat: "repeat",
                  }}
                />
              ) : (
                <div className="empty-state">Podgląd działa w aplikacji desktopowej RCraft.</div>
              )}

              <div className="notice-list" style={{ width: "100%" }}>
                <div className="notice-item ok">
                  Dla 1.19.4+ zapisuje oba pliki: <code>enchanted_glint_item.png</code> oraz{" "}
                  <code>enchanted_glint_entity.png</code>; dla 1.8–1.19.3 wspólny{" "}
                  <code>enchanted_item_glint.png</code>.
                </div>
                {result && (
                  <div className="notice-item ok" style={{ display: "flex", gap: 8, alignItems: "center" }}>
                    <CheckCircle2 size={15} />
                    <span>{result.summary}</span>
                  </div>
                )}
              </div>
            </div>
          </section>
        </div>
      </div>
    </>
  );
}
