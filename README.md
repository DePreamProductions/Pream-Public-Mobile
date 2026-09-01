# FigureScan

Offline-Sammlungsverwaltung für Action-Figuren. Kamera drauf halten und sofort
sehen: **habe ich schon**, **doppelt**, **auf der Wunschliste**, **vorbestellt**,
**erscheint erst noch** oder **will ich bewusst nicht**.

Alles läuft lokal auf dem Gerät. Kein Konto, kein Server, keine Analyse.

---

## App aufs Handy bekommen

### Weg 1 – direkt vom Handy herunterladen (empfohlen)

Jeder erfolgreiche Build veröffentlicht die APK als GitHub-Release unter einem
festen Link:

**https://github.com/DePreamProductions/Pream-Public-Mobile/releases/tag/android-latest**

Direkter Download (bleibt dauerhaft gleich):

```
https://github.com/DePreamProductions/Pream-Public-Mobile/releases/download/android-latest/FigureScan.apk
```

Link im Handy-Browser öffnen, `FigureScan.apk` antippen, herunterladen, öffnen.
Android fragt einmal nach „Installation aus dieser Quelle erlauben" – bestätigen,
fertig. Kein GitHub-Login nötig.

> Die **Artifacts** unten am Actions-Lauf funktionieren dafür *nicht*: sie sind
> ZIP-Dateien hinter einem API-Redirect, brauchen einen Login und sind in der
> mobilen Ansicht nicht anklickbar. Deshalb der Umweg über das Release.

Für eine feste Version zusätzlich ein Tag pushen (`git tag v1.0.0 && git push
origin v1.0.0`) – das erzeugt ein eigenes Release neben `android-latest`.

### Weg 2 – EAS Build (Expo-Cloud, kostenloses Konto nötig)

```bash
npm install -g eas-cli
eas login
eas build --platform android --profile preview
```

Am Ende gibt es einen Download-Link und einen QR-Code fürs Handy.
`--profile preview` liefert eine direkt installierbare APK, `production` ein
Play-Store-taugliches AAB. Für iOS zusätzlich ein Apple-Developer-Konto.

### Weg 3 – lokal bauen

Voraussetzungen: Node 22+, JDK 17, Android SDK (Platform 36 + Build-Tools).

```bash
npm install
npm run apk          # prebuild + gradle assembleRelease
# -> android/app/build/outputs/apk/release/app-release.apk
```

Zum Entwickeln mit angeschlossenem Gerät oder Emulator:

```bash
npm run android
```

> Die Release-APK ist mit dem Debug-Keystore signiert – gut zum Sideloaden,
> für den Play Store braucht es einen eigenen Upload-Key.
> **Nicht mit Expo Go nutzbar:** die App enthält native Module und braucht
> einen eigenen Build.

---

## Wie die Erkennung funktioniert

Bewusst zweistufig, weil „Figur am Foto erkennen" das mit Abstand härteste Stück
ist – 50 Varianten derselben Figur sehen für ein Modell fast gleich aus.

**1. Barcode (der verlässliche Weg).** Der EAN/UPC auf der Verpackung ist
eindeutig. Wird offline über die Kamera gelesen und trifft immer, wenn der Code
einmal hinterlegt ist. Für originalverpackte Figuren ist das der Hauptweg.

**2. Foto (für lose Figuren).** Aus jeder Aufnahme werden zwei Signaturen
berechnet und mit deinen Referenzfotos verglichen:

| Signatur | Was sie misst | Stark gegen | Schwach bei |
|---|---|---|---|
| dHash (64 Bit) | Helligkeitsverlauf benachbarter Pixel | Belichtung, Skalierung, Rauschen | Drehung, Blickwinkel |
| Farbhistogramm (4×4×4) | Farbverteilung im Bild | Blickwinkel, Ausschnitt | starke Beleuchtungswechsel |

Kombiniert (45 % / 55 %) gleichen sie ihre Schwächen gegenseitig aus. Der
Vergleich läuft als Brute-Force über alle gespeicherten Signaturen – bei ein paar
tausend Einträgen sind das Millisekunden, deshalb braucht es keine Vektor-Datenbank.

Wichtig: Die App **behauptet nie** eine Figur, sie schlägt bis zu fünf Kandidaten
mit Prozentwert vor. Bestätigst du einen, wird dein Foto zur neuen Referenz –
die Trefferquote wächst also mit der Benutzung.

Der bewusst gewählte Weg *gegen* einen Klassifikator mit festen Klassen: dort
müsste bei jeder neuen Figur das Modell neu trainiert werden. Hier reicht ein Foto.

---

## Datenmodell

Die zentrale Trennung, ohne die „doppelt", „vorbestellt" und „erscheint erst"
nicht sauber abbildbar sind:

- **`figures`** – die Figur als *Produkt*: Name, Serie, Hersteller, Maßstab,
  Barcode, Erscheinungsdatum, UVP. Global gültig, teilbar, importierbar.
- **`items`** – dein *Bezug* dazu: Status, Anzahl, Zustand, Kaufdatum, Preis,
  Lagerort. Genau eine Zeile je Figur (`UNIQUE` auf `figure_id`).
- **`signatures`** – Referenzsignaturen für die Bilderkennung.
- **`scans`** – Scan-Historie.

`erscheint bald` ist bewusst *kein* Status, sondern wird aus `release_date`
abgeleitet – sonst müsste man Einträge von Hand nachpflegen, sobald eine Figur
erschienen ist.

Migrationen laufen über `PRAGMA user_version`, das Schema kann also wachsen, ohne
bestehende Sammlungen zu verlieren.

---

## Sichern & übertragen

Einstellungen → **Sammlung exportieren** schreibt Katalog, Status und
Bildsignaturen als JSON und öffnet den Teilen-Dialog. Der Import ist **additiv**:
vorhandene Figuren werden am Barcode bzw. an Name + Serie wiedererkannt und
aktualisiert, statt Dubletten anzulegen. Fotos sind nicht enthalten, damit die
Datei klein bleibt – die Signaturen schon, die Erkennung funktioniert nach einem
Gerätewechsel also weiter.

---

## Entwicklung

```bash
npm install
npm start          # Metro-Bundler
npm run typecheck  # tsc --noEmit
npm test           # Tests der Signatur-Logik gegen echte PNG-Dateien
```

### Projektstruktur

```
App.tsx                     Navigation (Tabs + Stack), Theme, DB-Start
src/
  db/
    index.ts                SQLite öffnen, Migrationen
    repo.ts                 Alle Queries
    types.ts                Domänenmodell, Status-Definitionen
  lib/
    imagehash.ts            dHash, Histogramm, Ranking  (rein, ohne RN – testbar)
    signature.ts            Pixel aus Fotos lesen (ImageManipulator + UPNG)
    backup.ts               Export/Import
    photos.ts               Fotos dauerhaft ablegen
    format.ts               Datums-/Preisformate (deutsch)
    demo.ts                 Beispieldaten
  screens/                  Scan, Ergebnis, Sammlung, Detail, Bearbeiten,
                            Statistik, Einstellungen
  components/               UI-Bausteine
scripts/test-imagehash.ts   Testsuite der Erkennungslogik
```

Die Erkennungslogik in `src/lib/imagehash.ts` importiert bewusst **nichts** aus
React Native. Dadurch läuft sie in Node und ist mit `npm test` gegen echte
PNG-Dateien prüfbar – inklusive Robustheit gegen Belichtungs- und Rauschänderungen.

---

## Nächste sinnvolle Schritte

- **Online-Katalog**: Barcode-Lookup gegen eine Produkt-API, damit unbekannte
  Codes nicht von Hand erfasst werden müssen.
- **OCR** auf der Verpackung (ML Kit Text Recognition) als drittes Signal.
- **Echte Embeddings** statt dHash: ein quantisiertes MobileNet/CLIP über
  ONNX Runtime oder ExecuTorch. Das Schema (`signatures.hist`) nimmt längere
  Vektoren ohne Migration auf.
- **Sync** über Supabase, falls die Sammlung auf mehreren Geräten leben soll.
