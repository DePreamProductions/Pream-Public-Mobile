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

**1. Barcode – identifiziert die Verpackung.** Der EAN/JAN ist eindeutig, wird
offline gelesen und trifft immer, sobald der Code einmal hinterlegt ist. Die App
prüft die Prüfziffer und zeigt das Herkunftsland an (japanische JAN-Codes sind
bei Import-Figuren die Regel).

**2. Foto – erkennt die ausgepackte Figur.** Aus jeder Aufnahme werden zwei
Signaturen berechnet und mit deinen Referenzfotos verglichen:

| Signatur | Was sie misst | Stark gegen | Schwach bei |
|---|---|---|---|
| dHash (64 Bit) | Helligkeitsverlauf benachbarter Pixel | Belichtung, Skalierung, Rauschen | Drehung, Blickwinkel |
| Farbhistogramm (4×4×4) | Farbverteilung im Bild | Blickwinkel, Ausschnitt | starke Beleuchtungswechsel |

Kombiniert (45 % / 55 %) gleichen sie ihre Schwächen gegenseitig aus. Der
Vergleich läuft als Brute-Force über alle gespeicherten Signaturen – bei ein paar
tausend Einträgen sind das Millisekunden, deshalb braucht es keine Vektor-Datenbank.

Die App **behauptet nie** eine Figur, sie schlägt bis zu fünf Kandidaten mit
Prozentwert vor. Bestätigst du einen, wird dein Foto zur neuen Referenz – die
Trefferquote wächst also mit der Benutzung.

### Verpackt ist nicht ausgepackt

Referenzfotos tragen eine Art: **ausgepackt**, **Verpackung** oder
**Barcode-Aufnahme**. Der Unterschied ist der praktische Kern der App: Ein
Barcode und ein Kartonfoto helfen kein bisschen, wenn die Figur später ohne
Verpackung im Regal steht.

Deshalb prüft **jeder Barcode-Treffer zusätzlich**, ob ausgepackte Aufnahmen
vorliegen, und fordert dazu auf, wenn keine da sind. Umgekehrt bietet ein
*unbekannter* Barcode direkt den Bildabgleich an – vielleicht besitzt du die
Figur längst, nur ohne Karton.

Barcode-Aufnahmen sind vom Abgleich **ausgenommen**: schwarze Striche auf Weiß
korrelieren mit jeder anderen Barcode-Aufnahme und würden die Erkennung
unbrauchbar machen. Der Ausschluss greift zweifach – in der SQL-Abfrage und
nochmals in `rankCandidates`, letzteres durch Tests abgesichert.

### Mehrere Referenzbilder je Figur

Beim Anlegen einer Figur lassen sich beliebig viele Aufnahmen sammeln, bevor
gespeichert wird. Das ist der wirksamste Hebel für die Wiedererkennung – eine
einzelne Frontalaufnahme trägt nicht weit, drei bis fünf Winkel dagegen schon.

Ein Bild antippen öffnet die Optionen: **Als Hauptbild festlegen**, Art ändern
oder entfernen. Das Hauptbild (★) ist das, was in der Sammlungsliste erscheint;
wird es gelöscht, rückt automatisch ein anderes Foto nach.

### Barcode als Foto

Statt den Live-Scanner ruhig halten zu müssen, lässt sich der Code auch
einfach abfotografieren – `scanFromURLAsync` liest ihn aus der Datei und füllt
die Zahlenreihe selbst aus. Bei mehreren gefundenen Codes (Karton plus
Preisetikett) gewinnt der mit gültiger Prüfziffer.

Das geht auch **nachträglich**: Figuren, die man zuerst nur ausgepackt
fotografiert hat, bekommen den Barcode später über die Detailseite verpasst,
sobald der Karton wieder auftaucht. Danach wird die Verpackung beim Scannen
sofort erkannt.

## Daten automatisch übernehmen

Es gibt **keine freie öffentliche API für Anime-Figuren** (MyFigureCollection,
Good Smile Company und die Shops bieten keine an, und generische Barcode-APIs
kennen japanische Figuren praktisch nicht). Die App liest deshalb die
Verpackung selbst – offline, ohne Schlüssel, ohne Konto.

**Ein Foto genügt.** „Verpackung fotografieren" macht in einem Zug:

1. **Strichcode** aus dem Bild lesen (`scanFromURLAsync`) – bei mehreren Funden
   gewinnt der Code mit gültiger Prüfziffer.
2. **Aufdruck lesen** per ML Kit, in **zwei Durchläufen**: einmal mit dem
   japanischen Modell (Kanji/Kana), einmal mit dem lateinischen. Beide
   Ergebnisse werden zusammengeführt, doppelte Zeilen fallen weg.
3. **Auswerten** – japanische Kartons folgen festen Mustern, die sich
   verlässlich lesen lassen:

   | Aufdruck | Wird zu |
   |---|---|
   | `2026年3月発売` | Erscheinungsdatum 2026-03-01 |
   | `全高約180mm` | Größe 180 mm |
   | `1/7スケール`, `8分の1` | Maßstab 1/7 bzw. 1/8 |
   | `ノンスケール` | Non-Scale |
   | `¥7,800`, `12,000円` | Preisnotiz (siehe unten) |
   | `JAN 4571245299154` | Barcode, wenn die Prüfziffer stimmt |
   | `ねんどろいど` | Nendoroid → Good Smile Company |
   | `グッドスマイルカンパニー` | Hersteller |
   | `初音ミク` | Charakter |

   Zeichen voller Breite (`１／７`, `２０２６年`) werden vorher normalisiert.

4. **Farben** aus dem Foto ermitteln und deutsch benennen – Mikus `#39C5BB`
   wird „Türkis" und ist damit durchsuchbar.

Produktlinien verraten den Hersteller: Nendoroid und POP UP PARADE → Good Smile
Company, figma → Max Factory, Luminasta und Wonderland → SEGA, Noodle Stopper →
FuRyu, Ichiban Kuji → BANDAI SPIRITS.

Gefüllte Felder werden dabei **nie** überschrieben; alles bleibt ein Vorschlag.
Der Yen-Preis vom Karton landet bewusst in den Notizen statt im UVP-Feld – das
rechnet in Euro, und eine stille Umrechnung wäre schlicht falsch.

Das geht auch **nachträglich**: Figuren, die man zuerst nur ausgepackt
fotografiert hat, bekommen über „Verpackung auswerten" auf der Detailseite
Barcode und fehlende Angaben verpasst, sobald der Karton wieder auftaucht.

### Pflichtfeld ist nur der Name

Charakter, Zustand, Kaufdatum, Kaufpreis und Lagerort liegen hinter „Weitere
Angaben (optional)" – zum Anlegen einer Figur braucht es nichts davon.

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
npm test           # Patch-Prüfung + 154 Tests: Signaturen, Farben, Parser, Barcodes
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
    colors.ts               Dominante Farben + Benennung (rein – testbar)
    figuremeta.ts           Produktlinien-/Charakter-Parser, EAN-Prüfung (rein – testbar)
    ocr.ts                  Texterkennung, japanisch + lateinisch (ML Kit, mit Fallback)
    barcodeFromImage.ts     Barcode aus einem Foto lesen (scanFromURLAsync)
    signature.ts            Pixel aus Fotos lesen (ImageManipulator + UPNG)
    backup.ts               Export/Import
    photos.ts               Fotos dauerhaft ablegen
    format.ts               Datums-/Preisformate (deutsch)
    demo.ts                 Beispieldaten
  screens/                  Scan, Ergebnis, Sammlung, Detail, Bearbeiten,
                            Statistik, Einstellungen
  components/               UI-Bausteine
scripts/test-imagehash.ts   Tests der Signatur-Logik
scripts/test-metadata.ts    Tests für Farben, Parser und Barcode-Prüfziffern
```

Die Erkennungslogik in `src/lib/imagehash.ts` importiert bewusst **nichts** aus
React Native. Dadurch läuft sie in Node und ist mit `npm test` gegen echte
PNG-Dateien prüfbar – inklusive Robustheit gegen Belichtungs- und Rauschänderungen.

---

## Nächste sinnvolle Schritte

- **Geteilter Katalog**: eine JSON-Datei mit Barcode → Metadaten, die mehrere
  Sammler gemeinsam pflegen. Der Import ist bereits additiv, es fehlt nur das
  Abholen von einer URL.
- **Echte Embeddings** statt dHash: ein quantisiertes MobileNet/CLIP über
  ONNX Runtime oder ExecuTorch. Das Schema (`signatures.hist`) nimmt längere
  Vektoren ohne Migration auf.
- **Sync** über Supabase, falls die Sammlung auf mehreren Geräten leben soll.

## Ein gepatchtes Paket

`patches/@react-native-ml-kit+text-recognition+2.0.0.patch` ergänzt dem Modul
den unter AGP 8 verlangten `namespace`, entfernt das nicht mehr unterstützte
`package`-Attribut aus dem Manifest und wirft die Modelle für Chinesisch,
Devanagari und Koreanisch heraus – die App braucht nur Japanisch und
Lateinisch, und jedes Modell wiegt im APK.

`patch-package` läuft über `postinstall`, greift also auch bei `npm ci` im CI.

`scripts/check-patched-module.ts` prüft, dass der Patch in sich stimmig ist:
jede im Java-Quelltext importierte Schrift muss auch als Gradle-Abhängigkeit
deklariert sein, und umgekehrt. Anlass war ein Build, der scheiterte, weil die
Abhängigkeiten entfernt waren, die Importe aber blieben – das fiel erst nach
drei Minuten Gradle auf. Die Prüfung läuft als erster Schritt von `npm test`
und meldet es in Sekunden.
