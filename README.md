# RCraft

<p align="center">
  <img src="public/logo.svg" alt="Logo RCraft" width="180">
</p>

<p align="center"><strong>Offline studio do tworzenia i edycji paczek zasobów Minecraft Java Edition.</strong></p>

RCraft łączy mikser paczek, konwerter wersji oraz 17 kreatorów w jednej aplikacji desktopowej. Interfejs działa w React i TypeScript, a operacje na paczkach wykonuje lokalny silnik Rust zbudowany w Tauri 2. Pliki użytkownika pozostają na komputerze.

## Funkcje

### Mikser i konwerter

- **Mikser Paczek** — wczytuje ZIP-y i foldery, pozwala wybierać źródło całych kategorii lub pojedynczych plików, pokazuje konflikty i zapisuje wynik jako ZIP albo folder. Obsługuje profile miksu.
- **Konwerter Wersji** — przenosi paczki między formatami Minecrafta od 1.8 do 1.21.11 i 26.1, mapuje zmienione ścieżki, aktualizuje `pack.mcmeta`, HUD oraz tekstury glintu.

### Kreatory wyglądu i PvP

- **Nakładki PvP** — mini totem, niska tarcza, niższy ogień i większe perły Endermana.
- **Totem ze skina** — tworzy teksturę totemu z pliku skina; dostępne są widoki całej postaci, popiersia i głowy.
- **Krytyki / particles** — zmienia kształt i kolory cząsteczek trafień krytycznych oraz zaklętych.
- **Zbroje PvP** — generuje ikony i tekstury warstw zbroi z wyborem materiału, kolorów, zdobień i konturu.
- **Obrazy** — dopasowuje własną grafikę do proporcji wybranego obrazu z Minecrafta.
- **Panorama menu** — przygotowuje sześć ścian panoramy z grafiki lub gotowego motywu oraz ustawieniami rozmycia i jasności.
- **GUI / Ekwipunek** — tworzy tła ekwipunku, skrzyni, stołu rzemieślniczego i pieca.
- **Płyty muzyczne** — dodaje własny dźwięk do wybranej płyty i generuje pliki zasobów; konwersja formatów innych niż OGG wymaga lokalnego FFmpeg.

### Kreatory efektów i interfejsu

- **Glinty** — generuje wzory połysku zaklętych przedmiotów i zbroi w wybranych kolorach.
- **HUD / Celownik** — przygotowuje celownik oraz elementy HUD z wyborem stylu i kolorów.
- **Animacje GIF** — zamienia klatki GIF w animowaną teksturę PNG wraz z plikiem `.mcmeta`.
- **Niebo / Skybox** — generuje tekstury nieba, słońca i księżyca oraz opcjonalne pliki skyboxa OptiFine.
- **Czcionki** — tworzy atlas bitmapowy, w tym polskie znaki diakrytyczne, i plik `font/default.json`.
- **Ekran ładowania** — tworzy własny napis startowy oraz opcjonalne kolory ekranu i paska postępu.

### Edytory

- **Edytor Tekstur** — malowanie pikseli na płótnie z paletą, lustrem, pipetą, importem PNG i cofaniem zmian.
- **Kreator Skinów** — edycja tekstury skina 64×64 z wyborem klasycznych i slim ramion oraz presetami.
- **Obrys bloków** — generuje core shadery obrysu z ustawieniami koloru, grubości, krycia i animacji.

Wszystkie kreatory zapisujące paczki korzystają ze wspólnego eksportu. Filtr pomija `.lisia-nora` oraz pliki systemowe takie jak `Thumbs.db`, `desktop.ini`, `.DS_Store` i `__MACOSX`.

## Uruchamianie z kodu

Wymagane: Node.js 22+, Rust stable oraz narzędzia systemowe wymagane przez Tauri 2.

```bash
npm ci
npm run tauri dev
```

## Budowanie i sprawdzanie

```bash
npm run build
cargo test --workspace --exclude rcraft
cargo check --workspace
npm run tauri build
```

## Licencja

RCraft jest udostępniany na warunkach [Apache License 2.0](LICENSE).

## Pobieranie

Gotowe kompilacje RCraft są publikowane w sekcji [Releases](../../releases) dla:

- **Windows (x64)** — `.exe` (NSIS), `.msi`, portable `.zip`
- **macOS (Apple Silicon & Intel)** — `.dmg` (`aarch64` / `x64`), `.app.tar.gz`
- **Linux (Debian / Ubuntu / Fedora / uniwersalny)** — `.deb`, `.rpm`, `.AppImage`, portable `.tar.gz`
- **Arch Linux** — `.pkg.tar.zst` oraz `packaging/arch/PKGBUILD`
- **Flatpak** — `.flatpak` oraz manifest `packaging/flatpak/app.rcraft.desktop.yml`

