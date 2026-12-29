import { useState } from "react";
import {
  ArrowLeftRight,
  Box,
  Compass,
  Disc3,
  Film,
  Heart,
  Image,
  Layers,
  LayoutGrid,
  Monitor,
  Paintbrush,
  Shield,
  Sparkles,
  Sun,
  Type,
  User,
  WandSparkles,
  X,
} from "lucide-react";
import { CREATORS_CATALOG } from "../data/creators";
import type { ActiveView, CreatorModule } from "../types";

function renderCreatorIcon(icon: string) {
  const props = { size: 19 };
  switch (icon) {
    case "layers": return <Layers {...props} />;
    case "arrow-left-right": return <ArrowLeftRight {...props} />;
    case "shield": return <Shield {...props} />;
    case "sparkles": return <Sparkles {...props} />;
    case "image": return <Image {...props} />;
    case "compass": return <Compass {...props} />;
    case "layout-grid": return <LayoutGrid {...props} />;
    case "monitor": return <Monitor {...props} />;
    case "disc-3": return <Disc3 {...props} />;
    case "wand-sparkles": return <WandSparkles {...props} />;
    case "heart": return <Heart {...props} />;
    case "type": return <Type {...props} />;
    case "film": return <Film {...props} />;
    case "sun": return <Sun {...props} />;
    case "paintbrush": return <Paintbrush {...props} />;
    case "user": return <User {...props} />;
    case "box": return <Box {...props} />;
    default: return <Layers {...props} />;
  }
}

interface CreatorsHubViewProps {
  onNavigate: (view: ActiveView) => void;
}

export function CreatorsHubView({ onNavigate }: CreatorsHubViewProps) {
  const [filter, setFilter] = useState<"all" | "ready" | 2 | 3 | 4>("all");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<CreatorModule | null>(null);

  const items = CREATORS_CATALOG.filter((m) => {
    if (filter === "ready" && m.status !== "ready") return false;
    if (typeof filter === "number" && m.phase !== filter) return false;
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      m.name.toLowerCase().includes(q) ||
      m.summary.toLowerCase().includes(q) ||
      m.tags.some((t) => t.toLowerCase().includes(q))
    );
  });

  return (
    <>
      <header className="topbar">
        <div className="topbar-title">
          <h1>Wszystkie kreatory ({CREATORS_CATALOG.length})</h1>
          <p>Autorski hub narzędzi offline podpiętych pod jeden wspólny silnik paczek</p>
        </div>
        <input
          className="input"
          style={{ width: 250 }}
          placeholder="Szukaj np. totem, niebo, GUI..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </header>

      <div className="scroll-content">
        <div className="filter-bar">
          <div className="chip-row">
            <button className={`filter-chip ${filter === "all" ? "active" : ""}`} onClick={() => setFilter("all")}>
              Wszystkie ({CREATORS_CATALOG.length})
            </button>
            <button className={`filter-chip ${filter === "ready" ? "active" : ""}`} onClick={() => setFilter("ready")}>
              Gotowe teraz ({CREATORS_CATALOG.filter((c) => c.status === "ready").length})
            </button>
            <button className={`filter-chip ${filter === 2 ? "active" : ""}`} onClick={() => setFilter(2)}>
              Faza 2: 2D i PvP ({CREATORS_CATALOG.filter((c) => c.phase === 2).length})
            </button>
            <button className={`filter-chip ${filter === 3 ? "active" : ""}`} onClick={() => setFilter(3)}>
              Faza 3: Wygląd ({CREATORS_CATALOG.filter((c) => c.phase === 3).length})
            </button>
            <button className={`filter-chip ${filter === 4 ? "active" : ""}`} onClick={() => setFilter(4)}>
              Faza 4: 3D i shadery ({CREATORS_CATALOG.filter((c) => c.phase === 4).length})
            </button>
          </div>
        </div>

        <div className="creators-grid">
          {items.map((mod) => (
            <article
              key={mod.id}
              className={`creator-card ${mod.status === "ready" ? "ready" : ""}`}
              onClick={() => {
                if (mod.status === "ready" && mod.targetView) {
                  onNavigate(mod.targetView);
                } else {
                  setSelected(mod);
                }
              }}
            >
              <div className="creator-card-top">
                <div className={`creator-icon ${mod.accent}`}>{renderCreatorIcon(mod.icon)}</div>
                <span className={`status-tag ${mod.status}`}>
                  {mod.status === "ready" ? "Gotowe" : `Faza ${mod.phase}`}
                </span>
              </div>
              <h3>{mod.name}</h3>
              <p>{mod.summary}</p>
              <div className="tag-row">
                {mod.tags.map((t) => (
                  <span className="mini-tag" key={t}>
                    {t}
                  </span>
                ))}
              </div>
            </article>
          ))}
        </div>
      </div>

      {selected && (
        <div className="modal-backdrop" onClick={() => setSelected(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <div className={`creator-icon ${selected.accent}`}>{renderCreatorIcon(selected.icon)}</div>
                <div>
                  <h3 style={{ fontSize: 16 }}>{selected.name}</h3>
                  <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
                    Moduł zaplanowany na Fazę {selected.phase}
                  </span>
                </div>
              </div>
              <button className="btn btn-icon btn-ghost" onClick={() => setSelected(null)}>
                <X size={16} />
              </button>
            </div>
            <p style={{ color: "var(--text-secondary)", marginBottom: 14 }}>{selected.summary}</p>
            <div className="notice-list" style={{ marginTop: 0 }}>
              {selected.details.map((d, i) => (
                <div className="notice-item ok" key={i}>
                  {d}
                </div>
              ))}
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 16 }}>
              <button className="btn" onClick={() => setSelected(null)}>
                Zamknij
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
