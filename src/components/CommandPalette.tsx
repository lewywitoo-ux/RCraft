import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Search, X } from "lucide-react";
import type { ActiveView } from "../types";

export interface PaletteCommand {
  view: ActiveView;
  label: string;
  section: string;
  keywords: string;
}

export const PALETTE_COMMANDS: PaletteCommand[] = [
  { view: "mixer", label: "Mikser Paczek", section: "Rdzeń", keywords: "mix laczenie konflikty" },
  { view: "converter", label: "Konwerter Wersji", section: "Rdzeń", keywords: "1.8 1.21 26.1 konwertuj" },
  { view: "diagnostics", label: "Diagnostyka Paczek", section: "Rdzeń", keywords: "bledy json bom lisia-nora sprawdz napraw wyczysc" },
  { view: "overlays", label: "Nakładki PvP", section: "Kreatory", keywords: "niski ogien tarcza perly mini totem" },
  { view: "totem", label: "Totem ze skina", section: "Kreatory", keywords: "skin totem of undying" },
  { view: "particles", label: "Krytyki / Particles", section: "Kreatory", keywords: "czasteczki uderzenia crit enchant" },
  { view: "armor", label: "Zbroje PvP", section: "Kreatory", keywords: "diament netheryt helm klata buty" },
  { view: "paintings", label: "Obrazy", section: "Kreatory", keywords: "painting obrazek ramka" },
  { view: "panorama", label: "Tło menu (Panorama)", section: "Kreatory", keywords: "menu background cubemap" },
  { view: "gui", label: "GUI / Ekwipunek", section: "Kreatory", keywords: "skrzynia piec stol crafting inventory" },
  { view: "glints", label: "Glinty (Połysk)", section: "Kreatory", keywords: "enchant polysk" },
  { view: "hud", label: "HUD / Celownik", section: "Kreatory", keywords: "crosshair serca xp bar" },
  { view: "animations", label: "Animacje GIF", section: "Kreatory", keywords: "gif mcmeta klatki" },
  { view: "sky", label: "Niebo / Skybox", section: "Kreatory", keywords: "sun moon slonce ksiezyc optifine" },
  { view: "discs", label: "Płyty muzyczne", section: "Kreatory", keywords: "muzyka ogg mp3 ffmpeg disc" },
  { view: "fonts", label: "Czcionki", section: "Kreatory", keywords: "font bitmap polskie znaki" },
  { view: "loading", label: "Ekran ładowania", section: "Kreatory", keywords: "mojangstudios splash pasek" },
  { view: "outline", label: "Obrys bloków", section: "Edytory i Shadery", keywords: "shader rgb rainbow hitbox" },
  { view: "texturepack", label: "Edytor Tekstur (Pixel Art)", section: "Edytory i Shadery", keywords: "maluj pedzel wiadro 16x16 32x32" },
  { view: "skins", label: "Kreator Skinów 3D", section: "Edytory i Shadery", keywords: "skin 3d slim classic 64x64" },
  { view: "creators", label: "Wszystkie kreatory (19/19)", section: "Inne", keywords: "hub katalog" },
  { view: "profiles", label: "Profile miksu", section: "Inne", keywords: "zapisz wczytaj json" },
];

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  onSelect: (view: ActiveView) => void;
}

export function CommandPalette({ open, onClose, onSelect }: CommandPaletteProps) {
  const [query, setQuery] = useState("");
  const [selectedIdx, setSelectedIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return PALETTE_COMMANDS;
    return PALETTE_COMMANDS.filter(
      (c) =>
        c.label.toLowerCase().includes(q) ||
        c.section.toLowerCase().includes(q) ||
        c.keywords.toLowerCase().includes(q)
    );
  }, [query]);

  useEffect(() => {
    if (open) {
      setQuery("");
      setSelectedIdx(0);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  useEffect(() => {
    setSelectedIdx(0);
  }, [query]);

  if (!open) return null;

  const commit = (cmd: PaletteCommand | undefined) => {
    if (!cmd) return;
    onSelect(cmd.view);
    onClose();
  };

  return (
    <div className="modal-backdrop palette-backdrop" onClick={onClose}>
      <div className="palette-card" onClick={(e) => e.stopPropagation()}>
        <div className="palette-input-row">
          <Search size={17} color="var(--accent-emerald)" />
          <input
            ref={inputRef}
            className="palette-input"
            placeholder="Przejdź do narzędzia (np. diagnostyka, zbroje, 3D, GIF)..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                onClose();
              } else if (e.key === "ArrowDown") {
                e.preventDefault();
                setSelectedIdx((i) => Math.min(filtered.length - 1, i + 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setSelectedIdx((i) => Math.max(0, i - 1));
              } else if (e.key === "Enter") {
                e.preventDefault();
                commit(filtered[selectedIdx]);
              }
            }}
          />
          <button className="btn btn-icon btn-ghost" onClick={onClose} title="Zamknij (Esc)">
            <X size={16} />
          </button>
        </div>

        <div className="palette-list">
          {filtered.length === 0 ? (
            <div className="palette-empty">Brak wyników dla „{query}”</div>
          ) : (
            filtered.map((cmd, idx) => (
              <button
                key={cmd.view}
                className={`palette-item ${idx === selectedIdx ? "active" : ""}`}
                onMouseEnter={() => setSelectedIdx(idx)}
                onClick={() => commit(cmd)}
              >
                <div>
                  <div className="palette-item-label">{cmd.label}</div>
                  <div className="palette-item-section">{cmd.section}</div>
                </div>
                <ArrowRight size={14} />
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
