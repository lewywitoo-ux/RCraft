import { FolderOpen, Save, Upload } from "lucide-react";
import type { MixProfile } from "../types";

interface ProfilesViewProps {
  profile: MixProfile;
  onSaveProfile: () => void;
  onLoadProfile: () => void;
  onOpenMixer: () => void;
}

export function ProfilesView({
  profile,
  onSaveProfile,
  onLoadProfile,
  onOpenMixer,
}: ProfilesViewProps) {
  const overrideCount = Object.keys(profile.fileOverrides).length;
  const catCount = Object.keys(profile.categorySources).length;

  return (
    <>
      <header className="topbar">
        <div className="topbar-title">
          <h1>Profile miksów</h1>
          <p>Zapisuj konfigurację swoich mieszanek w plikach JSON i wracaj do nich jednym kliknięciem</p>
        </div>
        <div className="topbar-actions">
          <button className="btn" onClick={onLoadProfile}>
            <Upload size={15} />
            <span>Wczytaj profil (.json)</span>
          </button>
          <button className="btn btn-primary" onClick={onSaveProfile}>
            <Save size={15} />
            <span>Zapisz obecny profil</span>
          </button>
        </div>
      </header>

      <div className="scroll-content">
        <section className="panel" style={{ maxWidth: 680 }}>
          <div className="panel-header">
            <h2>Aktywny profil w pamięci</h2>
          </div>
          <div className="panel-body">
            <div style={{ fontSize: 16, fontWeight: 700, marginBottom: 4 }}>
              {profile.name || "Bez nazwy"}
            </div>
            <div style={{ fontSize: 12.5, color: "var(--text-secondary)", marginBottom: 14 }}>
              Wersja docelowa: <code>{profile.targetVersionId}</code> · {profile.sourcePacks.length} paczek źródłowych · {catCount} przypisań kategorii · {overrideCount} nadpisań plików
            </div>

            {profile.sourcePacks.length > 0 ? (
              <div className="notice-list" style={{ marginTop: 0, marginBottom: 16 }}>
                {profile.sourcePacks.map((p, idx) => (
                  <div className="notice-item ok" key={p}>
                    <strong>#{idx + 1}</strong> <code>{p}</code>
                  </div>
                ))}
              </div>
            ) : (
              <div className="empty-box" style={{ marginBottom: 14 }}>
                <FolderOpen size={24} color="var(--text-muted)" />
                <div style={{ fontSize: 13 }}>
                  Dodaj paczki w Mikserze Paczek albo wczytaj wcześniej zapisany plik <code>.rcraft.json</code>.
                </div>
              </div>
            )}

            <button className="btn" onClick={onOpenMixer}>
              Przejdź do Miksera Paczek
            </button>
          </div>
        </section>
      </div>
    </>
  );
}
