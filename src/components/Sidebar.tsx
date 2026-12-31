import {
  ArrowLeftRight,
  Box,
  Compass,
  Disc3,
  Film,
  FolderOpen,
  Grid2x2,
  Heart,
  Image as ImageIcon,
  Layers,
  LayoutGrid,
  Monitor,
  Paintbrush,
  Save,
  Search,
  Shield,
  ShieldCheck,
  ShieldHalf,
  Sparkles,
  Sun,
  Type,
  User,
  WandSparkles,
} from "lucide-react";
import type { ActiveView } from "../types";

interface SidebarProps {
  activeView: ActiveView;
  onSelect: (view: ActiveView) => void;
  loadedPackCount: number;
  mcDir: string | null;
  tauriMode: boolean;
  onScanMcDir: () => void;
  onOpenPalette: () => void;
}

export function Sidebar({
  activeView,
  onSelect,
  loadedPackCount,
  mcDir,
  tauriMode,
  onScanMcDir,
  onOpenPalette,
}: SidebarProps) {
  return (
    <aside className="sidebar">
      <div className="brand">
        <div className="brand-mark" aria-hidden="true">
          <img src="/logo.svg" alt="RCraft" className="brand-logo" />
        </div>
        <div>
          <div className="brand-title">RCraft</div>
          <div className="brand-sub">Studio paczek · v0.1</div>
        </div>
      </div>

      <button className="palette-trigger" onClick={onOpenPalette} title="Szybkie przełączanie (Ctrl+K)">
        <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <Search size={14} />
          <span>Szukaj narzędzia...</span>
        </span>
        <kbd>Ctrl+K</kbd>
      </button>

      <nav className="nav-list" aria-label="Nawigacja główna">
        <div className="nav-section-label first">Rdzeń</div>

        <button
          className={`nav-item ${activeView === "mixer" ? "active" : ""}`}
          onClick={() => onSelect("mixer")}
        >
          <span className="nav-item-left">
            <Layers size={15} />
            <span>Mikser Paczek</span>
          </span>
          <span className="nav-badge">{loadedPackCount}</span>
        </button>

        <button
          className={`nav-item ${activeView === "converter" ? "active" : ""}`}
          onClick={() => onSelect("converter")}
        >
          <span className="nav-item-left">
            <ArrowLeftRight size={15} />
            <span>Konwerter Wersji</span>
          </span>
          <span className="nav-badge">1.8+</span>
        </button>

        <button
          className={`nav-item ${activeView === "diagnostics" ? "active" : ""}`}
          onClick={() => onSelect("diagnostics")}
        >
          <span className="nav-item-left">
            <ShieldCheck size={15} />
            <span>Diagnostyka Paczek</span>
          </span>
          <span className="nav-badge accent">NOWE</span>
        </button>

        <div className="nav-section-label">Kreatory 2D i PvP</div>

        <button
          className={`nav-item ${activeView === "overlays" ? "active" : ""}`}
          onClick={() => onSelect("overlays")}
        >
          <span className="nav-item-left">
            <Shield size={15} />
            <span>Nakładki PvP</span>
          </span>
        </button>

        <button
          className={`nav-item ${activeView === "totem" ? "active" : ""}`}
          onClick={() => onSelect("totem")}
        >
          <span className="nav-item-left">
            <Sparkles size={15} />
            <span>Totem ze skina</span>
          </span>
        </button>

        <button
          className={`nav-item ${activeView === "particles" ? "active" : ""}`}
          onClick={() => onSelect("particles")}
        >
          <span className="nav-item-left">
            <WandSparkles size={15} />
            <span>Krytyki / Particles</span>
          </span>
        </button>

        <button
          className={`nav-item ${activeView === "armor" ? "active" : ""}`}
          onClick={() => onSelect("armor")}
        >
          <span className="nav-item-left">
            <ShieldHalf size={15} />
            <span>Zbroje PvP</span>
          </span>
        </button>

        <button
          className={`nav-item ${activeView === "paintings" ? "active" : ""}`}
          onClick={() => onSelect("paintings")}
        >
          <span className="nav-item-left">
            <ImageIcon size={15} />
            <span>Obrazy</span>
          </span>
        </button>

        <button
          className={`nav-item ${activeView === "panorama" ? "active" : ""}`}
          onClick={() => onSelect("panorama")}
        >
          <span className="nav-item-left">
            <Compass size={15} />
            <span>Tło menu (Panorama)</span>
          </span>
        </button>

        <button
          className={`nav-item ${activeView === "gui" ? "active" : ""}`}
          onClick={() => onSelect("gui")}
        >
          <span className="nav-item-left">
            <LayoutGrid size={15} />
            <span>GUI / Ekwipunek</span>
          </span>
        </button>

        <div className="nav-section-label">Wygląd i Audio</div>

        <button
          className={`nav-item ${activeView === "glints" ? "active" : ""}`}
          onClick={() => onSelect("glints")}
        >
          <span className="nav-item-left">
            <Sun size={15} />
            <span>Glinty (Połysk)</span>
          </span>
        </button>

        <button
          className={`nav-item ${activeView === "hud" ? "active" : ""}`}
          onClick={() => onSelect("hud")}
        >
          <span className="nav-item-left">
            <Heart size={15} />
            <span>HUD / Celownik</span>
          </span>
        </button>

        <button
          className={`nav-item ${activeView === "animations" ? "active" : ""}`}
          onClick={() => onSelect("animations")}
        >
          <span className="nav-item-left">
            <Film size={15} />
            <span>Animacje GIF</span>
          </span>
        </button>

        <button
          className={`nav-item ${activeView === "sky" ? "active" : ""}`}
          onClick={() => onSelect("sky")}
        >
          <span className="nav-item-left">
            <Sun size={15} />
            <span>Niebo / Skybox</span>
          </span>
        </button>

        <button
          className={`nav-item ${activeView === "discs" ? "active" : ""}`}
          onClick={() => onSelect("discs")}
        >
          <span className="nav-item-left">
            <Disc3 size={15} />
            <span>Płyty muzyczne</span>
          </span>
        </button>

        <button
          className={`nav-item ${activeView === "fonts" ? "active" : ""}`}
          onClick={() => onSelect("fonts")}
        >
          <span className="nav-item-left">
            <Type size={15} />
            <span>Czcionki</span>
          </span>
        </button>

        <button
          className={`nav-item ${activeView === "loading" ? "active" : ""}`}
          onClick={() => onSelect("loading")}
        >
          <span className="nav-item-left">
            <Monitor size={15} />
            <span>Ekran ładowania</span>
          </span>
        </button>

        <div className="nav-section-label">Edytory i Shadery</div>

        <button
          className={`nav-item ${activeView === "outline" ? "active" : ""}`}
          onClick={() => onSelect("outline")}
        >
          <span className="nav-item-left">
            <Box size={15} />
            <span>Obrys bloków</span>
          </span>
        </button>

        <button
          className={`nav-item ${activeView === "texturepack" ? "active" : ""}`}
          onClick={() => onSelect("texturepack")}
        >
          <span className="nav-item-left">
            <Paintbrush size={15} />
            <span>Edytor Tekstur</span>
          </span>
        </button>

        <button
          className={`nav-item ${activeView === "skins" ? "active" : ""}`}
          onClick={() => onSelect("skins")}
        >
          <span className="nav-item-left">
            <User size={15} />
            <span>Kreator Skinów 3D</span>
          </span>
        </button>

        <div className="nav-section-label">Inne</div>

        <button
          className={`nav-item ${activeView === "creators" ? "active" : ""}`}
          onClick={() => onSelect("creators")}
        >
          <span className="nav-item-left">
            <Grid2x2 size={15} />
            <span>Wszystkie kreatory</span>
          </span>
          <span className="nav-badge">19/19</span>
        </button>

        <button
          className={`nav-item ${activeView === "profiles" ? "active" : ""}`}
          onClick={() => onSelect("profiles")}
        >
          <span className="nav-item-left">
            <Save size={15} />
            <span>Profile</span>
          </span>
        </button>
      </nav>

      <div className="sidebar-footer">
        {mcDir && (
          <button
            className="btn btn-sm"
            style={{ justifyContent: "flex-start" }}
            onClick={onScanMcDir}
            title={mcDir}
          >
            <FolderOpen size={14} />
            <span>Wczytaj .minecraft</span>
          </button>
        )}

        <div className="offline-pill">
          <span className={`status-dot ${tauriMode ? "" : "warn"}`} />
          <div>
            <div style={{ fontWeight: 600, color: "var(--text-primary)" }}>
              {tauriMode ? "Tryb offline (Rust)" : "Podgląd UI (przeglądarka)"}
            </div>
            <div style={{ fontSize: 11, color: "var(--text-muted)", display: "flex", alignItems: "center", gap: 4 }}>
              <ShieldCheck size={11} />
              <span>Pliki zostają lokalnie</span>
            </div>
          </div>
        </div>
      </div>
    </aside>
  );
}
