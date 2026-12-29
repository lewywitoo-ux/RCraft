import { useEffect, useRef, useState } from "react";
import {
  Box,
  CheckCircle2,
  Download,
  Eraser,
  Paintbrush,
  Pipette,
  RotateCcw,
  Save,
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
} from "../api";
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
          <p>Core shader <code>rendertype_lines</code> (1.17–1.21+) z kolorem, grubością i trybem RGB</p>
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
                <div className="notice-item ok" style={{ width: "100%", display: "flex", gap: 8, alignItems: "center" }}>
                  <CheckCircle2 size={15} />
                  <span>{result.summary}</span>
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

export function TextureEditorView({ versions, tauriMode, onToast }: CommonCreatorProps) {
  const [packName, setPackName] = useState("RCraft Edytor");
  const [targetVersionId, setTargetVersionId] = useState("1.21");
  const [exportFormat, setExportFormat] = useState<ExportFormat>("zip");
  const [category, setCategory] = useState<"item" | "block">("item");
  const [assetName, setAssetName] = useState("diamond_sword");
  const [gridSize, setGridSize] = useState<16 | 32>(16);
  const [grid, setGrid] = useState<string[]>(() => seedSwordGrid(16));
  const [color, setColor] = useState("#d99b52");
  const [tool, setTool] = useState<"brush" | "eraser" | "eyedropper">("brush");
  const [mirrorX, setMirrorX] = useState(false);
  const [drawing, setDrawing] = useState(false);
  const [history, setHistory] = useState<string[][]>([]);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<CreatorExportResult | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const pushHistory = (snapshot: string[]) => {
    setHistory((prev) => [...prev.slice(-24), snapshot]);
  };

  const handleUndo = () => {
    setHistory((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setGrid(last);
      return prev.slice(0, -1);
    });
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        handleUndo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const paintCell = (idx: number) => {
    if (tool === "eyedropper") {
      const picked = grid[idx];
      if (picked) {
        setColor(picked);
        setTool("brush");
      }
      return;
    }
    const x = idx % gridSize;
    const y = Math.floor(idx / gridSize);
    setGrid((prev) => {
      const next = [...prev];
      const val = tool === "eraser" ? "" : color;
      next[y * gridSize + x] = val;
      if (mirrorX) {
        const mx = gridSize - 1 - x;
        next[y * gridSize + mx] = val;
      }
      return next;
    });
  };

  const handleResizeGrid = (nextSize: 16 | 32) => {
    pushHistory(grid);
    setGridSize(nextSize);
    setGrid(seedSwordGrid(nextSize));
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
          if (a < 20) {
            next.push("");
          } else {
            next.push(
              `#${r.toString(16).padStart(2, "0")}${g.toString(16).padStart(2, "0")}${b.toString(16).padStart(2, "0")}`
            );
          }
        }
        pushHistory(grid);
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

  const gridToPngBase64 = (): string => {
    const canvas = document.createElement("canvas");
    canvas.width = gridSize;
    canvas.height = gridSize;
    const ctx = canvas.getContext("2d");
    if (!ctx) return "";
    ctx.clearRect(0, 0, gridSize, gridSize);
    for (let i = 0; i < grid.length; i++) {
      const c = grid[i];
      if (!c) continue;
      ctx.fillStyle = c;
      ctx.fillRect(i % gridSize, Math.floor(i / gridSize), 1, 1);
    }
    return canvas.toDataURL("image/png");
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
          <p>Maluj piksel po pikselu i eksportuj gotową paczkę dla dowolnego bloku lub przedmiotu</p>
        </div>
        <div className="topbar-actions">
          <div className="segmented">
            <button className={exportFormat === "zip" ? "active" : ""} onClick={() => setExportFormat("zip")}>.zip</button>
            <button className={exportFormat === "directory" ? "active" : ""} onClick={() => setExportFormat("directory")}>Folder</button>
          </div>
          <button className="btn btn-primary" disabled={busy} onClick={handleExport}>
            <Download size={15} />
            <span>{busy ? "Zapisywanie..." : "Eksportuj teksturę"}</span>
          </button>
        </div>
      </header>

      <div className="scroll-content">
        <div className="converter-grid" style={{ gridTemplateColumns: "minmax(0, 1.35fr) minmax(280px, 0.85fr)" }}>
          <section className="panel">
            <div className="panel-header">
              <h2>
                <Paintbrush size={16} color="var(--accent-emerald)" />
                <span>Płótno ({gridSize}×{gridSize})</span>
              </h2>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                <button className={`btn btn-sm ${tool === "brush" ? "btn-primary" : ""}`} onClick={() => setTool("brush")}>Pędzel</button>
                <button className={`btn btn-sm ${tool === "eraser" ? "btn-primary" : ""}`} onClick={() => setTool("eraser")}>
                  <Eraser size={13} /> Gumka
                </button>
                <button className={`btn btn-sm ${tool === "eyedropper" ? "btn-primary" : ""}`} onClick={() => setTool("eyedropper")} title="Pobierz kolor">
                  <Pipette size={13} />
                </button>
                <button className={`btn btn-sm ${mirrorX ? "btn-primary" : ""}`} onClick={() => setMirrorX((m) => !m)}>Lustro X</button>
                <button className="btn btn-sm" onClick={handleUndo} disabled={history.length === 0} title="Cofnij (Ctrl+Z)">
                  <Undo2 size={13} />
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
                <button className="btn btn-sm" onClick={() => { pushHistory(grid); setGrid(seedSwordGrid(gridSize)); }} title="Przykład miecza">
                  <RotateCcw size={13} />
                </button>
                <button className="btn btn-sm" onClick={() => { pushHistory(grid); setGrid(createEmptyGrid(gridSize)); }} title="Wyczyść">
                  <Trash2 size={13} />
                </button>
              </div>
            </div>
            <div className="panel-body" style={{ alignItems: "center" }}>
              <div
                className="pixel-grid"
                style={{
                  gridTemplateColumns: `repeat(${gridSize}, 1fr)`,
                  width: gridSize === 16 ? 384 : 416,
                  height: gridSize === 16 ? 384 : 416,
                }}
                onMouseLeave={() => setDrawing(false)}
                onMouseUp={() => setDrawing(false)}
              >
                {grid.map((c, idx) => (
                  <div
                    key={idx}
                    className="pixel-cell"
                    style={{ background: c || "transparent" }}
                    onMouseDown={() => {
                      if (tool !== "eyedropper") {
                        pushHistory(grid);
                        setDrawing(true);
                      }
                      paintCell(idx);
                    }}
                    onMouseEnter={() => {
                      if (drawing && tool !== "eyedropper") paintCell(idx);
                    }}
                  />
                ))}
              </div>
            </div>
          </section>

          <section className="panel">
            <div className="panel-header">
              <h2><span>Paleta i eksport</span></h2>
            </div>
            <div className="panel-body">
              <div className="field-group">
                <label className="field-label">Aktywny kolor</label>
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <input type="color" className="input" style={{ width: 52, padding: 2, height: 34 }} value={color} onChange={(e) => { setColor(e.target.value); setTool("brush"); }} />
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(6, 1fr)", gap: 5, flex: 1 }}>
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
              </div>

              <div className="field-group">
                <label className="field-label">Rozdzielczość</label>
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
                <div className="notice-item ok" style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <CheckCircle2 size={15} />
                  <span>{result.summary}</span>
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
// 3. KREATOR SKINÓW (64×64 Minecraft Skin Generator & Editor)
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
    label: "Rycerz Dębu (RCraft)",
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
  // Eyes
  fillBox(9, 12, 2, 1, "#ffffff");
  fillBox(10, 12, 1, 1, c.eyes);
  fillBox(13, 12, 2, 1, "#ffffff");
  fillBox(13, 12, 1, 1, c.eyes);
  // Hair band accent
  fillBox(8, 10, 8, 1, c.accent);

  // Body (8x12x4)
  fillBox(16, 20, 24, 12, c.shirt);
  fillBox(20, 16, 8, 4, c.shirt);
  fillBox(28, 16, 8, 4, c.pants);
  fillBox(20, 29, 8, 2, c.accent);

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
  const [result, setResult] = useState<CreatorExportResult | null>(null);
  const textureCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const tex = textureCanvasRef.current;
    const prev = previewCanvasRef.current;
    if (!tex || !prev) return;
    renderSkinCanvas(tex, colors, slim);

    const ctx = prev.getContext("2d");
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, prev.width, prev.height);
    const aw = slim ? 3 : 4;
    const s = 8;
    // Draw crisp front preview scaled 8x
    ctx.drawImage(tex, 8, 8, 8, 8, 6 * s, 1 * s, 8 * s, 8 * s); // head
    ctx.drawImage(tex, 20, 20, 8, 12, 6 * s, 9 * s, 8 * s, 12 * s); // body
    ctx.drawImage(tex, 44, 20, aw, 12, (6 - aw) * s, 9 * s, aw * s, 12 * s); // right arm
    ctx.drawImage(tex, 36, 52, aw, 12, 14 * s, 9 * s, aw * s, 12 * s); // left arm
    ctx.drawImage(tex, 4, 20, 4, 12, 6 * s, 21 * s, 4 * s, 12 * s); // right leg
    ctx.drawImage(tex, 20, 52, 4, 12, 10 * s, 21 * s, 4 * s, 12 * s); // left leg
  }, [colors, slim]);

  const handleExport = async () => {
    if (!tauriMode) {
      onToast("error", "Eksport działa w aplikacji desktopowej RCraft.");
      return;
    }
    const out = await pickSkinSavePath(skinName || "rcraft-skin");
    if (!out || !textureCanvasRef.current) return;
    try {
      const b64 = textureCanvasRef.current.toDataURL("image/png");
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
          <h1>Kreator Skinów</h1>
          <p>Szybkie tworzenie gotowego skina 64×64 PNG (klasyczny 4px lub slim 3px)</p>
        </div>
        <div className="topbar-actions">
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
                    <button key={key} className="btn btn-sm" onClick={() => setColors(p.colors)}>
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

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
                  ["accent", "Akcent / Pasek"],
                ] as const).map(([key, label]) => (
                  <div className="field-group" key={key}>
                    <label className="field-label">{label}</label>
                    <input
                      type="color"
                      className="input"
                      style={{ padding: 2, height: 34 }}
                      value={colors[key]}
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
              <h2><span>Podgląd postaci</span></h2>
            </div>
            <div className="panel-body" style={{ alignItems: "center", gap: 16 }}>
              <div className="hud-preview-box" style={{ width: "100%", padding: 20 }}>
                <canvas ref={previewCanvasRef} width={160} height={272} style={{ imageRendering: "pixelated" }} />
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <span className="field-label">Tekstura 64×64:</span>
                <canvas ref={textureCanvasRef} width={64} height={64} style={{ width: 96, height: 96, imageRendering: "pixelated", border: "1px solid var(--line-strong)", borderRadius: 6 }} />
              </div>
              {result && (
                <div className="notice-item ok" style={{ width: "100%", display: "flex", gap: 8, alignItems: "center" }}>
                  <CheckCircle2 size={15} />
                  <span>{result.summary}</span>
                </div>
              )}
            </div>
          </section>
        </div>
      </div>
    </>
  );
}
