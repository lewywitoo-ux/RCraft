import { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, X } from "lucide-react";
import {
  detectMinecraftFolder,
  getCategories,
  getEntryPreview,
  getVersions,
  inspectPack,
  isTauri,
  loadMixProfile,
  pickPackFolder,
  pickPackZip,
  pickProfileOpenPath,
  pickProfileSavePath,
  pickSaveOutput,
  runMixExport,
  runMixPreview,
  runVersionConvert,
  saveMixProfile,
  scanMinecraftPacks,
} from "./api";
import { ConverterView } from "./components/ConverterView";
import { CommandPalette } from "./components/CommandPalette";
import { CreatorsHubView } from "./components/CreatorsHubView";
import { DiagnosticsView } from "./components/DiagnosticsView";
import { ArmorView, LoadingView } from "./components/BonusCreatorsViews";
import { OverlaysView, ParticlesView, TotemView } from "./components/CreatorsViews";
import { GlintsView, GuiView, PaintingsView, PanoramaView } from "./components/ExtraCreatorsViews";
import { AnimationsView, DiscsView, FontsView, HudView, SkyView } from "./components/Phase3CreatorsViews";
import { OutlineView, SkinEditorView, TextureEditorView } from "./components/Phase4CreatorsViews";
import { MixerView } from "./components/MixerView";
import { ProfilesView } from "./components/ProfilesView";
import { Sidebar } from "./components/Sidebar";
import type {
  ActiveView,
  CategoryInfo,
  ConversionReport,
  ExportFormat,
  McVersion,
  MixPreview,
  MixProfile,
  PackSummary,
} from "./types";

interface ToastState {
  kind: "success" | "error";
  text: string;
}

const DEFAULT_PROFILE: MixProfile = {
  name: "RCraft Mix",
  description: "Paczka złożona lokalnie w RCraft",
  targetVersionId: "1.21",
  sourcePacks: [],
  categorySources: {},
  fileOverrides: {},
  disabledCategories: [],
};

export function App() {
  const tauriMode = isTauri();
  const [activeView, setActiveView] = useState<ActiveView>("mixer");
  const [versions, setVersions] = useState<McVersion[]>([]);
  const [categories, setCategories] = useState<CategoryInfo[]>([]);
  const [mcDir, setMcDir] = useState<string | null>(null);

  const [packs, setPacks] = useState<PackSummary[]>([]);
  const [profile, setProfile] = useState<MixProfile>(DEFAULT_PROFILE);
  const [preview, setPreview] = useState<MixPreview | null>(null);
  const [mixExportFormat, setMixExportFormat] = useState<ExportFormat>("zip");

  const [convPack, setConvPack] = useState<PackSummary | null>(null);
  const [convTarget, setConvTarget] = useState("1.21");
  const [convFormat, setConvFormat] = useState<ExportFormat>("zip");
  const [splitHud, setSplitHud] = useState(true);
  const [convReport, setConvReport] = useState<ConversionReport | null>(null);

  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [imgPreview, setImgPreview] = useState<{ title: string; dataUrl: string } | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((open) => !open);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const showToast = (kind: "success" | "error", text: string) => {
    setToast({ kind, text });
    window.setTimeout(() => setToast((curr) => (curr?.text === text ? null : curr)), 4500);
  };

  useEffect(() => {
    Promise.all([getVersions(), getCategories(), detectMinecraftFolder()])
      .then(([vers, cats, dir]) => {
        setVersions(vers);
        setCategories(cats);
        setMcDir(dir);
      })
      .catch((err) => showToast("error", `Nie udało się zainicjować katalogu: ${String(err)}`));
  }, []);

  useEffect(() => {
    if (!tauriMode || profile.sourcePacks.length === 0) {
      setPreview(null);
      return;
    }
    let cancelled = false;
    runMixPreview(profile)
      .then((res) => {
        if (!cancelled) setPreview(res);
      })
      .catch((err) => {
        if (!cancelled) showToast("error", `Błąd podglądu miksu: ${String(err)}`);
      });
    return () => {
      cancelled = true;
    };
  }, [profile, tauriMode]);

  const requireTauri = () => {
    if (!tauriMode) {
      showToast("error", "Działa pełny silnik w aplikacji desktopowej Tauri (tu jest tylko podgląd UI).");
      return false;
    }
    return true;
  };

  const addPackPaths = async (paths: string[]) => {
    const added: PackSummary[] = [];
    for (const p of paths) {
      if (packs.some((existing) => existing.path === p)) continue;
      try {
        added.push(await inspectPack(p));
      } catch (err) {
        showToast("error", `Nie udało się wczytać ${p}: ${String(err)}`);
      }
    }
    if (added.length > 0) {
      setPacks((prev) => [...prev, ...added]);
      setProfile((prev) => ({
        ...prev,
        sourcePacks: [...prev.sourcePacks, ...added.map((a) => a.path)],
      }));
      showToast("success", `Dodano ${added.length} paczk(ę/i) do miksera.`);
    }
  };

  const handleAddZip = async () => {
    if (!requireTauri()) return;
    const paths = await pickPackZip();
    if (paths && paths.length > 0) await addPackPaths(paths);
  };

  const handleAddFolder = async () => {
    if (!requireTauri()) return;
    const dir = await pickPackFolder();
    if (dir) await addPackPaths([dir]);
  };

  const handleScanMc = async () => {
    if (!requireTauri()) return;
    const targetDir = mcDir ?? (await pickPackFolder());
    if (!targetDir) return;
    setBusy(true);
    try {
      const found = await scanMinecraftPacks(targetDir);
      if (found.length === 0) {
        showToast("error", "Nie znaleziono paczek w tym folderze.");
      } else {
        const fresh = found.filter((f) => !packs.some((p) => p.path === f.path));
        if (fresh.length > 0) {
          setPacks((prev) => [...prev, ...fresh]);
          setProfile((prev) => ({
            ...prev,
            sourcePacks: [...prev.sourcePacks, ...fresh.map((f) => f.path)],
          }));
        }
        showToast("success", `Znaleziono ${found.length} paczek (dodano ${fresh.length} nowych).`);
        setActiveView("mixer");
      }
    } catch (err) {
      showToast("error", `Błąd skanowania: ${String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const handleMovePack = (index: number, delta: -1 | 1) => {
    const nextIdx = index + delta;
    if (nextIdx < 0 || nextIdx >= packs.length) return;
    const nextPacks = [...packs];
    const [item] = nextPacks.splice(index, 1);
    nextPacks.splice(nextIdx, 0, item);
    setPacks(nextPacks);
    setProfile((prev) => ({ ...prev, sourcePacks: nextPacks.map((p) => p.path) }));
  };

  const handleRemovePack = (path: string) => {
    setPacks((prev) => prev.filter((p) => p.path !== path));
    setProfile((prev) => {
      const nextCat = { ...prev.categorySources };
      for (const [k, v] of Object.entries(nextCat)) {
        if (v === path) delete nextCat[k as keyof typeof nextCat];
      }
      const nextOverrides = { ...prev.fileOverrides };
      for (const [k, v] of Object.entries(nextOverrides)) {
        if (v === path) delete nextOverrides[k];
      }
      return {
        ...prev,
        sourcePacks: prev.sourcePacks.filter((p) => p !== path),
        categorySources: nextCat,
        fileOverrides: nextOverrides,
      };
    });
  };

  const handleMixExport = async () => {
    if (!requireTauri()) return;
    const safeName = (profile.name || "RCraft-Mix").replace(/[^\w\-ąćęłńóśźżĄĆĘŁŃÓŚŹŻ ]+/g, "_");
    const out = await pickSaveOutput(safeName, mixExportFormat);
    if (!out) return;
    setBusy(true);
    try {
      const res = await runMixExport(profile, out, mixExportFormat);
      showToast(
        "success",
        `Zapisano ${res.totalFilesWritten} plików (${res.conflictsResolved} konfliktów rozwiązanych).`
      );
    } catch (err) {
      showToast("error", `Błąd eksportu: ${String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const handleSaveProfile = async () => {
    if (!requireTauri()) return;
    const safeName = (profile.name || "profil").replace(/[^\w\-]+/g, "_");
    const out = await pickProfileSavePath(safeName);
    if (!out) return;
    try {
      await saveMixProfile(profile, out);
      showToast("success", "Zapisano profil miksu.");
    } catch (err) {
      showToast("error", `Błąd zapisu profilu: ${String(err)}`);
    }
  };

  const handleLoadProfile = async () => {
    if (!requireTauri()) return;
    const path = await pickProfileOpenPath();
    if (!path) return;
    try {
      const loaded = await loadMixProfile(path);
      const summaries: PackSummary[] = [];
      for (const p of loaded.sourcePacks) {
        try {
          summaries.push(await inspectPack(p));
        } catch {
          showToast("error", `Brak paczki z profilu: ${p}`);
        }
      }
      setPacks(summaries);
      setProfile({ ...loaded, sourcePacks: summaries.map((s) => s.path) });
      setActiveView("mixer");
      showToast("success", `Wczytano profil "${loaded.name}".`);
    } catch (err) {
      showToast("error", `Błąd odczytu profilu: ${String(err)}`);
    }
  };

  const handlePickConvPack = async (mode: "zip" | "folder") => {
    if (!requireTauri()) return;
    const path = mode === "zip" ? (await pickPackZip())?.[0] : await pickPackFolder();
    if (!path) return;
    try {
      const summary = await inspectPack(path);
      setConvPack(summary);
      setConvReport(null);
    } catch (err) {
      showToast("error", `Nie udało się otworzyć paczki: ${String(err)}`);
    }
  };

  const handleRunConvert = async () => {
    if (!requireTauri() || !convPack) return;
    const defaultName = `${convPack.name}-mc${convTarget}`;
    const out = await pickSaveOutput(defaultName, convFormat);
    if (!out) return;
    setBusy(true);
    try {
      const report = await runVersionConvert(convPack.path, convTarget, out, convFormat, splitHud);
      setConvReport(report);
      showToast("success", `Skonwertowano ${report.totalFilesWritten} plików do MC ${convTarget}.`);
    } catch (err) {
      showToast("error", `Błąd konwersji: ${String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const handlePreviewImage = async (packPath: string, entryPath: string) => {
    if (!requireTauri()) return;
    try {
      const dataUrl = await getEntryPreview(packPath, entryPath);
      setImgPreview({ title: entryPath, dataUrl });
    } catch (err) {
      showToast("error", `Nie udało się wczytać podglądu: ${String(err)}`);
    }
  };

  return (
    <div className="app-shell">
      <Sidebar
        activeView={activeView}
        onSelect={setActiveView}
        loadedPackCount={packs.length}
        mcDir={mcDir}
        tauriMode={tauriMode}
        onScanMcDir={handleScanMc}
        onOpenPalette={() => setPaletteOpen(true)}
      />

      <main className="workspace">
        {activeView === "mixer" && (
          <MixerView
            packs={packs}
            categories={categories}
            versions={versions}
            profile={profile}
            preview={preview}
            exportFormat={mixExportFormat}
            busy={busy}
            onExportFormatChange={setMixExportFormat}
            onProfileChange={setProfile}
            onAddZip={handleAddZip}
            onAddFolder={handleAddFolder}
            onScanMc={handleScanMc}
            onMovePack={handleMovePack}
            onRemovePack={handleRemovePack}
            onSaveProfile={handleSaveProfile}
            onLoadProfile={handleLoadProfile}
            onRunExport={handleMixExport}
            onPreviewImage={handlePreviewImage}
          />
        )}

        {activeView === "converter" && (
          <ConverterView
            versions={versions}
            sourcePack={convPack}
            targetVersionId={convTarget}
            exportFormat={convFormat}
            splitHudSprites={splitHud}
            report={convReport}
            busy={busy}
            onTargetChange={setConvTarget}
            onExportFormatChange={setConvFormat}
            onSplitHudChange={setSplitHud}
            onPickZip={() => handlePickConvPack("zip")}
            onPickFolder={() => handlePickConvPack("folder")}
            onRunConvert={handleRunConvert}
          />
        )}

        {activeView === "diagnostics" && (
          <DiagnosticsView
            tauriMode={tauriMode}
            onToast={showToast}
            onOpenConverter={() => setActiveView("converter")}
          />
        )}

        {activeView === "overlays" && (
          <OverlaysView versions={versions} tauriMode={tauriMode} onToast={showToast} />
        )}

        {activeView === "totem" && (
          <TotemView versions={versions} tauriMode={tauriMode} onToast={showToast} />
        )}

        {activeView === "particles" && (
          <ParticlesView versions={versions} tauriMode={tauriMode} onToast={showToast} />
        )}

        {activeView === "armor" && (
          <ArmorView versions={versions} tauriMode={tauriMode} onToast={showToast} />
        )}

        {activeView === "loading" && (
          <LoadingView versions={versions} tauriMode={tauriMode} onToast={showToast} />
        )}

        {activeView === "paintings" && (
          <PaintingsView versions={versions} tauriMode={tauriMode} onToast={showToast} />
        )}

        {activeView === "panorama" && (
          <PanoramaView versions={versions} tauriMode={tauriMode} onToast={showToast} />
        )}

        {activeView === "gui" && (
          <GuiView versions={versions} tauriMode={tauriMode} onToast={showToast} />
        )}

        {activeView === "glints" && (
          <GlintsView versions={versions} tauriMode={tauriMode} onToast={showToast} />
        )}

        {activeView === "hud" && (
          <HudView versions={versions} tauriMode={tauriMode} onToast={showToast} />
        )}

        {activeView === "animations" && (
          <AnimationsView versions={versions} tauriMode={tauriMode} onToast={showToast} />
        )}

        {activeView === "sky" && (
          <SkyView versions={versions} tauriMode={tauriMode} onToast={showToast} />
        )}

        {activeView === "discs" && (
          <DiscsView versions={versions} tauriMode={tauriMode} onToast={showToast} />
        )}

        {activeView === "fonts" && (
          <FontsView versions={versions} tauriMode={tauriMode} onToast={showToast} />
        )}

        {activeView === "outline" && (
          <OutlineView versions={versions} tauriMode={tauriMode} onToast={showToast} />
        )}

        {activeView === "texturepack" && (
          <TextureEditorView versions={versions} tauriMode={tauriMode} onToast={showToast} />
        )}

        {activeView === "skins" && (
          <SkinEditorView versions={versions} tauriMode={tauriMode} onToast={showToast} />
        )}

        {activeView === "creators" && (
          <CreatorsHubView onNavigate={setActiveView} />
        )}

        {activeView === "profiles" && (
          <ProfilesView
            profile={profile}
            onSaveProfile={handleSaveProfile}
            onLoadProfile={handleLoadProfile}
            onOpenMixer={() => setActiveView("mixer")}
          />
        )}
      </main>

      {imgPreview && (
        <div className="modal-backdrop" onClick={() => setImgPreview(null)}>
          <div className="modal-card" style={{ width: "auto", textAlign: "center" }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 16, marginBottom: 12 }}>
              <code style={{ fontSize: 12 }}>{imgPreview.title}</code>
              <button className="btn btn-icon btn-ghost" onClick={() => setImgPreview(null)}>
                <X size={16} />
              </button>
            </div>
            <img src={imgPreview.dataUrl} alt={imgPreview.title} className="pixel-preview" />
          </div>
        </div>
      )}

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        onSelect={setActiveView}
      />

      {toast && (
        <div className={`toast ${toast.kind}`} role="status">
          {toast.kind === "success" ? (
            <CheckCircle2 size={17} color="var(--accent-emerald)" />
          ) : (
            <AlertCircle size={17} color="var(--accent-danger)" />
          )}
          <span>{toast.text}</span>
        </div>
      )}
    </div>
  );
}
