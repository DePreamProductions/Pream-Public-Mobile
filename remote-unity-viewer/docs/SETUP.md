# Einrichtung

## 1. Voraussetzungen

| | |
|---|---|
| Rechner | Windows 10/11, macOS 12+ oder Linux mit X11 |
| Python | 3.10 oder neuer |
| Unity | Unity Hub mit mindestens einer Editor-Version (nur für den Projektstart nötig) |
| Handy | Beliebiger moderner Browser (Safari 15+, Chrome, Firefox) |

## 2. Installation

```bash
git clone <dieses-repo>
cd Pream-Public-Mobile/remote-unity-viewer
```

**Windows:** `start.bat` doppelklicken oder im Terminal ausführen.
**macOS/Linux:** `./start.sh`

Das Skript legt beim ersten Lauf eine virtuelle Umgebung an und installiert die
Abhängigkeiten. Danach startet der Agent und zeigt:

```
====================================================================
  Remote Unity Viewer 1.0.0
====================================================================
  Token      : mxfrS9pzaeUvVGN-xWhQkaYutV6n3VH6
  Adressen   :
    http://192.168.1.42:8765/?t=mxfrS9pzaeUvVGN-xWhQkaYutV6n3VH6
```

darunter einen QR-Code. Mit der Handykamera scannen – die Seite öffnet sich und
speichert den Token. Ab dann reicht `http://192.168.1.42:8765`.

> **Auf den Homescreen legen:** Im Browsermenü „Zum Home-Bildschirm hinzufügen“.
> Die App startet dann im Vollbild ohne Adressleiste.

## 3. Betriebssystem-spezifische Freigaben

### Windows
Beim ersten Start fragt die Windows-Firewall nach einer Freigabe – **private
Netzwerke** erlauben. Sonst ist der Rechner im WLAN nicht erreichbar.

### macOS
macOS verlangt zwei Berechtigungen unter *Systemeinstellungen → Datenschutz &
Sicherheit*:

- **Bildschirmaufnahme** – sonst bleibt das Bild schwarz
- **Bedienungshilfen** – sonst funktioniert die Fernsteuerung nicht

Beide für das Programm freigeben, mit dem du den Agenten startest (Terminal,
iTerm oder Python). Nach dem Erteilen das Terminal neu starten.

### Linux
Funktioniert unter X11. Unter Wayland kann `mss` den Bildschirm nicht lesen –
dann die Sitzung auf X11 umstellen (bei GDM im Login-Screen wählbar).

## 4. Projekte finden

Projekte aus der Unity-Hub-Liste erscheinen automatisch. Eigene Ordner
hinzufügen:

```bash
python run_host.py --add-root "D:\Unity\Projekte" --add-root "C:\Games"
```

Das wird in der Konfiguration gespeichert und gilt ab dann immer. Durchsucht
werden bis zu drei Ebenen tief; `Library`, `Temp`, `node_modules` usw. werden
übersprungen.

Ein Projekt lässt sich nur starten, wenn die passende Editor-Version installiert
ist. Im Handy zeigt ein grünes Versions-Abzeichen an, dass es klappt.

## 5. Unterwegs erreichbar machen

### Empfohlen: Tailscale

Kostenlos, kein Portforwarding, Ende-zu-Ende verschlüsselt.

1. [Tailscale](https://tailscale.com/download) auf dem Rechner installieren und anmelden
2. Tailscale-App auf dem Handy installieren, gleiches Konto
3. Auf dem Rechner die Tailscale-IP anzeigen: `tailscale ip -4` → z. B. `100.101.102.103`
4. Am Handy `http://100.101.102.103:8765/?t=DEIN_TOKEN` öffnen

Optional mit HTTPS (nötig, damit sich die PWA installieren lässt):

```bash
tailscale serve --bg 8765
```

Dann läuft alles über `https://<rechnername>.<tailnet>.ts.net`.

### Nicht empfohlen: Port im Router freigeben

Damit steht der Dienst im offenen Internet. Wenn es doch sein muss: langen Token
verwenden, einen ungewöhnlichen Port wählen und einen HTTPS-Reverse-Proxy
(Caddy, nginx) davorsetzen. Ohne HTTPS wird der Token im Klartext übertragen.

## 6. Autostart einrichten

**Windows (Aufgabenplanung):** Neue Aufgabe → „Bei Anmeldung“ →
Programm `C:\...\remote-unity-viewer\start.bat`, „Nur ausführen wenn angemeldet“
aktiviert lassen (sonst gibt es keinen Bildschirm zum Aufnehmen).

**macOS:** `~/Library/LaunchAgents/de.pream.unityviewer.plist` mit
`ProgramArguments` auf `start.sh`, `RunAtLoad` = true.

**Linux (systemd, Benutzerdienst):**

```ini
# ~/.config/systemd/user/unity-viewer.service
[Unit]
Description=Remote Unity Viewer
[Service]
ExecStart=%h/Pream-Public-Mobile/remote-unity-viewer/start.sh
Restart=on-failure
[Install]
WantedBy=default.target
```

```bash
systemctl --user enable --now unity-viewer
```

## 7. Einstellungen

Konfiguration liegt in `~/.remote-unity-viewer/config.json` und wird bei
Änderungen im Handy automatisch aktualisiert.

| Argument | Wirkung |
|---|---|
| `--port 9000` | Anderer Port |
| `--host 127.0.0.1` | Nur lokal erreichbar |
| `--no-input` | Nur zuschauen, keine Fernsteuerung |
| `--new-token` | Neuen Token erzeugen |
| `--fps 10 --quality 45 --width 960` | Startwerte für die Bildübertragung |
| `--monitor 2` | Zweiter Monitor |
| `--synthetic` | Testbild statt echter Aufnahme (zum Ausprobieren) |

## 8. Fehlerbehebung

**Bild bleibt schwarz / „Testbild“ im Bild**
Kein Bildschirm gefunden. Unter macOS die Bildschirmaufnahme freigeben, unter
Linux auf X11 wechseln. Bei Fernwartung ohne angemeldeten Benutzer gibt es
keinen Bildschirm zum Aufnehmen.

**„Steuerung ist am Rechner deaktiviert“**
Entweder `--no-input` gesetzt, oder `pynput` fehlt bzw. hat keine Berechtigung.
Unter macOS: Bedienungshilfen freigeben. Prüfen mit:
`python -c "import pynput; print(pynput.mouse.Controller().position)"`

**Handy findet den Rechner nicht**
Beide im selben WLAN? Firewall-Freigabe erteilt? Gastnetze trennen Geräte oft
voneinander. Test am Rechner selbst: `http://127.0.0.1:8765`.

**Ruckelt oder verbraucht zu viel Datenvolumen**
Im Einstellungsmenü Bildrate auf 5–10 fps, Qualität auf 40 und Breite auf 960
stellen. „Standbilder überspringen“ aktiviert lassen – im Unity-Editor bewegt
sich meist nichts, dann fließen fast keine Daten.

**Klicks landen an der falschen Stelle**
Tritt bei Windows-Skalierung über 100 % auf, wenn der Agent nicht DPI-fähig
gestartet wurde. Der Agent setzt das selbst; falls es doch klemmt, in den
Anzeigeeinstellungen die Skalierung auf 100 % stellen oder den Agenten neu
starten.

**Tasten bleiben hängen**
Sollte nicht passieren – gehaltene Tasten werden bei Verbindungsabbruch und nach
5 Sekunden Funkstille automatisch gelöst. Notfalls „Tasten lösen“ im Handy.
