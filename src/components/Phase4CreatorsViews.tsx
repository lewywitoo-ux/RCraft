import { useEffect, useRef, useState } from "react";
import {
  Box,
  CheckCircle2,
  Download,
  Eraser,
  FolderOpen,
  Grid3x3,
  PaintBucket,
  Paintbrush,
  Pipette,
  Redo2,
  RotateCcw,
  Save,
  Sun,
  Moon,
  Trash2,
  Undo2,
  Upload,
  User,
} from "lucide-react";
import {
  exportCustomTexture,
  exportOutline,
  exportSkinPng,
  pickSaveOutput,
  pickSkinSavePath,
  revealInExplorer,
} from "../api";
import { Skin3DViewer } from "./Skin3DViewer";
import type {
  CreatorExportResult,
  ExportFormat,
  McVersion,
  OutlineOptions,
} from "../types";

interface CommonCreatorProps {
  versions: McVersion[];
  tauriMode: boolean;
  onToast: (kind: "success" | "error", text: string) => void;
}

// =========================================================================
// 1. KREATOR OBRYSU BLOKÓW (Core Shaders 1.17+)
// =========================================================================

const OUTLINE_PRESETS = [
  { label: "Złoto RCraft", hex: "#d99b52", rainbow: false },
  { label: "Biały PvP", hex: "#ffffff", rainbow: false },
  { label: "Cyjan Neon", hex: "#4fd1c5", rainbow: false },
  { label: "Karmazyn", hex: "#ef4444", rainbow: false },
  { label: "Tęcza RGB", hex: "#ff8844", rainbow: true },
];

export function OutlineView({ versions, tauriMode, onToast }: CommonCreatorProps) {
  const [packName, setPackName] = useState("RCraft Obrys");
  const [targetVersionId, setTargetVersionId] = useState("1.21");
  const [exportFormat, setExportFormat] = useState<ExportFormat>("zip");
  const [colorHex, setColorHex] = useState("#d99b52");
  const [rainbow, setRainbow] = useState(false);
  const [lineWidth, setLineWidth] = useState(2.5);
  const [opacityPct, setOpacityPct] = useState(100);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<CreatorExportResult | null>(null);

  const handleExport = async () => {
    if (!tauriMode) {
      onToast("error", "Eksport działa w aplikacji desktopowej RCraft.");
      return;
    }
    const safeName = (packName || "RCraft-Obrys").replace(/[^\w\-ąćęłńóśźżĄĆĘŁŃÓŚŹŻ ]+/g, "_");
    const out = await pickSaveOutput(safeName, exportFormat);
    if (!out) return;
    setBusy(true);
    try {
      const options: OutlineOptions = { colorHex, rainbow, lineWidth, opacityPct };
      const res = await exportOutline(options, targetVersionId, packName, out, exportFormat);
      setResult(res);
      onToast("success", res.summary);
    } catch (err) {
      onToast("error", `Błąd eksportu obrysu: ${String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const selectedVer = versions.find((v) => v.id === targetVersionId);
  const shaderWarn =
    selectedVer && selectedVer.packFormat >= 55
      ? "Uwaga: Minecraft 1.21.5+ zmienił format shaderów (UBO) — zalecana wersja docelowa to 1.17–1.21.4."
      : selectedVer && selectedVer.packFormat < 7
        ? "Uwaga: core shaders działają dopiero od Minecrafta 1.17+."
        : null;

  return (
    <>
      <header className="topbar">
        <div className="topbar-title">
          <h1>Kreator Obrysu Bloków</h1>
          <p>Core shader <code>rendertype_lines</code> (1.17–1.21.4) z kolorem, grubością i trybem RGB</p>
        </div>
        <div className="topbar-actions">
          <div className="segmented">
            <button className={exportFormat === "zip" ? "active" : ""} onClick={() => setExportFormat("zip")}>.zip</button>
            <button className={exportFormat === "directory" ? "active" : ""} onClick={() => setExportFormat("directory")}>Folder</button>
          </div>
          <button className="btn btn-primary" disabled={busy} onClick={handleExport}>
            <Download size={15} />
            <span>{busy ? "Generowanie..." : "Eksportuj obrys"}</span>
          </button>
        </div>
      </header>

      <div className="scroll-content">
        <div className="converter-grid">
          <section className="panel">
            <div className="panel-header">
              <h2>
                <Box size={16} color="var(--accent-emerald)" />
                <span>Styl linii obrysu</span>
              </h2>
            </div>
            <div className="panel-body">
              <div className="field-group">
                <label className="field-label">Szybkie presety</label>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {OUTLINE_PRESETS.map((p) => (
                    <button
                      key={p.label}
                      className="btn btn-sm"
                      onClick={() => {
                        setColorHex(p.hex);
                        setRainbow(p.rainbow);
                      }}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="ol-color">Kolor obrysu</label>
                <input id="ol-color" type="color" className="input" style={{ padding: 2, height: 38 }} value={colorHex} onChange={(e) => setColorHex(e.target.value)} disabled={rainbow} />
              </div>

              <label className="toggle-row">
                <input type="checkbox" checked={rainbow} onChange={(e) => setRainbow(e.target.checked)} />
                <span>Animowana tęcza RGB (wykorzystuje <code>GameTime</code>)</span>
              </label>

              <div className="field-group">
                <label className="field-label" htmlFor="ol-w">Grubość linii: {lineWidth.toFixed(1)} px</label>
                <input id="ol-w" type="range" min={1} max={6} step={0.5} value={lineWidth} onChange={(e) => setLineWidth(Number(e.target.value))} />
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="ol-op">Krycie: {opacityPct}%</label>
                <input id="ol-op" type="range" min={20} max={100} value={opacityPct} onChange={(e) => setOpacityPct(Number(e.target.value))} />
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="ol-name">Nazwa paczki</label>
                <input id="ol-name" className="input" value={packName} onChange={(e) => setPackName(e.target.value)} />
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="ol-ver">Wersja docelowa</label>
                <select id="ol-ver" className="select" value={targetVersionId} onChange={(e) => setTargetVersionId(e.target.value)}>
                  {versions.map((v) => (
                    <option key={v.id} value={v.id}>{v.label} (format {v.packFormat})</option>
                  ))}
                </select>
              </div>
            </div>
          </section>

          <section className="panel">
            <div className="panel-header">
              <h2><span>Podgląd obrysu bloku</span></h2>
            </div>
            <div className="panel-body" style={{ alignItems: "center", gap: 16 }}>
              <div className="hud-preview-box" style={{ width: "100%", padding: 30 }}>
                <div
                  className={rainbow ? "outline-cube rainbow" : "outline-cube"}
                  style={{
                    width: 140,
                    height: 140,
                    margin: "0 auto",
                    borderStyle: "solid",
                    borderWidth: Math.max(1, lineWidth),
                    borderColor: rainbow ? "#ff8844" : colorHex,
                    opacity: opacityPct / 100,
                    background: "rgba(92, 68, 48, 0.25)",
                    boxShadow: `0 0 18px ${rainbow ? "rgba(255,136,68,0.45)" : colorHex + "66"}`,
                    display: "grid",
                    placeItems: "center",
                    fontSize: 12,
                    color: "var(--text-muted)",
                  }}
                >
                  Blok + hitbox
                </div>
              </div>
              <div className="notice-item ok" style={{ width: "100%" }}>
                Zapisuje <code>rendertype_lines.vsh</code>, <code>.fsh</code> (oraz <code>.json</code> dla 1.17–1.21.4, żeby <code>GameTime</code> działało w trybie RGB).
              </div>
              {shaderWarn && (
                <div className="notice-item" style={{ width: "100%" }}>
                  {shaderWarn}
                </div>
              )}
              {result && (
                <div className="notice-item ok" style={{ width: "100%", display: "flex", gap: 8, alignItems: "center", justifyContent: "space-between" }}>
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

// =========================================================================
// 2. KREATOR TEXTUREPACKÓW (Interactive Pixel Art Editor 16×16 / 32×32)
// =========================================================================

const PALETTE = [
  "#f6efe6", "#d99b52", "#c77738", "#7d4f2d", "#3b2618", "#18100c",
  "#4fd1c5", "#60a5fa", "#a78bfa", "#f472b6", "#ef4444", "#84cc16",
];

function createEmptyGrid(size: number): string[] {
  return Array(size * size).fill("");
}

function seedSwordGrid(size: number): string[] {
  const g = createEmptyGrid(size);
  const put = (x: number, y: number, c: string) => {
    if (x >= 0 && x < size && y >= 0 && y < size) g[y * size + x] = c;
  };
  const scale = size / 16;
  const setScaled = (x: number, y: number, c: string) => {
    for (let dy = 0; dy < scale; dy++) {
      for (let dx = 0; dx < scale; dx++) {
        put(x * scale + dx, y * scale + dy, c);
      }
    }
  };
  for (let i = 4; i <= 12; i++) {
    setScaled(i, 15 - i, "#4fd1c5");
    setScaled(i + 1, 15 - i, "#a7f3ec");
    setScaled(i, 14 - i, "#1d6f6a");
  }
  setScaled(3, 11, "#d99b52");
  setScaled(4, 10, "#d99b52");
  setScaled(5, 12, "#d99b52");
  setScaled(6, 13, "#d99b52");
  setScaled(2, 13, "#7d4f2d");
  setScaled(3, 12, "#7d4f2d");
  setScaled(1, 14, "#3b2618");
  return g;
}

function resampleGridNearest(src: string[], oldSize: number, newSize: number): string[] {
  const next = createEmptyGrid(newSize);
  for (let y = 0; y < newSize; y++) {
    const sy = Math.min(oldSize - 1, Math.floor((y * oldSize) / newSize));
    for (let x = 0; x < newSize; x++) {
      const sx = Math.min(oldSize - 1, Math.floor((x * oldSize) / newSize));
      next[y * newSize + x] = src[sy * oldSize + sx];
    }
  }
  return next;
}

function floodFillGrid(src: string[], size: number, startIdx: number, fillColor: string): string[] {
  const target = src[startIdx];
  if (target === fillColor) return src;
  const next = [...src];
  const stack = [startIdx];
  const visited = new Uint8Array(size * size);
  while (stack.length > 0) {
    const idx = stack.pop()!;
    if (visited[idx]) continue;
    visited[idx] = 1;
    if (next[idx] !== target) continue;
    next[idx] = fillColor;
    const x = idx % size;
    const y = Math.floor(idx / size);
    if (x > 0) stack.push(idx - 1);
    if (x + 1 < size) stack.push(idx + 1);
    if (y > 0) stack.push(idx - size);
    if (y + 1 < size) stack.push(idx + size);
  }
  return next;
}

function shiftColorBrightness(hex: string, factor: number): string {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return hex;
  const r = Math.min(255, Math.max(0, Math.round(parseInt(clean.slice(0, 2), 16) * factor)));
  const g = Math.min(255, Math.max(0, Math.round(parseInt(clean.slice(2, 4), 16) * factor)));
  const b = Math.min(255, Math.max(0, Math.round(parseInt(clean.slice(4, 6), 16) * factor)));
  return `#${r.toString(16).padStart(2, "0")}${g.toString(16).padStart(2, "0")}${b.toString(16).padStart(2, "0")}`;
}

export function TextureEditorView({ versions, tauriMode, onToast }: CommonCreatorProps) {
  const [packName, setPackName] = useState("RCraft Edytor");
  const [targetVersionId, setTargetVersionId] = useState("1.21");
  const [exportFormat, setExportFormat] = useState<ExportFormat>("zip");
  const [category, setCategory] = useState<"item" | "block">("item");
  const [assetName, setAssetName] = useState("diamond_sword");
  const [gridSize, setGridSize] = useState<16 | 32>(16);
  const [grid, setGrid] = useState<string[]>(() => seedSwordGrid(16));
  const [color, setColor] = useState("#d99b52");
  const [tool, setTool] = useState<"brush" | "eraser" | "fill" | "eyedropper">("brush");
  const [mirrorX, setMirrorX] = useState(false);
  const [mirrorY, setMirrorY] = useState(false);
  const [showGrid, setShowGrid] = useState(true);
  const [drawing, setDrawing] = useState(false);
  const [history, setHistory] = useState<{ size: 16 | 32; grid: string[] }[]>([]);
  const [future, setFuture] = useState<{ size: 16 | 32; grid: string[] }[]>([]);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<CreatorExportResult | null>(null);
  const [miniPreviewUrl, setMiniPreviewUrl] = useState<string>("");
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const pushHistory = (snapshotSize: 16 | 32, snapshotGrid: string[]) => {
    setHistory((prev) => [...prev.slice(-29), { size: snapshotSize, grid: snapshotGrid }]);
    setFuture([]);
  };

  const handleUndo = () => {
    setHistory((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setFuture((f) => [{ size: gridSize, grid }, ...f.slice(0, 29)]);
      setGridSize(last.size);
      setGrid(last.grid);
      return prev.slice(0, -1);
    });
  };

  const handleRedo = () => {
    setFuture((prev) => {
      if (prev.length === 0) return prev;
      const next = prev[0];
      setHistory((h) => [...h.slice(-29), { size: gridSize, grid }]);
      setGridSize(next.size);
      setGrid(next.grid);
      return prev.slice(1);
    });
  };

  // Global mouseup prevents sticky brush when releasing outside the canvas
  useEffect(() => {
    const stopDrawing = () => setDrawing(false);
    window.addEventListener("mouseup", stopDrawing);
    return () => window.removeEventListener("mouseup", stopDrawing);
  }, []);

  // Input-safe Ctrl+Z / Ctrl+Y shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) {
          handleRedo();
        } else {
          handleUndo();
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const gridToPngBase64 = (src = grid, size = gridSize): string => {
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    if (!ctx) return "";
    ctx.clearRect(0, 0, size, size);
    for (let i = 0; i < src.length; i++) {
      const c = src[i];
      if (!c) continue;
      ctx.fillStyle = c;
      ctx.fillRect(i % size, Math.floor(i / size), 1, 1);
    }
    return canvas.toDataURL("image/png");
  };

  useEffect(() => {
    setMiniPreviewUrl(gridToPngBase64(grid, gridSize));
  }, [grid, gridSize]);

  const paintCell = (idx: number) => {
    if (tool === "eyedropper") {
      const picked = grid[idx];
      if (picked) {
        setColor(picked);
        setTool("brush");
      }
      return;
    }
    if (tool === "fill") {
      setGrid((prev) => floodFillGrid(prev, gridSize, idx, color));
      return;
    }
    const x = idx % gridSize;
    const y = Math.floor(idx / gridSize);
    setGrid((prev) => {
      const next = [...prev];
      const val = tool === "eraser" ? "" : color;
      const mx = gridSize - 1 - x;
      const my = gridSize - 1 - y;
      next[y * gridSize + x] = val;
      if (mirrorX) next[y * gridSize + mx] = val;
      if (mirrorY) next[my * gridSize + x] = val;
      if (mirrorX && mirrorY) next[my * gridSize + mx] = val;
      return next;
    });
  };

  const handleResizeGrid = (nextSize: 16 | 32) => {
    if (nextSize === gridSize) return;
    pushHistory(gridSize, grid);
    setGrid(resampleGridNearest(grid, gridSize, nextSize));
    setGridSize(nextSize);
  };

  const handleImportPng = (file: File) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = gridSize;
      canvas.height = gridSize;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.imageSmoothingEnabled = false;
        ctx.clearRect(0, 0, gridSize, gridSize);
        ctx.drawImage(img, 0, 0, gridSize, gridSize);
        const data = ctx.getImageData(0, 0, gridSize, gridSize).data;
        const next: string[] = [];
        for (let i = 0; i < gridSize * gridSize; i++) {
          const r = data[i * 4];
          const g = data[i * 4 + 1];
          const b = data[i * 4 + 2];
          const a = data[i * 4 + 3];
          next.push(
            a < 20
              ? ""
              : `#${r.toString(16).padStart(2, "0")}${g.toString(16).padStart(2, "0")}${b.toString(16).padStart(2, "0")}`
          );
        }
        pushHistory(gridSize, grid);
        setGrid(next);
        onToast("success", `Wczytano ${file.name} na płótno ${gridSize}×${gridSize}.`);
      }
      URL.revokeObjectURL(url);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      onToast("error", "Nie udało się odczytać pliku PNG.");
    };
    img.src = url;
  };

  const handleExportPngDirect = () => {
    const a = document.createElement("a");
    a.href = gridToPngBase64();
    a.download = `${assetName || "tekstura"}.png`;
    a.click();
    onToast("success", `Pobrano ${assetName || "tekstura"}.png`);
  };

  const handleExport = async () => {
    if (!tauriMode) {
      onToast("error", "Eksport działa w aplikacji desktopowej RCraft.");
      return;
    }
    const safeName = (packName || "RCraft-Tekstura").replace(/[^\w\-ąćęłńóśźżĄĆĘŁŃÓŚŹŻ ]+/g, "_");
    const out = await pickSaveOutput(safeName, exportFormat);
    if (!out) return;
    setBusy(true);
    try {
      const b64 = gridToPngBase64();
      const res = await exportCustomTexture(b64, category, assetName, targetVersionId, packName, out, exportFormat);
      setResult(res);
      onToast("success", res.summary);
    } catch (err) {
      onToast("error", `Błąd eksportu tekstury: ${String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <header className="topbar">
        <div className="topbar-title">
          <h1>Edytor Tekstur (Pixel Art)</h1>
          <p>Pędzel, wiadro, lustro X/Y, cofanie/ponawianie (<code>Ctrl+Z/Y</code>) i eksport paczki lub PNG</p>
        </div>
        <div className="topbar-actions">
          <button className="btn" onClick={handleExportPngDirect}>
            <Save size={15} />
            <span>Pobierz PNG</span>
          </button>
          <div className="segmented">
            <button className={exportFormat === "zip" ? "active" : ""} onClick={() => setExportFormat("zip")}>.zip</button>
            <button className={exportFormat === "directory" ? "active" : ""} onClick={() => setExportFormat("directory")}>Folder</button>
          </div>
          <button className="btn btn-primary" disabled={busy} onClick={handleExport}>
            <Download size={15} />
            <span>{busy ? "Zapisywanie..." : "Eksportuj paczkę"}</span>
          </button>
        </div>
      </header>

      <div className="scroll-content">
        <div className="converter-grid" style={{ gridTemplateColumns: "minmax(0, 1.35fr) minmax(290px, 0.85fr)" }}>
          <section className="panel">
            <div className="panel-header">
              <h2>
                <Paintbrush size={16} color="var(--accent-emerald)" />
                <span>Płótno ({gridSize}×{gridSize})</span>
              </h2>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                <button className={`btn btn-sm ${tool === "brush" ? "btn-primary" : ""}`} onClick={() => setTool("brush")} title="Pędzel">
                  <Paintbrush size={13} />
                </button>
                <button className={`btn btn-sm ${tool === "fill" ? "btn-primary" : ""}`} onClick={() => setTool("fill")} title="Wiadro (wypełnienie)">
                  <PaintBucket size={13} />
                </button>
                <button className={`btn btn-sm ${tool === "eraser" ? "btn-primary" : ""}`} onClick={() => setTool("eraser")} title="Gumka">
                  <Eraser size={13} />
                </button>
                <button className={`btn btn-sm ${tool === "eyedropper" ? "btn-primary" : ""}`} onClick={() => setTool("eyedropper")} title="Pipeta">
                  <Pipette size={13} />
                </button>
                <button className={`btn btn-sm ${mirrorX ? "btn-primary" : ""}`} onClick={() => setMirrorX((m) => !m)} title="Symetria pozioma">LX</button>
                <button className={`btn btn-sm ${mirrorY ? "btn-primary" : ""}`} onClick={() => setMirrorY((m) => !m)} title="Symetria pionowa">LY</button>
                <button className={`btn btn-sm ${showGrid ? "btn-primary" : ""}`} onClick={() => setShowGrid((g) => !g)} title="Siatka pikseli">
                  <Grid3x3 size={13} />
                </button>
                <button className="btn btn-sm" onClick={handleUndo} disabled={history.length === 0} title="Cofnij (Ctrl+Z)">
                  <Undo2 size={13} />
                </button>
                <button className="btn btn-sm" onClick={handleRedo} disabled={future.length === 0} title="Ponów (Ctrl+Y)">
                  <Redo2 size={13} />
                </button>
                <button className="btn btn-sm" onClick={() => fileInputRef.current?.click()} title="Wczytaj PNG">
                  <Upload size={13} />
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/webp,image/jpeg"
                  style={{ display: "none" }}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleImportPng(f);
                    e.target.value = "";
                  }}
                />
                <button className="btn btn-sm" onClick={() => { pushHistory(gridSize, grid); setGrid(seedSwordGrid(gridSize)); }} title="Przykład miecza">
                  <RotateCcw size={13} />
                </button>
                <button className="btn btn-sm" onClick={() => { pushHistory(gridSize, grid); setGrid(createEmptyGrid(gridSize)); }} title="Wyczyść">
                  <Trash2 size={13} />
                </button>
              </div>
            </div>
            <div className="panel-body" style={{ alignItems: "center" }}>
              <div
                className={`pixel-grid ${showGrid ? "" : "no-grid"}`}
                style={{
                  gridTemplateColumns: `repeat(${gridSize}, 1fr)`,
                  width: gridSize === 16 ? "min(392px, 100%)" : "min(416px, 100%)",
                  aspectRatio: "1 / 1",
                }}
              >
                {grid.map((c, idx) => (
                  <div
                    key={idx}
                    className="pixel-cell"
                    style={{ background: c || "transparent" }}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      if (tool !== "eyedropper") {
                        pushHistory(gridSize, grid);
                        if (tool !== "fill") setDrawing(true);
                      }
                      paintCell(idx);
                    }}
                    onMouseEnter={() => {
                      if (drawing && (tool === "brush" || tool === "eraser")) paintCell(idx);
                    }}
                  />
                ))}
              </div>
            </div>
          </section>

          <section className="panel">
            <div className="panel-header">
              <h2><span>Paleta, podgląd i eksport</span></h2>
            </div>
            <div className="panel-body">
              <div className="field-group">
                <label className="field-label">Aktywny kolor i cieniowanie</label>
                <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                  <input type="color" className="input" style={{ width: 52, padding: 2, height: 34 }} value={color} onChange={(e) => { setColor(e.target.value); setTool("brush"); }} />
                  <button className="btn btn-sm" onClick={() => setColor(shiftColorBrightness(color, 1.18))} title="Rozjaśnij kolor">
                    <Sun size={13} />
                  </button>
                  <button className="btn btn-sm" onClick={() => setColor(shiftColorBrightness(color, 0.82))} title="Przyciemnij kolor">
                    <Moon size={13} />
                  </button>
                  <code style={{ fontSize: 11, color: "var(--text-muted)", marginLeft: "auto" }}>{color}</code>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(6, 1fr)", gap: 5, marginTop: 8 }}>
                  {PALETTE.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => { setColor(hex); setTool("brush"); }}
                      style={{
                        height: 24,
                        borderRadius: 4,
                        background: hex,
                        border: color === hex && tool === "brush" ? "2px solid #fff" : "1px solid var(--line-strong)",
                        cursor: "pointer",
                      }}
                    />
                  ))}
                </div>
              </div>

              {miniPreviewUrl && (
                <div className="field-group">
                  <label className="field-label">Podgląd w grze (1× / 3× / 5×)</label>
                  <div className="hud-preview-box" style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 18, padding: 12 }}>
                    <img src={miniPreviewUrl} alt="1x" style={{ width: 16, height: 16, imageRendering: "pixelated" }} />
                    <img src={miniPreviewUrl} alt="3x" style={{ width: 48, height: 48, imageRendering: "pixelated" }} />
                    <img src={miniPreviewUrl} alt="5x" style={{ width: 80, height: 80, imageRendering: "pixelated" }} />
                  </div>
                </div>
              )}

              <div className="field-group">
                <label className="field-label">Rozdzielczość (zachowuje rysunek)</label>
                <div className="segmented">
                  <button className={gridSize === 16 ? "active" : ""} onClick={() => handleResizeGrid(16)}>16×16</button>
                  <button className={gridSize === 32 ? "active" : ""} onClick={() => handleResizeGrid(32)}>32×32</button>
                </div>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "110px 1fr", gap: 10 }}>
                <div className="field-group">
                  <label className="field-label" htmlFor="tx-cat">Typ</label>
                  <select id="tx-cat" className="select" value={category} onChange={(e) => setCategory(e.target.value as "item" | "block")}>
                    <option value="item">Item</option>
                    <option value="block">Block</option>
                  </select>
                </div>
                <div className="field-group">
                  <label className="field-label" htmlFor="tx-name">Nazwa pliku</label>
                  <input id="tx-name" className="input" value={assetName} onChange={(e) => setAssetName(e.target.value)} />
                </div>
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="tx-pname">Nazwa paczki</label>
                <input id="tx-pname" className="input" value={packName} onChange={(e) => setPackName(e.target.value)} />
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="tx-ver">Wersja docelowa</label>
                <select id="tx-ver" className="select" value={targetVersionId} onChange={(e) => setTargetVersionId(e.target.value)}>
                  {versions.map((v) => (
                    <option key={v.id} value={v.id}>{v.label} (format {v.packFormat})</option>
                  ))}
                </select>
              </div>

              {result && (
                <div className="notice-item ok" style={{ display: "flex", gap: 8, alignItems: "center", justifyContent: "space-between" }}>
                  <span style={{ display: "flex", gap: 8, alignItems: "center" }}>
                    <CheckCircle2 size={15} />
                    <span>{result.summary}</span>
                  </span>
                  <button className="btn btn-sm" onClick={() => revealInExplorer(result.outputPath)}>
                    <FolderOpen size={13} />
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

// =========================================================================
// 3. KREATOR SKINÓW 3D (64×64 Minecraft Skin Generator + Interactive 3D Viewer)
// =========================================================================

interface SkinColors {
  skin: string;
  hair: string;
  eyes: string;
  shirt: string;
  pants: string;
  shoes: string;
  accent: string;
}

const SKIN_PRESETS: Record<string, { label: string; colors: SkinColors }> = {
  walnut: {
    label: "Rycerz Dębu",
    colors: { skin: "#f0c8a0", hair: "#4a2f1d", eyes: "#2a1b12", shirt: "#8c5b32", pants: "#2f241d", shoes: "#1a130f", accent: "#d99b52" },
  },
  crimson: {
    label: "Karmazynowy PvP",
    colors: { skin: "#f1ccb0", hair: "#1c181a", eyes: "#ff4f5e", shirt: "#9e2432", pants: "#262028", shoes: "#141016", accent: "#f5b041" },
  },
  arctic: {
    label: "Arktyczny Mag",
    colors: { skin: "#f4d8c4", hair: "#d8e6f5", eyes: "#38bdf8", shirt: "#2b4f7c", pants: "#1c2838", shoes: "#0f1722", accent: "#7dd3fc" },
  },
  shadow: {
    label: "Cień",
    colors: { skin: "#d9b79c", hair: "#141218", eyes: "#a78bfa", shirt: "#282336", pants: "#171421", shoes: "#0d0b14", accent: "#c084fc" },
  },
};

function renderSkinCanvas(canvas: HTMLCanvasElement, c: SkinColors, slim: boolean) {
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.clearRect(0, 0, 64, 64);

  const fillBox = (x: number, y: number, w: number, h: number, color: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  };

  // Head base (8x8x8)
  fillBox(8, 0, 8, 8, c.hair);
  fillBox(16, 0, 8, 8, c.skin);
  fillBox(0, 8, 32, 8, c.skin);
  fillBox(0, 8, 8, 3, c.hair);
  fillBox(8, 8, 8, 2, c.hair);
  fillBox(16, 8, 16, 5, c.hair);
  // Back of head hair coverage
  fillBox(24, 8, 8, 7, c.hair);
  // Eyes
  fillBox(9, 12, 2, 1, "#ffffff");
  fillBox(10, 12, 1, 1, c.eyes);
  fillBox(13, 12, 2, 1, "#ffffff");
  fillBox(13, 12, 1, 1, c.eyes);
  // Headband accent around head
  fillBox(0, 10, 32, 1, c.accent);

  // Body (8x12x4)
  fillBox(16, 20, 24, 12, c.shirt);
  fillBox(20, 16, 8, 4, c.shirt);
  fillBox(28, 16, 8, 4, c.pants);
  fillBox(16, 29, 24, 2, c.accent);

  // Right Leg
  fillBox(0, 20, 16, 12, c.pants);
  fillBox(4, 16, 4, 4, c.pants);
  fillBox(0, 29, 16, 3, c.shoes);
  fillBox(8, 16, 4, 4, c.shoes);

  // Left Leg
  fillBox(16, 52, 16, 12, c.pants);
  fillBox(20, 48, 4, 4, c.pants);
  fillBox(16, 61, 16, 3, c.shoes);
  fillBox(24, 48, 4, 4, c.shoes);

  // Arms
  const aw = slim ? 3 : 4;
  fillBox(40, 20, aw * 2 + 8, 12, c.shirt);
  fillBox(44, 16, aw, 4, c.shirt);
  fillBox(40, 29, aw * 2 + 8, 3, c.skin);
  fillBox(44 + aw, 16, aw, 4, c.skin);

  fillBox(32, 52, aw * 2 + 8, 12, c.shirt);
  fillBox(36, 48, aw, 4, c.shirt);
  fillBox(32, 61, aw * 2 + 8, 3, c.skin);
  fillBox(36 + aw, 48, aw, 4, c.skin);
}

export function SkinEditorView({ tauriMode, onToast }: CommonCreatorProps) {
  const [colors, setColors] = useState<SkinColors>(SKIN_PRESETS.walnut.colors);
  const [slim, setSlim] = useState(false);
  const [skinName, setSkinName] = useState("rcraft-skin");
  const [importedSkinUrl, setImportedSkinUrl] = useState<string | null>(null);
  const [liveSkinUrl, setLiveSkinUrl] = useState<string>("");
  const [result, setResult] = useState<CreatorExportResult | null>(null);
  const textureCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const importRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const tex = textureCanvasRef.current;
    if (!tex) return;
    if (importedSkinUrl) {
      setLiveSkinUrl(importedSkinUrl);
      const img = new Image();
      img.onload = () => {
        const ctx = tex.getContext("2d");
        if (!ctx) return;
        tex.width = 64;
        tex.height = 64;
        ctx.clearRect(0, 0, 64, 64);
        ctx.drawImage(img, 0, 0, 64, 64);
      };
      img.src = importedSkinUrl;
      return;
    }
    renderSkinCanvas(tex, colors, slim);
    setLiveSkinUrl(tex.toDataURL("image/png"));
  }, [colors, slim, importedSkinUrl]);

  const handleImportSkin = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setImportedSkinUrl(reader.result);
        onToast("success", `Wczytano skin ${file.name} do podglądu 3D.`);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleExport = async () => {
    if (!tauriMode) {
      onToast("error", "Eksport działa w aplikacji desktopowej RCraft.");
      return;
    }
    const out = await pickSkinSavePath(skinName || "rcraft-skin");
    if (!out || !textureCanvasRef.current) return;
    try {
      const b64 = importedSkinUrl ?? textureCanvasRef.current.toDataURL("image/png");
      const res = await exportSkinPng(b64, out);
      setResult(res);
      onToast("success", res.summary);
    } catch (err) {
      onToast("error", `Błąd zapisu skina: ${String(err)}`);
    }
  };

  return (
    <>
      <header className="topbar">
        <div className="topbar-title">
          <h1>Kreator Skinów 3D</h1>
          <p>Interaktywny podgląd 3D (obracanie 360° + animacja chodu), import PNG i eksport 64×64</p>
        </div>
        <div className="topbar-actions">
          <button className="btn" onClick={() => importRef.current?.click()}>
            <Upload size={15} />
            <span>Wczytaj skin.png</span>
          </button>
          <input
            ref={importRef}
            type="file"
            accept="image/png"
            style={{ display: "none" }}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleImportSkin(f);
              e.target.value = "";
            }}
          />
          <button className="btn btn-primary" onClick={handleExport}>
            <Save size={15} />
            <span>Zapisz skin.png</span>
          </button>
        </div>
      </header>

      <div className="scroll-content">
        <div className="converter-grid">
          <section className="panel">
            <div className="panel-header">
              <h2>
                <User size={16} color="var(--accent-emerald)" />
                <span>Kolory i model</span>
              </h2>
            </div>
            <div className="panel-body">
              <div className="field-group">
                <label className="field-label">Gotowy preset</label>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {Object.entries(SKIN_PRESETS).map(([key, p]) => (
                    <button
                      key={key}
                      className="btn btn-sm"
                      onClick={() => {
                        setImportedSkinUrl(null);
                        setColors(p.colors);
                      }}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              {importedSkinUrl && (
                <div className="notice-item" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                  <span>Podglądasz wczytany plik PNG. Wybierz preset, aby wrócić do edycji kolorów.</span>
                  <button className="btn btn-sm" onClick={() => setImportedSkinUrl(null)}>Resetuj</button>
                </div>
              )}

              <div className="field-group">
                <label className="field-label">Typ ramion</label>
                <div className="segmented">
                  <button className={!slim ? "active" : ""} onClick={() => setSlim(false)}>Klasyczny (4px)</button>
                  <button className={slim ? "active" : ""} onClick={() => setSlim(true)}>Slim (3px)</button>
                </div>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                {([
                  ["skin", "Skóra"],
                  ["hair", "Włosy"],
                  ["eyes", "Oczy"],
                  ["shirt", "Koszulka / Zbroja"],
                  ["pants", "Spodnie"],
                  ["shoes", "Buty"],
                  ["accent", "Akcent / Opaska"],
                ] as const).map(([key, label]) => (
                  <div className="field-group" key={key}>
                    <label className="field-label">{label}</label>
                    <input
                      type="color"
                      className="input"
                      style={{ padding: 2, height: 34 }}
                      value={colors[key]}
                      disabled={Boolean(importedSkinUrl)}
                      onChange={(e) => setColors((prev) => ({ ...prev, [key]: e.target.value }))}
                    />
                  </div>
                ))}
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="sk-name">Nazwa pliku</label>
                <input id="sk-name" className="input" value={skinName} onChange={(e) => setSkinName(e.target.value)} />
              </div>
            </div>
          </section>

          <section className="panel">
            <div className="panel-header">
              <h2><span>Podgląd 3D postaci</span></h2>
              <span className="mini-tag">Przeciągnij myszką</span>
            </div>
            <div className="panel-body" style={{ alignItems: "center", gap: 14 }}>
              <Skin3DViewer skinDataUrl={liveSkinUrl} slim={slim} />

              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <span className="field-label">Tekstura UV 64×64:</span>
                <canvas
                  ref={textureCanvasRef}
                  width={64}
                  height={64}
                  style={{
                    width: 84,
                    height: 84,
                    imageRendering: "pixelated",
                    border: "1px solid var(--line-strong)",
                    borderRadius: 6,
                    background: "repeating-conic-gradient(#2a1f18 0% 25%, #1d1510 0% 50%) 0 0 / 12px 12px",
                  }}
                />
              </div>

              {result && (
                <div className="notice-item ok" style={{ width: "100%", display: "flex", gap: 8, alignItems: "center", justifyContent: "space-between" }}>
                  <span style={{ display: "flex", gap: 8, alignItems: "center" }}>
                    <CheckCircle2 size={15} />
                    <span>{result.summary}</span>
                  </span>
                  <button className="btn btn-sm" onClick={() => revealInExplorer(result.outputPath)}>
                    <FolderOpen size={13} />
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
