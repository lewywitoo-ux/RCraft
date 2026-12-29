import { useEffect, useState } from "react";
import {
  CheckCircle2,
  Disc3,
  Download,
  Film,
  FolderOpen,
  Heart,
  Sun,
  Type,
} from "lucide-react";
import {
  checkFfmpeg,
  exportAnimation,
  exportDisc,
  exportFont,
  exportHud,
  exportSky,
  pickAudioFile,
  pickGifFile,
  pickSaveOutput,
  previewAnimation,
  previewDiscIcon,
  previewFont,
  previewHud,
  previewSky,
} from "../api";
import type {
  AnimationOptions,
  AnimationPreviewResult,
  CreatorExportResult,
  DiscOptions,
  ExportFormat,
  FontOptions,
  HudOptions,
  HudPreviewResult,
  McVersion,
  SkyOptions,
} from "../types";

interface CommonCreatorProps {
  versions: McVersion[];
  tauriMode: boolean;
  onToast: (kind: "success" | "error", text: string) => void;
}

const DISC_IDS = [
  "pigstep",
  "otherside",
  "relic",
  "creator",
  "cat",
  "blocks",
  "chirp",
  "far",
  "mall",
  "mellohi",
  "stal",
  "strad",
  "ward",
  "wait",
];

export function HudView({ versions, tauriMode, onToast }: CommonCreatorProps) {
  const [packName, setPackName] = useState("RCraft HUD");
  const [targetVersionId, setTargetVersionId] = useState("1.21");
  const [exportFormat, setExportFormat] = useState<ExportFormat>("zip");
  const [crosshairStyle, setCrosshairStyle] = useState<HudOptions["crosshairStyle"]>("cross");
  const [crosshairHex, setCrosshairHex] = useState("#ffffff");
  const [heartHex, setHeartHex] = useState("#e63e3e");
  const [xpHex, setXpHex] = useState("#d99b52");
  const [outline, setOutline] = useState(true);
  const [preview, setPreview] = useState<HudPreviewResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<CreatorExportResult | null>(null);

  const options: HudOptions = { crosshairStyle, crosshairHex, heartHex, xpHex, outline };

  useEffect(() => {
    if (!tauriMode) return;
    let cancelled = false;
    previewHud(options)
      .then((res) => {
        if (!cancelled) setPreview(res);
      })
      .catch((err) => {
        if (!cancelled) onToast("error", `Błąd podglądu HUD: ${String(err)}`);
      });
    return () => {
      cancelled = true;
    };
  }, [tauriMode, crosshairStyle, crosshairHex, heartHex, xpHex, outline]);

  const handleExport = async () => {
    if (!tauriMode) {
      onToast("error", "Eksport działa w aplikacji desktopowej RCraft.");
      return;
    }
    const safeName = (packName || "RCraft-HUD").replace(/[^\w\-ąćęłńóśźżĄĆĘŁŃÓŚŹŻ ]+/g, "_");
    const out = await pickSaveOutput(safeName, exportFormat);
    if (!out) return;
    setBusy(true);
    try {
      const res = await exportHud(options, targetVersionId, packName, out, exportFormat);
      setResult(res);
      onToast("success", res.summary);
    } catch (err) {
      onToast("error", `Błąd eksportu HUD: ${String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <header className="topbar">
        <div className="topbar-title">
          <h1>Kreator HUD</h1>
          <p>Celownik, serca i pasek XP pod 1.8–1.20.1 (atlas) i 1.20.2–26.1+ (sprite'y)</p>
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
            <span>{busy ? "Generowanie..." : "Eksportuj HUD"}</span>
          </button>
        </div>
      </header>

      <div className="scroll-content">
        <div className="converter-grid">
          <section className="panel">
            <div className="panel-header">
              <h2>
                <Heart size={16} color="var(--accent-emerald)" />
                <span>Wygląd HUD</span>
              </h2>
            </div>
            <div className="panel-body">
              <div className="field-group">
                <label className="field-label" htmlFor="hud-style">Styl celownika</label>
                <select
                  id="hud-style"
                  className="select"
                  value={crosshairStyle}
                  onChange={(e) => setCrosshairStyle(e.target.value as HudOptions["crosshairStyle"])}
                >
                  <option value="cross">Krzyżyk PvP (z przerwą)</option>
                  <option value="plus">Pełny plus</option>
                  <option value="dot">Kropka</option>
                  <option value="ring">Pierścień z kropką</option>
                  <option value="x">Ukośny X</option>
                </select>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
                <div className="field-group">
                  <label className="field-label" htmlFor="hud-ch">Celownik</label>
                  <input id="hud-ch" type="color" className="input" style={{ padding: 2, height: 36 }} value={crosshairHex} onChange={(e) => setCrosshairHex(e.target.value)} />
                </div>
                <div className="field-group">
                  <label className="field-label" htmlFor="hud-ht">Serca</label>
                  <input id="hud-ht" type="color" className="input" style={{ padding: 2, height: 36 }} value={heartHex} onChange={(e) => setHeartHex(e.target.value)} />
                </div>
                <div className="field-group">
                  <label className="field-label" htmlFor="hud-xp">Pasek XP</label>
                  <input id="hud-xp" type="color" className="input" style={{ padding: 2, height: 36 }} value={xpHex} onChange={(e) => setXpHex(e.target.value)} />
                </div>
              </div>

              <label className="toggle-row">
                <input type="checkbox" checked={outline} onChange={(e) => setOutline(e.target.checked)} />
                <span>Ciemna obwódka wokół celownika</span>
              </label>

              <div className="field-group">
                <label className="field-label" htmlFor="hud-name">Nazwa paczki</label>
                <input id="hud-name" className="input" value={packName} onChange={(e) => setPackName(e.target.value)} />
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="hud-ver">Wersja docelowa</label>
                <select id="hud-ver" className="select" value={targetVersionId} onChange={(e) => setTargetVersionId(e.target.value)}>
                  {versions.map((v) => (
                    <option key={v.id} value={v.id}>{v.label} (format {v.packFormat})</option>
                  ))}
                </select>
              </div>
            </div>
          </section>

          <section className="panel">
            <div className="panel-header">
              <h2><span>Podgląd elementów HUD</span></h2>
            </div>
            <div className="panel-body" style={{ gap: 20 }}>
              {preview ? (
                <>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
                    <div className="hud-preview-box">
                      <span className="field-label">Celownik</span>
                      <img src={preview.crosshairDataUrl} alt="Celownik" style={{ width: 90, height: 90, imageRendering: "pixelated" }} />
                    </div>
                    <div className="hud-preview-box">
                      <span className="field-label">Serce</span>
                      <img src={preview.heartFullDataUrl} alt="Serce" style={{ width: 72, height: 72, imageRendering: "pixelated" }} />
                    </div>
                  </div>
                  <div className="hud-preview-box">
                    <span className="field-label">Pasek doświadczenia</span>
                    <img src={preview.xpBarDataUrl} alt="Pasek XP" style={{ width: "100%", height: 18, imageRendering: "pixelated" }} />
                  </div>
                </>
              ) : (
                <div className="empty-state">Podgląd działa w aplikacji desktopowej RCraft.</div>
              )}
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

export function AnimationsView({ versions, tauriMode, onToast }: CommonCreatorProps) {
  const [packName, setPackName] = useState("RCraft Animacja");
  const [targetVersionId, setTargetVersionId] = useState("1.21");
  const [exportFormat, setExportFormat] = useState<ExportFormat>("zip");
  const [gifPath, setGifPath] = useState("");
  const [targetCategory, setTargetCategory] = useState<"item" | "block">("item");
  const [targetName, setTargetName] = useState("diamond_sword");
  const [frameSize, setFrameSize] = useState(32);
  const [frametime, setFrametime] = useState(2);
  const [interpolate, setInterpolate] = useState(true);
  const [preview, setPreview] = useState<AnimationPreviewResult | null>(null);
  const [animIdx, setAnimIdx] = useState(0);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<CreatorExportResult | null>(null);

  const options: AnimationOptions = {
    gifPath,
    targetCategory,
    targetName,
    frameSize,
    frametime,
    interpolate,
  };

  useEffect(() => {
    if (!tauriMode || !gifPath) {
      setPreview(null);
      return;
    }
    let cancelled = false;
    previewAnimation(options)
      .then((res) => {
        if (!cancelled) {
          setPreview(res);
          setAnimIdx(0);
        }
      })
      .catch((err) => {
        if (!cancelled) onToast("error", `Błąd odczytu GIF: ${String(err)}`);
      });
    return () => {
      cancelled = true;
    };
  }, [tauriMode, gifPath, frameSize]);

  useEffect(() => {
    const frames = preview?.frameDataUrls;
    if (!frames || frames.length <= 1) return;
    const ms = Math.max(50, frametime * 50);
    const id = window.setInterval(() => {
      setAnimIdx((i) => (i + 1) % frames.length);
    }, ms);
    return () => window.clearInterval(id);
  }, [preview, frametime]);

  const handlePick = async () => {
    if (!tauriMode) return;
    const p = await pickGifFile();
    if (p) setGifPath(p);
  };

  const handleExport = async () => {
    if (!tauriMode || !gifPath) {
      onToast("error", "Najpierw wybierz plik GIF.");
      return;
    }
    const safeName = (packName || "RCraft-Animacja").replace(/[^\w\-ąćęłńóśźżĄĆĘŁŃÓŚŹŻ ]+/g, "_");
    const out = await pickSaveOutput(safeName, exportFormat);
    if (!out) return;
    setBusy(true);
    try {
      const res = await exportAnimation(options, targetVersionId, packName, out, exportFormat);
      setResult(res);
      onToast("success", res.summary);
    } catch (err) {
      onToast("error", `Błąd eksportu animacji: ${String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <header className="topbar">
        <div className="topbar-title">
          <h1>Kreator Animacji (GIF → Minecraft)</h1>
          <p>Zamienia animowany plik GIF w pasek PNG oraz plik <code>.png.mcmeta</code></p>
        </div>
        <div className="topbar-actions">
          <div className="segmented">
            <button className={exportFormat === "zip" ? "active" : ""} onClick={() => setExportFormat("zip")}>.zip</button>
            <button className={exportFormat === "directory" ? "active" : ""} onClick={() => setExportFormat("directory")}>Folder</button>
          </div>
          <button className="btn btn-primary" disabled={busy || !gifPath} onClick={handleExport}>
            <Download size={15} />
            <span>{busy ? "Przetwarzanie..." : "Eksportuj animację"}</span>
          </button>
        </div>
      </header>

      <div className="scroll-content">
        <div className="converter-grid">
          <section className="panel">
            <div className="panel-header">
              <h2>
                <Film size={16} color="var(--accent-emerald)" />
                <span>Plik GIF i cel</span>
              </h2>
            </div>
            <div className="panel-body">
              <div className="field-group">
                <label className="field-label">Plik źródłowy GIF (maks. 64 klatki)</label>
                <button className="btn" onClick={handlePick} style={{ justifyContent: "flex-start" }}>
                  <FolderOpen size={15} />
                  <span>{gifPath ? gifPath.split(/[\\/]/).pop() : "Wybierz animację .gif"}</span>
                </button>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "140px 1fr", gap: 10 }}>
                <div className="field-group">
                  <label className="field-label" htmlFor="an-cat">Typ</label>
                  <select id="an-cat" className="select" value={targetCategory} onChange={(e) => setTargetCategory(e.target.value as "item" | "block")}>
                    <option value="item">Przedmiot</option>
                    <option value="block">Blok</option>
                  </select>
                </div>
                <div className="field-group">
                  <label className="field-label" htmlFor="an-name">Nazwa pliku w grze</label>
                  <input id="an-name" className="input" value={targetName} onChange={(e) => setTargetName(e.target.value)} placeholder="diamond_sword" />
                </div>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <div className="field-group">
                  <label className="field-label" htmlFor="an-size">Rozmiar klatki</label>
                  <select id="an-size" className="select" value={frameSize} onChange={(e) => setFrameSize(Number(e.target.value))}>
                    <option value={16}>16×16 px</option>
                    <option value={32}>32×32 px</option>
                    <option value={64}>64×64 px</option>
                  </select>
                </div>
                <div className="field-group">
                  <label className="field-label" htmlFor="an-ft">Czas klatki: {frametime} tick.</label>
                  <input id="an-ft" type="range" min={1} max={20} value={frametime} onChange={(e) => setFrametime(Number(e.target.value))} />
                </div>
              </div>

              <label className="toggle-row">
                <input type="checkbox" checked={interpolate} onChange={(e) => setInterpolate(e.target.checked)} />
                <span>Płynne przejścia między klatkami (<code>interpolate: true</code>)</span>
              </label>

              <div className="field-group">
                <label className="field-label" htmlFor="an-pname">Nazwa paczki</label>
                <input id="an-pname" className="input" value={packName} onChange={(e) => setPackName(e.target.value)} />
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="an-ver">Wersja docelowa</label>
                <select id="an-ver" className="select" value={targetVersionId} onChange={(e) => setTargetVersionId(e.target.value)}>
                  {versions.map((v) => (
                    <option key={v.id} value={v.id}>{v.label} (format {v.packFormat})</option>
                  ))}
                </select>
              </div>
            </div>
          </section>

          <section className="panel">
            <div className="panel-header">
              <h2><span>Podgląd klatek</span></h2>
            </div>
            <div className="panel-body" style={{ gap: 14 }}>
              {preview ? (
                <>
                  {preview.frameDataUrls && preview.frameDataUrls.length > 0 && (
                    <div className="hud-preview-box">
                      <span className="field-label">Animacja na żywo ({frametime * 50} ms / klatka)</span>
                      <img
                        src={preview.frameDataUrls[animIdx % preview.frameDataUrls.length]}
                        alt="Podgląd animacji"
                        style={{ width: 96, height: 96, imageRendering: "pixelated" }}
                      />
                    </div>
                  )}
                  <img
                    src={preview.stripPreviewDataUrl}
                    alt="Klatki GIF"
                    style={{ width: "100%", height: "auto", imageRendering: "pixelated", borderRadius: 8, border: "1px solid var(--line-strong)" }}
                  />
                  <div className="notice-item ok">
                    Wykryto <strong>{preview.frameCount}</strong> klatek. Eksport utworzy plik{" "}
                    <code>textures/{targetCategory}/{targetName || "nazwa"}.png</code> + <code>.mcmeta</code>.
                  </div>
                </>
              ) : (
                <div className="empty-state">Wybierz plik GIF, żeby zobaczyć pasek klatek.</div>
              )}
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

export function SkyView({ versions, tauriMode, onToast }: CommonCreatorProps) {
  const [packName, setPackName] = useState("RCraft Niebo");
  const [targetVersionId, setTargetVersionId] = useState("1.21");
  const [exportFormat, setExportFormat] = useState<ExportFormat>("zip");
  const [theme, setTheme] = useState<SkyOptions["theme"]>("amber_dusk");
  const [sunHex, setSunHex] = useState("#ffce70");
  const [moonHex, setMoonHex] = useState("#bad6ff");
  const [includeOptifineSky, setIncludeOptifineSky] = useState(true);
  const [stars, setStars] = useState(true);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<CreatorExportResult | null>(null);

  const options: SkyOptions = { theme, sunHex, moonHex, includeOptifineSky, stars };

  useEffect(() => {
    if (!tauriMode) return;
    let cancelled = false;
    previewSky(options)
      .then((url) => {
        if (!cancelled) setPreviewUrl(url);
      })
      .catch((err) => {
        if (!cancelled) onToast("error", `Błąd podglądu nieba: ${String(err)}`);
      });
    return () => {
      cancelled = true;
    };
  }, [tauriMode, theme, sunHex, moonHex, stars]);

  const handleExport = async () => {
    if (!tauriMode) {
      onToast("error", "Eksport działa w aplikacji desktopowej RCraft.");
      return;
    }
    const safeName = (packName || "RCraft-Niebo").replace(/[^\w\-ąćęłńóśźżĄĆĘŁŃÓŚŹŻ ]+/g, "_");
    const out = await pickSaveOutput(safeName, exportFormat);
    if (!out) return;
    setBusy(true);
    try {
      const res = await exportSky(options, targetVersionId, packName, out, exportFormat);
      setResult(res);
      onToast("success", res.summary);
    } catch (err) {
      onToast("error", `Błąd eksportu nieba: ${String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <header className="topbar">
        <div className="topbar-title">
          <h1>Kreator Nieba</h1>
          <p>Własne słońce, fazy księżyca i pełny skybox pod OptiFine / Skyboxes</p>
        </div>
        <div className="topbar-actions">
          <div className="segmented">
            <button className={exportFormat === "zip" ? "active" : ""} onClick={() => setExportFormat("zip")}>.zip</button>
            <button className={exportFormat === "directory" ? "active" : ""} onClick={() => setExportFormat("directory")}>Folder</button>
          </div>
          <button className="btn btn-primary" disabled={busy} onClick={handleExport}>
            <Download size={15} />
            <span>{busy ? "Generowanie..." : "Eksportuj niebo"}</span>
          </button>
        </div>
      </header>

      <div className="scroll-content">
        <div className="converter-grid">
          <section className="panel">
            <div className="panel-header">
              <h2>
                <Sun size={16} color="var(--accent-emerald)" />
                <span>Motyw nieba</span>
              </h2>
            </div>
            <div className="panel-body">
              <div className="field-group">
                <label className="field-label" htmlFor="sky-theme">Motyw skyboxa</label>
                <select id="sky-theme" className="select" value={theme} onChange={(e) => setTheme(e.target.value as SkyOptions["theme"])}>
                  <option value="amber_dusk">Bursztynowy zmierzch</option>
                  <option value="nebula">Kosmiczna mgławica</option>
                  <option value="aurora">Zorza polarna</option>
                  <option value="blood_moon">Krwawy księżyc</option>
                </select>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <div className="field-group">
                  <label className="field-label" htmlFor="sky-sun">Kolor słońca</label>
                  <input id="sky-sun" type="color" className="input" style={{ padding: 2, height: 36 }} value={sunHex} onChange={(e) => setSunHex(e.target.value)} />
                </div>
                <div className="field-group">
                  <label className="field-label" htmlFor="sky-moon">Kolor księżyca</label>
                  <input id="sky-moon" type="color" className="input" style={{ padding: 2, height: 36 }} value={moonHex} onChange={(e) => setMoonHex(e.target.value)} />
                </div>
              </div>

              <label className="toggle-row">
                <input type="checkbox" checked={stars} onChange={(e) => setStars(e.target.checked)} />
                <span>Gwiezdny pył na niebie</span>
              </label>

              <label className="toggle-row">
                <input type="checkbox" checked={includeOptifineSky} onChange={(e) => setIncludeOptifineSky(e.target.checked)} />
                <span>Dołącz skybox OptiFine (<code>optifine/sky/world0/sky1.properties</code>)</span>
              </label>

              <div className="field-group">
                <label className="field-label" htmlFor="sky-name">Nazwa paczki</label>
                <input id="sky-name" className="input" value={packName} onChange={(e) => setPackName(e.target.value)} />
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="sky-ver">Wersja docelowa</label>
                <select id="sky-ver" className="select" value={targetVersionId} onChange={(e) => setTargetVersionId(e.target.value)}>
                  {versions.map((v) => (
                    <option key={v.id} value={v.id}>{v.label} (format {v.packFormat})</option>
                  ))}
                </select>
              </div>
            </div>
          </section>

          <section className="panel">
            <div className="panel-header">
              <h2><span>Podgląd nieba</span></h2>
            </div>
            <div className="panel-body" style={{ gap: 14 }}>
              {previewUrl ? (
                <img src={previewUrl} alt="Podgląd nieba" style={{ width: "100%", borderRadius: 10, border: "1px solid var(--line-strong)" }} />
              ) : (
                <div className="empty-state">Podgląd działa w aplikacji desktopowej RCraft.</div>
              )}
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

export function DiscsView({ versions, tauriMode, onToast }: CommonCreatorProps) {
  const [packName, setPackName] = useState("RCraft Płyta");
  const [targetVersionId, setTargetVersionId] = useState("1.21");
  const [exportFormat, setExportFormat] = useState<ExportFormat>("zip");
  const [audioPath, setAudioPath] = useState("");
  const [discId, setDiscId] = useState("pigstep");
  const [subtitle, setSubtitle] = useState("Własny utwór RCraft");
  const [labelHex, setLabelHex] = useState("#d99b52");
  const [discIconUrl, setDiscIconUrl] = useState<string | null>(null);
  const [ffmpegReady, setFfmpegReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<CreatorExportResult | null>(null);

  useEffect(() => {
    if (!tauriMode) return;
    checkFfmpeg().then(setFfmpegReady).catch(() => setFfmpegReady(false));
  }, [tauriMode]);

  useEffect(() => {
    if (!tauriMode) return;
    let cancelled = false;
    previewDiscIcon(labelHex)
      .then((url) => {
        if (!cancelled) setDiscIconUrl(url);
      })
      .catch(() => {
        if (!cancelled) setDiscIconUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [tauriMode, labelHex]);

  const handlePick = async () => {
    if (!tauriMode) return;
    const p = await pickAudioFile();
    if (p) setAudioPath(p);
  };

  const handleExport = async () => {
    if (!tauriMode || !audioPath) {
      onToast("error", "Najpierw wybierz plik audio.");
      return;
    }
    const safeName = (packName || "RCraft-Plyta").replace(/[^\w\-ąćęłńóśźżĄĆĘŁŃÓŚŹŻ ]+/g, "_");
    const out = await pickSaveOutput(safeName, exportFormat);
    if (!out) return;
    setBusy(true);
    try {
      const options: DiscOptions = { audioPath, discId, subtitle, labelHex };
      const res = await exportDisc(options, targetVersionId, packName, out, exportFormat);
      setResult(res);
      onToast("success", res.summary);
    } catch (err) {
      onToast("error", `Błąd eksportu płyty: ${String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <header className="topbar">
        <div className="topbar-title">
          <h1>Kreator Płyt Muzycznych</h1>
          <p>Podmień dowolną płytę z gry na własny utwór z etykietą i <code>sounds.json</code></p>
        </div>
        <div className="topbar-actions">
          <div className="segmented">
            <button className={exportFormat === "zip" ? "active" : ""} onClick={() => setExportFormat("zip")}>.zip</button>
            <button className={exportFormat === "directory" ? "active" : ""} onClick={() => setExportFormat("directory")}>Folder</button>
          </div>
          <button className="btn btn-primary" disabled={busy || !audioPath} onClick={handleExport}>
            <Download size={15} />
            <span>{busy ? "Zapisywanie..." : "Eksportuj płytę"}</span>
          </button>
        </div>
      </header>

      <div className="scroll-content">
        <div className="converter-grid">
          <section className="panel">
            <div className="panel-header">
              <h2>
                <Disc3 size={16} color="var(--accent-emerald)" />
                <span>Plik audio i płyta</span>
              </h2>
            </div>
            <div className="panel-body">
              <div className="field-group">
                <label className="field-label">Plik muzyczny</label>
                <button className="btn" onClick={handlePick} style={{ justifyContent: "flex-start" }}>
                  <FolderOpen size={15} />
                  <span>{audioPath ? audioPath.split(/[\\/]/).pop() : "Wybierz plik .ogg (lub mp3/wav z FFmpeg)"}</span>
                </button>
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="disc-id">Płyta do podmiany</label>
                <select id="disc-id" className="select" value={discId} onChange={(e) => setDiscId(e.target.value)}>
                  {DISC_IDS.map((id) => (
                    <option key={id} value={id}>music_disc_{id}</option>
                  ))}
                </select>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 120px", gap: 10 }}>
                <div className="field-group">
                  <label className="field-label" htmlFor="disc-sub">Napis / tytuł utworu</label>
                  <input id="disc-sub" className="input" value={subtitle} onChange={(e) => setSubtitle(e.target.value)} />
                </div>
                <div className="field-group">
                  <label className="field-label" htmlFor="disc-col">Etykieta</label>
                  <input id="disc-col" type="color" className="input" style={{ padding: 2, height: 36 }} value={labelHex} onChange={(e) => setLabelHex(e.target.value)} />
                </div>
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="disc-name">Nazwa paczki</label>
                <input id="disc-name" className="input" value={packName} onChange={(e) => setPackName(e.target.value)} />
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="disc-ver">Wersja docelowa</label>
                <select id="disc-ver" className="select" value={targetVersionId} onChange={(e) => setTargetVersionId(e.target.value)}>
                  {versions.map((v) => (
                    <option key={v.id} value={v.id}>{v.label} (format {v.packFormat})</option>
                  ))}
                </select>
              </div>
            </div>
          </section>

          <section className="panel">
            <div className="panel-header">
              <h2><span>Stan konwersji audio</span></h2>
            </div>
            <div className="panel-body" style={{ gap: 12 }}>
              {discIconUrl && (
                <div className="hud-preview-box">
                  <span className="field-label">Podgląd ikony płyty (music_disc_{discId})</span>
                  <img
                    src={discIconUrl}
                    alt="Ikona płyty"
                    style={{ width: 96, height: 96, imageRendering: "pixelated" }}
                  />
                </div>
              )}
              <div className={`notice-item ${ffmpegReady ? "ok" : "warn"}`}>
                {ffmpegReady
                  ? "FFmpeg wykryty lokalnie: możesz wrzucać .ogg, .mp3, .wav i .flac."
                  : "Brak lokalnego FFmpeg: pliki .ogg działają od razu bez dodatkowych narzędzi. Dla .mp3/.wav zainstaluj FFmpeg."}
              </div>
              <div className="notice-item ok">
                Wynik zawiera plik <code>sounds/records/{discId}.ogg</code>, wpis w <code>sounds.json</code> oraz pasującą ikonę płyty.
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

export function FontsView({ versions, tauriMode, onToast }: CommonCreatorProps) {
  const [packName, setPackName] = useState("RCraft Czcionka");
  const [targetVersionId, setTargetVersionId] = useState("1.21");
  const [exportFormat, setExportFormat] = useState<ExportFormat>("zip");
  const [style, setStyle] = useState<FontOptions["style"]>("clean_rounded");
  const [scaleHeight, setScaleHeight] = useState(8);
  const [shiftY, setShiftY] = useState(0);
  const [fontPreviewUrl, setFontPreviewUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<CreatorExportResult | null>(null);

  useEffect(() => {
    if (!tauriMode) return;
    let cancelled = false;
    previewFont({ style, scaleHeight, shiftY })
      .then((url) => {
        if (!cancelled) setFontPreviewUrl(url);
      })
      .catch(() => {
        if (!cancelled) setFontPreviewUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [tauriMode, style, scaleHeight, shiftY]);

  const handleExport = async () => {
    if (!tauriMode) {
      onToast("error", "Eksport działa w aplikacji desktopowej RCraft.");
      return;
    }
    const safeName = (packName || "RCraft-Czcionka").replace(/[^\w\-ąćęłńóśźżĄĆĘŁŃÓŚŹŻ ]+/g, "_");
    const out = await pickSaveOutput(safeName, exportFormat);
    if (!out) return;
    setBusy(true);
    try {
      const res = await exportFont({ style, scaleHeight, shiftY }, targetVersionId, packName, out, exportFormat);
      setResult(res);
      onToast("success", res.summary);
    } catch (err) {
      onToast("error", `Błąd eksportu czcionki: ${String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <header className="topbar">
        <div className="topbar-title">
          <h1>Kreator Czcionek</h1>
          <p>Konfiguracja dostawcy bitmapowego <code>font/default.json</code> z atlasem znaków</p>
        </div>
        <div className="topbar-actions">
          <div className="segmented">
            <button className={exportFormat === "zip" ? "active" : ""} onClick={() => setExportFormat("zip")}>.zip</button>
            <button className={exportFormat === "directory" ? "active" : ""} onClick={() => setExportFormat("directory")}>Folder</button>
          </div>
          <button className="btn btn-primary" disabled={busy} onClick={handleExport}>
            <Download size={15} />
            <span>{busy ? "Generowanie..." : "Eksportuj czcionkę"}</span>
          </button>
        </div>
      </header>

      <div className="scroll-content">
        <div className="converter-grid">
          <section className="panel">
            <div className="panel-header">
              <h2>
                <Type size={16} color="var(--accent-emerald)" />
                <span>Parametry czcionki</span>
              </h2>
            </div>
            <div className="panel-body">
              <div className="field-group">
                <label className="field-label" htmlFor="fn-style">Styl glifów</label>
                <select id="fn-style" className="select" value={style} onChange={(e) => setStyle(e.target.value as FontOptions["style"])}>
                  <option value="clean_rounded">Czysty standard</option>
                  <option value="bold_pvp">Pogrubiony PvP</option>
                  <option value="slim_mono">Smukły mono</option>
                </select>
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="fn-h">Wysokość znaku: {scaleHeight} px</label>
                <input id="fn-h" type="range" min={7} max={11} value={scaleHeight} onChange={(e) => setScaleHeight(Number(e.target.value))} />
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="fn-sy">Przesunięcie pionowe: {shiftY} px</label>
                <input id="fn-sy" type="range" min={-2} max={2} value={shiftY} onChange={(e) => setShiftY(Number(e.target.value))} />
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="fn-name">Nazwa paczki</label>
                <input id="fn-name" className="input" value={packName} onChange={(e) => setPackName(e.target.value)} />
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="fn-ver">Wersja docelowa</label>
                <select id="fn-ver" className="select" value={targetVersionId} onChange={(e) => setTargetVersionId(e.target.value)}>
                  {versions.map((v) => (
                    <option key={v.id} value={v.id}>{v.label} (format {v.packFormat})</option>
                  ))}
                </select>
              </div>
            </div>
          </section>

          <section className="panel">
            <div className="panel-header">
              <h2><span>Podgląd układu</span></h2>
            </div>
            <div className="panel-body" style={{ gap: 14 }}>
              <div className="hud-preview-box" style={{ padding: 20, overflowX: "auto" }}>
                <span className="field-label">Podgląd prawdziwych glifów 5×7 (PNG z atlasu)</span>
                {fontPreviewUrl ? (
                  <img
                    src={fontPreviewUrl}
                    alt="Podgląd czcionki bitmapowej"
                    style={{
                      maxWidth: "100%",
                      height: "auto",
                      imageRendering: "pixelated",
                      transform: `translateY(${shiftY * 2}px) scale(${scaleHeight / 8})`,
                      transformOrigin: "center",
                    }}
                  />
                ) : (
                  <div style={{ fontFamily: "var(--font-mono)", fontWeight: style === "bold_pvp" ? 800 : 500, fontSize: scaleHeight * 2.1 }}>
                    RCraft · ąćęłńóśźż 0123456789
                  </div>
                )}
              </div>
              <div className="notice-item ok">
                Podmienia pełny zestaw znaków ASCII oraz polskie litery (<code>ąćęłńóśźżĄĆĘŁŃÓŚŹŻ</code>) prawdziwą bitmapą 5×7 w <code>font/default.json</code>, zachowując szerokość spacji i zapasowy <code>minecraft:include/default</code> dla reszty znaków.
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
