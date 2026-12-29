import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  Download,
  Eye,
  FileArchive,
  FolderOpen,
  FolderPlus,
  Grid2x2,
  Image as ImageIcon,
  Layers,
  List,
  Save,
  Trash2,
  Upload,
} from "lucide-react";
import { cleanPackName, getEntryPreviews } from "../api";
import type {
  CategoryInfo,
  ExportFormat,
  McVersion,
  MixPreview,
  MixProfile,
  PackEntry,
  PackSummary,
  ResourceCategory,
} from "../types";

interface MixerViewProps {
  packs: PackSummary[];
  categories: CategoryInfo[];
  versions: McVersion[];
  profile: MixProfile;
  preview: MixPreview | null;
  exportFormat: ExportFormat;
  busy: boolean;
  onExportFormatChange: (fmt: ExportFormat) => void;
  onProfileChange: (next: MixProfile) => void;
  onAddZip: () => void;
  onAddFolder: () => void;
  onScanMc: () => void;
  onMovePack: (index: number, delta: -1 | 1) => void;
  onRemovePack: (path: string) => void;
  onSaveProfile: () => void;
  onLoadProfile: () => void;
  onRunExport: () => void;
  onPreviewImage: (packPath: string, entryPath: string) => void;
}

interface BucketItem {
  path: string;
  shortName: string;
  packs: string[];
  isImage: boolean;
  size: number;
  category: ResourceCategory;
}

const INITIAL_CATEGORY_LIMIT = 36;
const CATEGORY_STEP = 36;

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function getShortName(fullPath: string): string {
  const parts = fullPath.split("/");
  return parts[parts.length - 1] ?? fullPath;
}

function prettyAssetName(filename: string): string {
  const noExt = filename.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim();
  if (!noExt) return filename;
  return noExt.charAt(0).toUpperCase() + noExt.slice(1);
}

function previewKey(packPath: string, entryPath: string): string {
  return `${packPath}||${entryPath}`;
}

export function MixerView({
  packs,
  categories,
  versions,
  profile,
  preview,
  exportFormat,
  busy,
  onExportFormatChange,
  onProfileChange,
  onAddZip,
  onAddFolder,
  onScanMc,
  onMovePack,
  onRemovePack,
  onSaveProfile,
  onLoadProfile,
  onRunExport,
  onPreviewImage,
}: MixerViewProps) {
  const [expanded, setExpanded] = useState<Partial<Record<ResourceCategory, boolean>>>({});
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [categoryLimits, setCategoryLimits] = useState<Partial<Record<ResourceCategory, number>>>({});
  const [search, setSearch] = useState("");
  const [thumbCache, setThumbCache] = useState<Record<string, string>>({});
  const [selectedItem, setSelectedItem] = useState<BucketItem | null>(null);
  const inFlightKeys = useRef<Set<string>>(new Set());

  const packNameByPath = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of packs) map.set(p.path, cleanPackName(p.name));
    return map;
  }, [packs]);

  const packRawNameByPath = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of packs) map.set(p.path, p.name);
    return map;
  }, [packs]);

  const categoryBuckets = useMemo(() => {
    const buckets = new Map<ResourceCategory, BucketItem[]>();
    const perPath = new Map<string, BucketItem>();

    // Keep priority order (index 0 lowest -> last highest)
    for (const pack of packs) {
      for (const entry of pack.entries as PackEntry[]) {
        if (entry.path.toLowerCase() === "pack.mcmeta") continue;
        const existing = perPath.get(entry.path);
        if (existing) {
          if (!existing.packs.includes(pack.path)) existing.packs.push(pack.path);
        } else {
          perPath.set(entry.path, {
            path: entry.path,
            shortName: getShortName(entry.path),
            packs: [pack.path],
            isImage: entry.isImage,
            size: entry.size,
            category: entry.category,
          });
        }
      }
    }

    const q = search.trim().toLowerCase();
    for (const info of perPath.values()) {
      if (q && !info.path.toLowerCase().includes(q)) continue;
      const list = buckets.get(info.category) ?? [];
      list.push(info);
      buckets.set(info.category, list);
    }

    for (const list of buckets.values()) {
      list.sort((a, b) => a.shortName.localeCompare(b.shortName));
    }
    return buckets;
  }, [packs, search]);

  const resolveWinner = (item: BucketItem): string => {
    const override = profile.fileOverrides[item.path];
    if (override && item.packs.includes(override)) return override;
    const catSource = profile.categorySources[item.category];
    if (catSource && item.packs.includes(catSource)) return catSource;
    return item.packs[item.packs.length - 1];
  };

  const visibleCategories = useMemo(
    () => categories.filter((c) => (categoryBuckets.get(c.id)?.length ?? 0) > 0),
    [categories, categoryBuckets]
  );

  // Batch-load thumbnails for category preview strips (3 per collapsed category),
  // expanded categories (up to current limit), and the selected spotlight item (all packs).
  useEffect(() => {
    const requests: { packPath: string; entryPath: string }[] = [];
    const seen = new Set<string>();

    const queue = (packPath: string, entryPath: string) => {
      const key = previewKey(packPath, entryPath);
      if (seen.has(key) || thumbCache[key] || inFlightKeys.current.has(key)) return;
      seen.add(key);
      requests.push({ packPath, entryPath });
    };

    for (const cat of visibleCategories) {
      const files = categoryBuckets.get(cat.id) ?? [];
      const isOpen = !!expanded[cat.id];
      const imgFiles = files.filter((f) => f.isImage);
      const limit = isOpen ? (categoryLimits[cat.id] ?? INITIAL_CATEGORY_LIMIT) : 3;
      for (const f of imgFiles.slice(0, limit)) {
        queue(resolveWinner(f), f.path);
      }
    }

    if (selectedItem && selectedItem.isImage) {
      for (const pp of selectedItem.packs) {
        queue(pp, selectedItem.path);
      }
    }

    if (requests.length === 0) return;

    for (const r of requests) inFlightKeys.current.add(previewKey(r.packPath, r.entryPath));

    let cancelled = false;
    getEntryPreviews(requests)
      .then((res) => {
        if (cancelled) return;
        if (res && Object.keys(res).length > 0) {
          setThumbCache((prev) => ({ ...prev, ...res }));
        }
      })
      .catch(() => {
        // Ignore individual preview errors silently
      })
      .finally(() => {
        for (const r of requests) inFlightKeys.current.delete(previewKey(r.packPath, r.entryPath));
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visibleCategories, categoryBuckets, expanded, categoryLimits, profile.categorySources, profile.fileOverrides, selectedItem]);

  // Keep selected item synced when packs change
  useEffect(() => {
    if (!selectedItem) return;
    const stillExists = (categoryBuckets.get(selectedItem.category) ?? []).find(
      (f) => f.path === selectedItem.path
    );
    if (!stillExists) {
      setSelectedItem(null);
    } else if (stillExists.packs.length !== selectedItem.packs.length) {
      setSelectedItem(stillExists);
    }
  }, [categoryBuckets, selectedItem]);

  const toggleCategoryEnabled = (cat: ResourceCategory) => {
    const isDisabled = profile.disabledCategories.includes(cat);
    const disabledCategories = isDisabled
      ? profile.disabledCategories.filter((c) => c !== cat)
      : [...profile.disabledCategories, cat];
    onProfileChange({ ...profile, disabledCategories });
  };

  const setCategorySource = (cat: ResourceCategory, packPath: string) => {
    const nextSources = { ...profile.categorySources };
    if (!packPath) {
      delete nextSources[cat];
    } else {
      nextSources[cat] = packPath;
    }
    onProfileChange({ ...profile, categorySources: nextSources });
  };

  const setFileOverride = (entryPath: string, packPath: string) => {
    const nextOverrides = { ...profile.fileOverrides };
    if (!packPath) {
      delete nextOverrides[entryPath];
    } else {
      nextOverrides[entryPath] = packPath;
    }
    onProfileChange({ ...profile, fileOverrides: nextOverrides });
  };

  const toggleCategoryOpen = (catId: ResourceCategory) => {
    const nextOpen = !expanded[catId];
    setExpanded((prev) => ({ ...prev, [catId]: nextOpen }));
    if (nextOpen) {
      const files = categoryBuckets.get(catId) ?? [];
      const firstImg = files.find((f) => f.isImage) ?? files[0];
      if (firstImg) setSelectedItem(firstImg);
    }
  };

  const handleSelectConflict = (entryPath: string) => {
    for (const list of categoryBuckets.values()) {
      const hit = list.find((item) => item.path === entryPath);
      if (hit) {
        setSelectedItem(hit);
        setExpanded((prev) => ({ ...prev, [hit.category]: true }));
        return;
      }
    }
  };

  const selectedWinner = selectedItem ? resolveWinner(selectedItem) : null;
  const selectedThumb =
    selectedItem && selectedWinner ? thumbCache[previewKey(selectedWinner, selectedItem.path)] : undefined;

  return (
    <>
      <header className="topbar">
        <div className="topbar-title">
          <h1>Mikser Paczek</h1>
          <p>Łącz kategorie i pojedyncze pliki z archiwów .zip oraz folderów z podglądem na żywo</p>
        </div>

        <div className="topbar-actions">
          <select
            className="select"
            value={profile.targetVersionId}
            onChange={(e) => onProfileChange({ ...profile, targetVersionId: e.target.value })}
            aria-label="Wersja docelowa"
          >
            {versions.map((v) => (
              <option key={v.id} value={v.id}>
                MC {v.label} (fmt {v.packFormat})
              </option>
            ))}
          </select>

          <div className="segmented" role="group" aria-label="Format eksportu">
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

          <button className="btn btn-sm" onClick={onLoadProfile} title="Wczytaj profil miksu">
            <Upload size={14} />
            <span>Wczytaj</span>
          </button>
          <button className="btn btn-sm" onClick={onSaveProfile} title="Zapisz profil miksu">
            <Save size={14} />
            <span>Zapisz profil</span>
          </button>

          <button
            className="btn btn-primary"
            disabled={packs.length === 0 || busy}
            onClick={onRunExport}
          >
            <Download size={15} />
            <span>{busy ? "Składanie..." : "Eksportuj paczkę"}</span>
          </button>
        </div>
      </header>

      <div className="scroll-content">
        <div className="mixer-grid">
          {/* Left: Source Packs Column */}
          <section className="panel">
            <div className="panel-header">
              <h2>
                <Layers size={15} color="var(--accent-emerald)" />
                <span>Paczki źródłowe ({packs.length})</span>
              </h2>
            </div>
            <div className="panel-body">
              <div style={{ display: "flex", gap: 8, marginBottom: 10 }}>
                <button className="btn btn-sm" style={{ flex: 1 }} onClick={onAddZip}>
                  <FileArchive size={14} />
                  <span>Dodaj .zip</span>
                </button>
                <button className="btn btn-sm" style={{ flex: 1 }} onClick={onAddFolder}>
                  <FolderPlus size={14} />
                  <span>Dodaj folder</span>
                </button>
              </div>

              <button
                className="btn btn-sm btn-ghost"
                style={{ width: "100%", marginBottom: 12, justifyContent: "flex-start" }}
                onClick={onScanMc}
              >
                <FolderOpen size={14} />
                <span>Przeskanuj .minecraft/resourcepacks</span>
              </button>

              {packs.length === 0 ? (
                <div className="empty-box">
                  <Layers size={26} color="var(--text-muted)" />
                  <div style={{ fontWeight: 600 }}>Brak paczek na liście</div>
                  <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                    Dodaj co najmniej dwie paczki (.zip albo zwykły folder), żeby mieszać miecze, zbroje, GUI czy niebo.
                  </div>
                </div>
              ) : (
                <>
                  <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginBottom: 8 }}>
                    Priorytet: <strong style={{ color: "var(--accent-emerald)" }}>dolna paczka</strong> nadpisuje górną przy konfliktach.
                  </div>
                  <div className="pack-list">
                    {packs.map((pack, idx) => (
                      <div className="pack-card" key={pack.path}>
                        <div className="pack-card-icon">
                          {pack.iconDataUrl ? (
                            <img src={pack.iconDataUrl} alt={cleanPackName(pack.name)} />
                          ) : pack.kind === "zip" ? (
                            <FileArchive size={18} color="var(--text-muted)" />
                          ) : (
                            <FolderOpen size={18} color="var(--text-muted)" />
                          )}
                        </div>
                        <div className="pack-card-info">
                          <div className="pack-card-name" title={pack.path}>
                            {cleanPackName(pack.name)}
                          </div>
                          <div className="pack-card-meta">
                            <span className="priority-pill">#{idx + 1}</span>
                            <span>{pack.kind === "zip" ? "ZIP" : "Folder"}</span>
                            <span>·</span>
                            <span>{pack.totalFiles} pl.</span>
                            <span>·</span>
                            <span>{pack.detectedVersion}</span>
                          </div>
                        </div>
                        <div className="pack-card-actions">
                          <button
                            className="btn btn-icon btn-ghost"
                            disabled={idx === 0}
                            onClick={() => onMovePack(idx, -1)}
                            title="Niższy priorytet"
                          >
                            <ArrowUp size={13} />
                          </button>
                          <button
                            className="btn btn-icon btn-ghost"
                            disabled={idx === packs.length - 1}
                            onClick={() => onMovePack(idx, 1)}
                            title="Wyższy priorytet"
                          >
                            <ArrowDown size={13} />
                          </button>
                        </div>
                        <button
                          className="btn btn-icon btn-ghost"
                          onClick={() => onRemovePack(pack.path)}
                          title="Usuń z listy"
                        >
                          <Trash2 size={14} color="var(--accent-danger)" />
                        </button>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          </section>

          {/* Center: Categories & Inline Visual Previews */}
          <section className="panel">
            <div className="panel-header" style={{ flexWrap: "wrap" }}>
              <h2>Kategorie i podgląd plików</h2>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <div className="segmented" role="group" aria-label="Widok plików">
                  <button
                    className={viewMode === "grid" ? "active" : ""}
                    onClick={() => setViewMode("grid")}
                    title="Siatka miniatur"
                  >
                    <Grid2x2 size={13} style={{ display: "block" }} />
                  </button>
                  <button
                    className={viewMode === "list" ? "active" : ""}
                    onClick={() => setViewMode("list")}
                    title="Lista z miniaturami"
                  >
                    <List size={13} style={{ display: "block" }} />
                  </button>
                </div>
                <input
                  className="input"
                  style={{ width: 190, padding: "5px 10px", fontSize: 12 }}
                  placeholder="Filtruj np. sword, sky..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
            </div>
            <div className="panel-body">
              <div className="field-group" style={{ marginBottom: 14 }}>
                <label className="field-label" htmlFor="mix-name">
                  Nazwa wyjściowej paczki
                </label>
                <input
                  id="mix-name"
                  className="input"
                  value={profile.name}
                  onChange={(e) => onProfileChange({ ...profile, name: e.target.value })}
                  placeholder="Mój Mix PvP"
                />
              </div>

              {visibleCategories.length === 0 ? (
                <div className="empty-box">
                  <div style={{ fontSize: 13 }}>
                    {packs.length === 0
                      ? "Po dodaniu paczek zobaczysz tu kategorie z podglądem tekstur: miecze, zbroje, totem, niebo, GUI, bloki i inne."
                      : "Brak plików pasujących do filtra."}
                  </div>
                </div>
              ) : (
                visibleCategories.map((cat) => {
                  const files = categoryBuckets.get(cat.id) ?? [];
                  const isDisabled = profile.disabledCategories.includes(cat.id);
                  const isOpen = !!expanded[cat.id];
                  const selectedSource = profile.categorySources[cat.id] ?? "";
                  const limit = categoryLimits[cat.id] ?? INITIAL_CATEGORY_LIMIT;
                  const sampleImages = files.filter((f) => f.isImage).slice(0, 3);
                  const shownFiles = files.slice(0, limit);
                  const remaining = files.length - shownFiles.length;

                  return (
                    <div key={cat.id} className={`category-row ${isDisabled ? "disabled" : ""}`}>
                      <div className="category-row-head">
                        <div className="category-head-top">
                          <div className="category-row-left">
                            <input
                              type="checkbox"
                              checked={!isDisabled}
                              onChange={() => toggleCategoryEnabled(cat.id)}
                              aria-label={`Włącz kategorię ${cat.label}`}
                            />
                            <button
                              className="btn btn-icon btn-ghost"
                              onClick={() => toggleCategoryOpen(cat.id)}
                              aria-label={isOpen ? "Zwiń pliki" : "Rozwiń pliki"}
                            >
                              {isOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                            </button>
                            <button
                              type="button"
                              className="category-title-btn"
                              onClick={() => toggleCategoryOpen(cat.id)}
                            >
                              <span className="category-row-title">{cat.label}</span>
                            </button>
                          </div>

                          <div className="category-head-right">
                            {sampleImages.length > 0 && (
                              <div className="category-preview-strip" aria-hidden="true">
                                {sampleImages.map((img) => {
                                  const w = resolveWinner(img);
                                  const src = thumbCache[previewKey(w, img.path)];
                                  return (
                                    <span className="mini-thumb" key={img.path}>
                                      {src ? <img src={src} alt="" /> : <ImageIcon size={11} color="var(--text-muted)" />}
                                    </span>
                                  );
                                })}
                              </div>
                            )}
                            <span className="category-count-pill">{files.length}</span>
                          </div>
                        </div>

                        <div className="category-head-source">
                          <span className="source-label">Źródło:</span>
                          <select
                            className="select source-select"
                            value={selectedSource}
                            onChange={(e) => setCategorySource(cat.id, e.target.value)}
                            disabled={isDisabled}
                            aria-label={`Źródło dla ${cat.label}`}
                          >
                            <option value="">Auto (priorytet paczek)</option>
                            {packs.map((p) => (
                              <option key={p.path} value={p.path} title={p.name}>
                                {cleanPackName(p.name)}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      {isOpen && (
                        <div className="category-files">
                          {viewMode === "grid" ? (
                            <div className="asset-grid">
                              {shownFiles.map((f) => {
                                const override = profile.fileOverrides[f.path] ?? "";
                                const winner = resolveWinner(f);
                                const thumb = f.isImage ? thumbCache[previewKey(winner, f.path)] : undefined;
                                const isSelected = selectedItem?.path === f.path;
                                const winnerLabel = packNameByPath.get(winner) ?? "Paczka";

                                return (
                                  <div
                                    key={f.path}
                                    className={`asset-card ${isSelected ? "selected" : ""}`}
                                    onClick={() => setSelectedItem(f)}
                                    title={f.path}
                                  >
                                    <div className="asset-thumb">
                                      {thumb ? (
                                        <img src={thumb} alt={f.shortName} />
                                      ) : f.isImage ? (
                                        <ImageIcon size={20} color="var(--text-muted)" />
                                      ) : (
                                        <span className="asset-ext">{f.shortName.split(".").pop()?.toUpperCase() ?? "PL"}</span>
                                      )}
                                      {f.isImage && (
                                        <button
                                          className="asset-zoom-btn"
                                          title="Powiększ teksturę"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            onPreviewImage(winner, f.path);
                                          }}
                                        >
                                          <Eye size={12} />
                                        </button>
                                      )}
                                      {f.packs.length > 1 && (
                                        <span className="asset-conflict-badge" title={`Dostępne w ${f.packs.length} paczkach`}>
                                          {f.packs.length}×
                                        </span>
                                      )}
                                    </div>
                                    <div className="asset-name" title={f.shortName}>
                                      {prettyAssetName(f.shortName)}
                                    </div>
                                    <div className="asset-owner" title={packRawNameByPath.get(winner)}>
                                      {override ? "★ " : ""}{winnerLabel}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          ) : (
                            shownFiles.map((f) => {
                              const override = profile.fileOverrides[f.path] ?? "";
                              const winner = resolveWinner(f);
                              const thumb = f.isImage ? thumbCache[previewKey(winner, f.path)] : undefined;
                              const isSelected = selectedItem?.path === f.path;
                              return (
                                <div
                                  className={`file-row ${isSelected ? "selected" : ""}`}
                                  key={f.path}
                                  onClick={() => setSelectedItem(f)}
                                >
                                  <div className="file-row-main">
                                    <span className="list-thumb">
                                      {thumb ? (
                                        <img src={thumb} alt="" />
                                      ) : f.isImage ? (
                                        <ImageIcon size={14} color="var(--text-muted)" />
                                      ) : (
                                        <span style={{ fontSize: 9, color: "var(--text-muted)" }}>
                                          {f.shortName.split(".").pop()?.toUpperCase() ?? "PL"}
                                        </span>
                                      )}
                                    </span>
                                    <div style={{ minWidth: 0, flex: 1 }}>
                                      <div className="file-path" title={f.path}>
                                        {f.path.replace("assets/minecraft/", "")}
                                      </div>
                                      <div className="file-owner">
                                        {packNameByPath.get(winner) ?? winner}
                                      </div>
                                    </div>
                                  </div>
                                  <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
                                    {f.isImage && (
                                      <button
                                        className="btn btn-icon btn-ghost"
                                        title="Powiększ teksturę"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          onPreviewImage(winner, f.path);
                                        }}
                                      >
                                        <Eye size={13} />
                                      </button>
                                    )}
                                    {f.packs.length > 1 && (
                                      <select
                                        className="select"
                                        style={{ fontSize: 11, padding: "2px 6px", maxWidth: 150 }}
                                        value={override}
                                        onClick={(e) => e.stopPropagation()}
                                        onChange={(e) => setFileOverride(f.path, e.target.value)}
                                      >
                                        <option value="">Domyślne</option>
                                        {f.packs.map((pp) => (
                                          <option key={pp} value={pp}>
                                            {packNameByPath.get(pp) ?? pp}
                                          </option>
                                        ))}
                                      </select>
                                    )}
                                  </div>
                                </div>
                              );
                            })
                          )}

                          {remaining > 0 && (
                            <div style={{ display: "flex", justifyContent: "center", paddingTop: 10 }}>
                              <button
                                className="btn btn-sm"
                                onClick={() =>
                                  setCategoryLimits((prev) => ({
                                    ...prev,
                                    [cat.id]: limit + CATEGORY_STEP,
                                  }))
                                }
                              >
                                Pokaż więcej (+{Math.min(remaining, CATEGORY_STEP)} z {remaining})
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </section>

          {/* Right: Spotlight Preview + Summary */}
          <section className="panel">
            <div className="panel-header">
              <h2>Podgląd miksu</h2>
            </div>
            <div className="panel-body">
              {/* Spotlight Preview */}
              <div className="spotlight-card">
                {selectedItem ? (
                  <>
                    <div className="spotlight-stage">
                      {selectedThumb ? (
                        <img src={selectedThumb} alt={selectedItem.shortName} />
                      ) : selectedItem.isImage ? (
                        <ImageIcon size={36} color="var(--text-muted)" />
                      ) : (
                        <span className="asset-ext" style={{ fontSize: 16 }}>
                          {selectedItem.shortName.split(".").pop()?.toUpperCase() ?? "PLIK"}
                        </span>
                      )}
                    </div>
                    <div className="spotlight-meta">
                      <div className="spotlight-name">{selectedItem.shortName}</div>
                      <div className="spotlight-path" title={selectedItem.path}>
                        {selectedItem.path.replace("assets/minecraft/", "")}
                      </div>
                      <div style={{ marginTop: 6, fontSize: 12, color: "var(--accent-emerald)" }}>
                        Wygrywa: <strong>{selectedWinner ? (packNameByPath.get(selectedWinner) ?? selectedWinner) : ""}</strong>
                      </div>
                    </div>

                    {selectedItem.packs.length > 1 && (
                      <div className="compare-strip">
                        <div className="field-label" style={{ marginBottom: 6 }}>
                          Porównaj warianty ({selectedItem.packs.length})
                        </div>
                        <div className="compare-grid">
                          {selectedItem.packs.map((pp) => {
                            const thumb = selectedItem.isImage ? thumbCache[previewKey(pp, selectedItem.path)] : undefined;
                            const isWinner = selectedWinner === pp;
                            return (
                              <button
                                key={pp}
                                type="button"
                                className={`compare-item ${isWinner ? "winner" : ""}`}
                                onClick={() => setFileOverride(selectedItem.path, pp)}
                                title={`Wybierz z: ${packRawNameByPath.get(pp) ?? pp}`}
                              >
                                <span className="compare-thumb">
                                  {thumb ? <img src={thumb} alt="" /> : <ImageIcon size={16} color="var(--text-muted)" />}
                                </span>
                                <span className="compare-label">{packNameByPath.get(pp) ?? pp}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="spotlight-empty">
                    <ImageIcon size={24} color="var(--text-muted)" />
                    <div>Rozwiń kategorię i kliknij teksturę, żeby zobaczyć powiększenie i porównać paczki obok siebie.</div>
                  </div>
                )}
              </div>

              <div className="stat-grid" style={{ marginTop: 14 }}>
                <div className="stat-tile">
                  <div className="stat-value" style={{ color: "var(--accent-emerald)" }}>
                    {preview?.totalFiles ?? 0}
                  </div>
                  <div className="stat-label">Plików w wyniku</div>
                </div>
                <div className="stat-tile">
                  <div className="stat-value">{formatBytes(preview?.totalBytes ?? 0)}</div>
                  <div className="stat-label">Szac. rozmiar</div>
                </div>
                <div className="stat-tile">
                  <div className="stat-value" style={{ color: "var(--accent-amber)" }}>
                    {preview?.conflictCount ?? 0}
                  </div>
                  <div className="stat-label">Konfliktów</div>
                </div>
                <div className="stat-tile">
                  <div className="stat-value" style={{ color: "var(--accent-sky)" }}>
                    {preview?.convertedPaths ?? 0}
                  </div>
                  <div className="stat-label">Ścieżek conv.</div>
                </div>
              </div>

              <div style={{ marginTop: 16 }}>
                <div className="field-label" style={{ marginBottom: 8 }}>
                  Wygrane konflikty (kliknij, aby podejrzeć)
                </div>
                {preview && preview.sampleConflicts.length > 0 ? (
                  <div style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: 260, overflowY: "auto" }}>
                    {preview.sampleConflicts.map((c) => (
                      <button
                        type="button"
                        key={c.path}
                        className="conflict-card"
                        onClick={() => handleSelectConflict(c.path)}
                      >
                        <div className="file-path">{c.path.replace("assets/minecraft/", "")}</div>
                        <div style={{ color: "var(--accent-emerald)", marginTop: 2, fontSize: 11.5 }}>
                          → {packNameByPath.get(c.winner) ?? c.winner}
                        </div>
                      </button>
                    ))}
                  </div>
                ) : (
                  <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                    Brak konfliktów między wybranymi plikami.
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
