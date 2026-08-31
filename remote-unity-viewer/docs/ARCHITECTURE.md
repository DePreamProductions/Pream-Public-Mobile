# Aufbau

## Warum diese Variante

Zur Wahl standen eine native Handy-App, eine Desktop-Anwendung mit Server und
eine Weboberfläche. Es wurde die **Weboberfläche mit Python-Host-Agent**:

- keine App-Store-Freigabe, kein Signieren, kein Build – die Oberfläche ist
  reines HTML/CSS/JS und wird vom Agenten selbst ausgeliefert
- läuft auf iPhone und Android gleichermaßen, lässt sich als PWA installieren
- Bildschirmaufnahme und Eingabesimulation sind in Python plattformübergreifend
  gut gelöst (`mss`, `pynput`)
- Aktualisieren heißt: Agent neu starten. Kein Update auf dem Handy nötig.

Für die Übertragung wurde **JPEG über WebSocket** gewählt statt WebRTC. WebRTC
liefert bei Bewegtbild bessere Kompression, verlangt aber Signaling, ICE/STUN und
einen Video-Encoder – viel bewegliche Technik für einen Anwendungsfall, bei dem
das Bild meistens *still steht*. Ein Unity-Editor ändert sich zwischen zwei
Klicks gar nicht; deshalb bringt hier das Überspringen unveränderter Bilder mehr
als ein besserer Codec.

## Bestandteile

```
host/
  main.py       CLI, Banner, QR-Code, DPI-Einstellung, uvicorn-Start
  config.py     Konfiguration als JSON, Token-Erzeugung, Wertebereiche
  security.py   Token-Prüfung (zeitkonstant) + Sperre nach Fehlversuchen
  capture.py    Bildschirmaufnahme (mss) + JPEG-Kodierung + Testbild-Fallback
  inputs.py     Maus/Tastatur über pynput, Tastenfreigabe, gehaltene Tasten
  projects.py   Unity-Hub-Liste, Ordner-Scan, Editor-Suche, Projektstart
  streamer.py   Aufnahme-Thread, Abonnenten, Kreditfenster, Statistik
  server.py     FastAPI: REST + WebSocket
  web/          Oberfläche fürs Handy (kein Build-Schritt)
```

## Bildweg

```
mss.grab()  →  Prüfsumme  →  unverändert? → überspringen
                    │
                    ▼ verändert
              PIL: BGRA → RGB → verkleinern → JPEG
                    │
                    ▼
              an jeden Abonnenten mit freiem Kredit
```

Der Aufnahme-Thread läuft unabhängig vom Webserver. Er berechnet je Bild eine
Prüfsumme über jedes 61. Byte des Rohbildes – das erkennt zuverlässig, ob sich
etwas geändert hat, ohne das ganze Bild zu hashen. Ändert sich nichts, wird gar
nicht erst kodiert. Spätestens alle zwei Sekunden geht trotzdem ein Bild raus,
damit ein frisch verbundenes Handy nicht vor einem leeren Bild sitzt.

## Gegendruck über Kredite

Das Kernproblem beim Streamen auf ein Handy im Mobilfunknetz: Der Server
produziert Bilder schneller, als die Leitung sie wegträgt. Ohne Bremse wächst
eine Warteschlange veralteter Bilder, und die Anzeige läuft der Wirklichkeit
immer weiter hinterher.

Deshalb hat jeder Abonnent ein **Kreditfenster** (Standard: 2). Ein Bild
verbraucht einen Kredit; das Handy gibt ihn zurück, sobald es das Bild
tatsächlich gezeichnet hat (`{"t":"ack"}` aus `requestAnimationFrame`). Sind
keine Kredite frei, pausiert die Aufnahme. Eine langsame Leitung führt so zu
einer niedrigeren Bildrate statt zu wachsender Verzögerung. Die Warteschlange
fasst genau ein Bild – kommt ein neues, ersetzt es das ältere.

Nebeneffekt: Läuft die Seite im Hintergrund, feuert `requestAnimationFrame`
nicht, es kommen keine Bestätigungen, und die Übertragung pausiert von selbst.

## Protokoll

Ein WebSocket trägt beides: Binärnachrichten sind JPEG-Bilder (Server → Handy),
Textnachrichten sind JSON-Steuerdaten in beide Richtungen.

**Handy → Server**

| Nachricht | Wirkung |
|---|---|
| `{"t":"ack"}` | Bild gezeichnet, Kredit zurück |
| `{"t":"pointer","a":"move\|down\|up","x":0.5,"y":0.5,"btn":"left"}` | Maus; `x`/`y` sind 0–1 im Bild |
| `{"t":"pointer","a":"rel","dx":0.01,"dy":0}` | Relative Bewegung (Trackpad-Modus) |
| `{"t":"scroll","dy":1}` | Mausrad |
| `{"t":"key","a":"down\|up","k":"w"}` | Taste halten/loslassen |
| `{"t":"combo","keys":["ctrl","p"]}` | Tastenkombination |
| `{"t":"shortcut","name":"play"}` | Unity-Kürzel |
| `{"t":"release_all"}` | Alles loslassen |
| `{"t":"settings","fps":10,"quality":50}` | Übertragung anpassen |
| `{"t":"ping","ts":123}` | Laufzeitmessung |

**Server → Handy**

`hello` (Startzustand), `settings` (bestätigte Änderung), `stats`, `pong`,
`released`, `error`.

Koordinaten werden normalisiert übertragen (0–1). Der Server rechnet sie gegen
den *aktuellen* Aufnahmebereich in Bildschirmpixel um. Dadurch stimmen Klicks
auch dann, wenn das Bild verkleinert übertragen wird oder ein Ausschnitt
gewählt ist.

## Sicherheit

- Ein Token schützt REST-API und WebSocket. Vergleich zeitkonstant
  (`secrets.compare_digest`).
- Nach 10 Fehlversuchen pro IP eine Minute Sperre.
- Die Oberfläche selbst (HTML/JS/CSS) ist ungeschützt – sie enthält keine
  Geheimnisse und ist ohne Token nutzlos.
- Tasten sind auf eine Freigabeliste beschränkt: Buchstaben, Ziffern, Pfeile,
  F1–F12 und benannte Sondertasten. Alles andere wird abgewiesen.
- Projekte lassen sich nur aus der gefundenen Projektliste starten. Ein
  beliebiger Pfad wird abgelehnt, damit die Schnittstelle kein allgemeiner
  Programmstarter ist.
- Der Token steht in der Konfigurationsdatei (`chmod 600`, soweit das
  Betriebssystem das kennt).

**Bewusst nicht gelöst:** Wer den Token hat, steuert den Rechner vollständig.
Das ist der Zweck des Werkzeugs. Ohne HTTPS (also im reinen WLAN-Betrieb) wird
der Token im Klartext übertragen – im eigenen Netz vertretbar, im Internet nicht.
Deshalb die Empfehlung, für den Fernzugriff Tailscale zu nutzen.

## Hängende Tasten

Ein ferngesteuerter WASD-Knopf, der beim Verbindungsabbruch gedrückt bleibt,
lässt die Spielfigur endlos weiterlaufen. Dagegen drei Sicherungen:

1. Jede Verbindung merkt sich, welche Tasten *sie* hält. Beim Trennen werden
   genau diese losgelassen – als **erste** Aufräumaktion, noch vor dem Beenden
   der Hintergrund-Tasks, damit nichts sie verzögern kann.
2. Ein Wächter löst alle gehaltenen Tasten nach 5 Sekunden ohne Eingabe.
3. Im Handy gibt es „Tasten lösen“, und beim Wechsel in den Hintergrund schickt
   die Seite von sich aus ein `release_all`.

## Grenzen

- Ein Bildschirm, ein Bild für alle Zuschauer: Aufnahmeeinstellungen sind global.
  Mehrere gleichzeitige Zuschauer sehen dasselbe und teilen sich die Eingabe.
- Kein Ton.
- Kein Dateizugriff, keine Terminal-Ausgabe – bewusst nur Bild und Eingabe.
- Spiele mit exklusivem Raw-Input im Vollbild können simulierte Eingaben
  ignorieren. Im Unity-Editor und in der Game-Ansicht funktioniert es.
