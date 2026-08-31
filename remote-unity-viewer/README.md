# Remote Unity Viewer

Unity-Projekte auf dem Rechner zuhause vom Handy aus öffnen, den Bildschirm live
sehen und mit Touch, Maus- und Bewegungstasten steuern – unterwegs, ohne dass am
Rechner jemand sitzt.

```
   Handy (Browser)                        Rechner zuhause
  ┌────────────────┐   JPEG-Frames       ┌──────────────────────┐
  │  Web-App /PWA  │ ◄───────────────────│  Host-Agent (Python) │──► Unity Editor
  │  Touch, Stick, │   WebSocket         │  Aufnahme + Eingabe  │──► Bildschirm
  │  Play/Pause    │ ───────────────────►│  Projektstart        │
  └────────────────┘   Eingabe-Events    └──────────────────────┘
```

Der Rechner ist der Server. Auf dem Handy läuft nur eine Webseite – keine App,
kein App-Store, kein Build. Sie funktioniert auf iPhone und Android und lässt
sich als PWA auf den Homescreen legen.

## Was es kann

- **Live-Bild** des Rechners (ganzer Monitor oder frei gewählter Ausschnitt)
- **Touch als Maus** – zwei Modi:
  - *Direkt*: Tippen klickt genau an der Stelle (gut für die Game-Ansicht)
  - *Trackpad*: Wischen bewegt den Zeiger relativ (gut für präzise Editor-Arbeit)
  - Langes Drücken = Rechtsklick, zwei Finger = Scrollen, Ziehen = Drag
- **Bewegungssteuerung**: virtueller Stick (WASD) plus Space/Sprint/E/F
- **Unity-Kürzel** als Knöpfe: Play, Pause, Step, Speichern
- **Projekte starten**: findet Projekte über Unity Hub und eigene Ordner, startet
  sie mit der passenden Editor-Version
- **Bandbreite regelbar**: Bildrate, Qualität, Auflösung live verstellbar;
  Standbilder werden übersprungen, solange sich nichts bewegt
- **Tastensicherung**: gehaltene Tasten werden bei Verbindungsabbruch automatisch
  losgelassen – die Spielfigur rennt nicht endlos gegen die Wand

## Schnellstart

**Windows**

```bat
cd remote-unity-viewer
start.bat
```

**macOS / Linux**

```bash
cd remote-unity-viewer
./start.sh
```

Beim ersten Start wird ein Token erzeugt und ein QR-Code im Terminal angezeigt.
Diesen mit dem Handy scannen – fertig. Der Token wird im Handy gespeichert, das
Scannen ist also einmalig.

Projektordner dauerhaft hinzufügen:

```bash
python run_host.py --add-root "D:\Unity\Projekte"
```

## Unterwegs erreichbar

Im WLAN läuft alles rein lokal – kein Konto, kein fremder Server, kein Internet
nötig. Für unterwegs richtest du ein VPN **in deinem eigenen Router** ein: Dein
Handy ist dann virtuell im Heimnetz und der Viewer läuft unter derselben
Adresse wie zuhause. Kein Dienst einer fremden Firma dazwischen.

Zuerst prüfen, ob dein Anschluss das hergibt:

```bash
python run_host.py --netzcheck
```

Der Check fragt deinen Router im eigenen Netz nach seiner öffentlichen Adresse
und sagt dir klar, ob der Weg offen ist – die häufigste Hürde ist DS-Lite, wo
der Anbieter keine eigene öffentliche IPv4 herausgibt.

Schritt für Schritt: [docs/FERNZUGRIFF.md](docs/FERNZUGRIFF.md)

## Sicherheitshinweis

Wer den Token hat, kann den Rechner fernsteuern – Maus, Tastatur, alles. Den
Token also wie ein Passwort behandeln. Neuen Token erzeugen:

```bash
python run_host.py --new-token
```

Nur zuschauen, ohne Fernsteuerung:

```bash
python run_host.py --no-input
```

## Tests

```bash
pip install -r requirements-dev.txt
pytest
```

Die Browser-Tests in `tests/test_ui_e2e.py` überspringen sich selbst, wenn
Playwright oder Chromium fehlen.

## Doku

- [docs/SETUP.md](docs/SETUP.md) – Installation, Autostart, Fehlerbehebung
- [docs/FERNZUGRIFF.md](docs/FERNZUGRIFF.md) – Fernzugriff über den eigenen Router (WireGuard)
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) – Aufbau, Protokoll, Designentscheidungen
