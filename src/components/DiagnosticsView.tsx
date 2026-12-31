import { useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  FolderOpen,
  Info,
  ShieldCheck,
  Sparkles,
  Wrench,
} from "lucide-react";
import {
  cleanRepack,
  pickPackFolder,
  pickPackZip,
  pickSaveOutput,
  revealInExplorer,
} from "../api";
import type { ExportFormat, PackDiagnostics } from "../types";
import { diagnosePack } from "../api";

interface DiagnosticsViewProps {
  tauriMode: boolean;
  onToast: (kind: "success" | "error", text: string) => void;
  onOpenConverter: () => void;
}

export function DiagnosticsView({ tauriMode, onToast, onOpenConverter }: DiagnosticsViewProps) {
  const [diag, setDiag] = useState<PackDiagnostics | null>(null);
  const [busy, setBusy] = useState(false);
  const [cleanFormat, setCleanFormat] = useState<ExportFormat>("zip");
  const [lastCleanPath, setLastCleanPath] = useState<string | null>(null);

  const runCheck = async (path: string) => {
    setBusy(true);
    setLastCleanPath(null);
    try {
      const res = await diagnosePack(path);
      setDiag(res);
      onToast(
        res.score >= 80 ? "success" : "error",
        `Diagnostyka „${res.packName}”: wynik ${res.score}/100 (${res.issues.length} uwag).`
      );
    } catch (err) {
      onToast("error", `Błąd diagnostyki: ${String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const handlePickZip = async () => {
    if (!tauriMode) {
      onToast("error", "Diagnostyka działa w aplikacji desktopowej RCraft.");
      return;
    }
    const picked = await pickPackZip();
    if (picked?.[0]) await runCheck(picked[0]);
  };

  const handlePickFolder = async () => {
    if (!tauriMode) {
      onToast("error", "Diagnostyka działa w aplikacji desktopowej RCraft.");
      return;
    }
    const dir = await pickPackFolder();
    if (dir) await runCheck(dir);
  };

  const handleCleanRepack = async () => {
    if (!tauriMode || !diag) return;
    const out = await pickSaveOutput(`${diag.packName}-clean`, cleanFormat);
    if (!out) return;
    setBusy(true);
    try {
      const res = await cleanRepack(diag.packPath, out, cleanFormat);
      setLastCleanPath(res.outputPath);
      onToast("success", res.summary);
    } catch (err) {
      onToast("error", `Błąd czyszczenia paczki: ${String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const scoreColor =
    !diag ? "var(--text-muted)" : diag.score >= 85 ? "#84cc16" : diag.score >= 60 ? "#ebb26b" : "#d96b52";

  return (
    <>
      <header className="topbar">
        <div className="topbar-title">
          <h1>Diagnostyka Paczek</h1>
          <p>Wykrywa uszkodzone JSON-y, UTF-8 BOM, śmieci (<code>.lisia-nora</code>, <code>__MACOSX</code>), wielkie litery i złe wersje ścieżek</p>
        </div>
        <div className="topbar-actions">
          <button className="btn" disabled={busy} onClick={handlePickFolder}>
            <FolderOpen size={15} />
            <span>Sprawdź folder</span>
          </button>
          <button className="btn btn-primary" disabled={busy} onClick={handlePickZip}>
            <ShieldCheck size={15} />
            <span>{busy ? "Skanowanie..." : "Sprawdź plik .zip"}</span>
          </button>
        </div>
      </header>

      <div className="scroll-content">
        {!diag ? (
          <div className="panel">
            <div className="panel-body">
              <div className="empty-state">
                <ShieldCheck size={36} color="var(--accent-emerald)" />
                <h3>Wybierz paczkę zasobów do pełnej kontroli</h3>
                <p>
                  RCraft przeskanuje archiwum bez jego modyfikacji: sprawdzi <code>pack.mcmeta</code>,
                  wszystkie pliki <code>.json</code>, znaczniki <code>UTF-8 BOM</code>, śmieci systemowe,
                  wielkie litery w <code>assets/</code> oraz zgodność folderów z wersją Minecrafta.
                </p>
                <div style={{ display: "flex", gap: 10, marginTop: 6 }}>
                  <button className="btn btn-primary" onClick={handlePickZip}>
                    <ShieldCheck size={15} />
                    <span>Wybierz .zip</span>
                  </button>
                  <button className="btn" onClick={handlePickFolder}>
                    <FolderOpen size={15} />
                    <span>Wybierz folder</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <section className="panel">
              <div className="panel-header">
                <h2>
                  <ShieldCheck size={16} color={scoreColor} />
                  <span>{diag.packName}</span>
                </h2>
                <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                  <div className="segmented">
                    <button className={cleanFormat === "zip" ? "active" : ""} onClick={() => setCleanFormat("zip")}>.zip</button>
                    <button className={cleanFormat === "directory" ? "active" : ""} onClick={() => setCleanFormat("directory")}>Folder</button>
                  </div>
                  <button className="btn btn-primary" disabled={busy} onClick={handleCleanRepack}>
                    <Sparkles size={14} />
                    <span>Wyczyść i zapisz kopię</span>
                  </button>
                  <button className="btn" onClick={onOpenConverter}>
                    <Wrench size={14} />
                    <span>Konwerter</span>
                  </button>
                </div>
              </div>
              <div className="panel-body">
                <div className="diag-stats">
                  <div className="diag-stat-card">
                    <span className="diag-score" style={{ color: scoreColor }}>{diag.score}/100</span>
                    <span className="field-label">Ocena zdrowia</span>
                  </div>
                  <div className="diag-stat-card">
                    <strong style={{ fontSize: 18 }}>{diag.detectedVersion}</strong>
                    <span className="field-label">Format: {diag.packFormat ?? "brak"}</span>
                  </div>
                  <div className="diag-stat-card">
                    <strong style={{ fontSize: 18 }}>{diag.totalFiles}</strong>
                    <span className="field-label">Czystych plików</span>
                  </div>
                  <div className="diag-stat-card">
                    <strong style={{ fontSize: 18, color: diag.junkFilesCount > 0 ? "#ebb26b" : "#84cc16" }}>
                      {diag.junkFilesCount}
                    </strong>
                    <span className="field-label">Śmieci / znaczniki</span>
                  </div>
                  <div className="diag-stat-card">
                    <strong style={{ fontSize: 18, color: diag.invalidJsonCount > 0 ? "#d96b52" : "#84cc16" }}>
                      {diag.invalidJsonCount}
                    </strong>
                    <span className="field-label">Błędy JSON</span>
                  </div>
                  <div className="diag-stat-card">
                    <strong style={{ fontSize: 18, color: diag.uppercaseAssetCount > 0 ? "#ebb26b" : "#84cc16" }}>
                      {diag.uppercaseAssetCount}
                    </strong>
                    <span className="field-label">Złe nazwy ścieżek</span>
                  </div>
                </div>

                {lastCleanPath && (
                  <div className="notice-item ok" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
                    <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <CheckCircle2 size={15} />
                      <span>Zapisano czystą kopię: <code>{lastCleanPath}</code></span>
                    </span>
                    <button className="btn btn-sm" onClick={() => revealInExplorer(lastCleanPath)}>
                      <FolderOpen size={13} />
                      <span>Pokaż w folderze</span>
                    </button>
                  </div>
                )}
              </div>
            </section>

            <section className="panel">
              <div className="panel-header">
                <h2><span>Wyniki kontroli ({diag.issues.length})</span></h2>
              </div>
              <div className="panel-body">
                {diag.issues.length === 0 ? (
                  <div className="notice-item ok" style={{ display: "flex", gap: 8, alignItems: "center" }}>
                    <CheckCircle2 size={16} />
                    <span>Idealnie! Nie znaleziono żadnych błędów, śmieci ani niezgodności wersji.</span>
                  </div>
                ) : (
                  <div className="diag-issue-list">
                    {diag.issues.map((issue, idx) => (
                      <div key={idx} className={`diag-issue ${issue.severity}`}>
                        <div className="diag-issue-icon">
                          {issue.severity === "error" ? (
                            <AlertCircle size={16} color="#d96b52" />
                          ) : issue.severity === "warning" ? (
                            <AlertTriangle size={16} color="#ebb26b" />
                          ) : (
                            <Info size={16} color="#b98f61" />
                          )}
                        </div>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 600, color: "var(--text-primary)" }}>{issue.title}</div>
                          <div style={{ fontSize: 12.5, color: "var(--text-secondary)", marginTop: 2 }}>{issue.detail}</div>
                          {issue.path && (
                            <code className="diag-issue-path">{issue.path}</code>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {diag.junkSamples.length > 0 && (
                  <div style={{ marginTop: 8 }}>
                    <div className="field-label" style={{ marginBottom: 6 }}>Przykłady wykrytych śmieci do usunięcia:</div>
                    <div className="tag-row">
                      {diag.junkSamples.map((s) => (
                        <span className="mini-tag" key={s}>{s}</span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </section>
          </div>
        )}
      </div>
    </>
  );
}
