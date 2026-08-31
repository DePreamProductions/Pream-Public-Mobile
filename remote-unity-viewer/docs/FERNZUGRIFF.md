# Fernzugriff über den eigenen Router

Ziel: Dein Handy kommt von unterwegs an deinen Rechner, **ohne Dienst einer
fremden Firma dazwischen**. Der Weg dafür ist ein VPN im eigenen Router. Dein
Handy ist dann virtuell im Heimnetz – der Viewer läuft danach unter *derselben*
Adresse wie im WLAN. Der QR-Code, den du einmal zuhause gescannt hast,
funktioniert also weiter.

```
Handy (Mobilfunk) ──WireGuard, verschlüsselt──► dein Router ──► dein Rechner
                        direkt, kein Dritter dazwischen
```

## Schritt 0: Prüfen, ob es bei dir überhaupt geht

**Das zuerst machen.** Es entscheidet, ob der ganze Weg für dich offen ist:

```bash
python run_host.py --netzcheck
```

Der Check fragt deinen Router im eigenen Netz nach seiner öffentlichen Adresse
(per UPnP – es geht keine Anfrage ins Internet) und sagt dir direkt Bescheid:

| Ausgabe | Bedeutung |
|---|---|
| `[OK] Du hast eine eigene öffentliche IPv4-Adresse` | Perfekt, weiter bei Schritt 1 |
| `[!] DS-Lite / CGNAT` + `[OK] Globale IPv6` | Geht, aber nur über IPv6 – siehe unten |
| `[!] DS-Lite / CGNAT` ohne IPv6 | Dieser Weg ist bei dir verschlossen. Erklärung unten. |
| `[?] Ließ sich nicht ermitteln` | UPnP im Router einschalten und nochmal laufen lassen |

Der Check nennt dir außerdem die Adresse deines Routers und die deines
Rechners – die brauchst du gleich.

## Schritt 1: Feste Adresse für den Rechner

Sonst bekommt dein Rechner nach einem Neustart eine andere Adresse und der
QR-Code zeigt ins Leere. In der FritzBox:

**Heimnetz → Netzwerk → Netzwerkverbindungen** → deinen Rechner suchen → auf den
Stift zum Bearbeiten → Haken bei **„Diesem Netzwerkgerät immer die gleiche
IPv4-Adresse zuweisen"** → Übernehmen.

## Schritt 2: WireGuard in der FritzBox einrichten

Voraussetzung: FRITZ!OS 7.50 oder neuer (**System → Update**).

1. `http://fritz.box` im Browser öffnen, anmelden
2. **Internet → Freigaben → VPN (WireGuard)**
3. **„Verbindung hinzufügen"**
4. **„Vereinfachte Einrichtung"** wählen, dann **„Einzelnes Gerät"**
5. Name vergeben, z. B. `Handy`
6. **OK** – die FritzBox zeigt jetzt einen **QR-Code**

Lass diese Seite offen, du brauchst den QR-Code im nächsten Schritt.

> **Wichtig:** Die FritzBox verlangt hier einen Namen, unter dem sie von außen
> erreichbar ist, und schlägt dafür **MyFRITZ!** vor. Das ist ein Dienst von AVM
> – aber er tut nur eines: einen Namen auf deine wechselnde Heim-IP übersetzen
> (DNS). Es fließen **keine** Daten darüber, dein Bildschirm läuft direkt vom
> Router zum Handy. Wenn du auch das vermeiden willst: unter **Internet →
> Freigaben → DynDNS** einen beliebigen anderen Anbieter eintragen, oder – bei
> fester IP vom Anbieter – in der WireGuard-Konfiguration hinter `Endpoint`
> einfach die IP direkt eintragen.

## Schritt 3: WireGuard aufs Handy

1. **WireGuard**-App installieren (kostenlos, quelloffen, von der WireGuard-Entwicklung selbst)
   – [iOS](https://apps.apple.com/app/wireguard/id1441195209) · [Android](https://play.google.com/store/apps/details?id=com.wireguard.android)
2. In der App **„+"** → **„Aus QR-Code importieren"**
3. Den QR-Code vom FritzBox-Bildschirm scannen
4. Namen vergeben, speichern
5. Den Schalter neben dem Tunnel auf **an** stellen

Beim ersten Mal fragt das Handy nach Erlaubnis für eine VPN-Verbindung – ja.

**Nur Heimnetz statt allem:** Standardmäßig kann der Tunnel deinen ganzen
Datenverkehr durch die FritzBox schicken. Für unser Ziel reicht das Heimnetz –
das schont Datenvolumen und dein normales Surfen bleibt schnell. In der
WireGuard-App den Tunnel bearbeiten und bei **„Allowed IPs"** nur dein Heimnetz
eintragen, z. B. `192.168.178.0/24`.

## Schritt 4: Testen – noch zuhause!

Das ist der wichtigste Schritt. Teste, **bevor** du aus dem Haus gehst:

1. Auf dem Rechner den Viewer starten (`start.bat`)
2. Am Handy **WLAN ausschalten** → jetzt hängst du im Mobilfunknetz
3. WireGuard-Tunnel **einschalten**
4. Den Viewer öffnen (Homescreen-Symbol oder Adresse aus dem `--netzcheck`)

Siehst du deinen Desktop, ist alles fertig. Wenn nicht, kannst du in Ruhe
suchen, statt am Bahnhof zu raten.

## Wenn dein Anschluss DS-Lite hat

Bei vielen Kabelanschlüssen (Vodafone, teils 1&1, o2) bekommst du keine eigene
öffentliche IPv4-Adresse. Der `--netzcheck` zeigt dann eine Adresse aus
`100.64.x.x` bis `100.127.x.x`. Deine Möglichkeiten:

- **Über IPv6.** Wenn der Check ein globales IPv6 meldet, funktioniert
  WireGuard trotzdem – vorausgesetzt, dein Mobilfunkanbieter gibt dir auch IPv6
  (Telekom, Vodafone und o2 tun das inzwischen). In der FritzBox unter
  **Internet → Freigaben → VPN (WireGuard)** bei der Verbindung darauf achten,
  dass als Endpunkt der IPv6-fähige MyFRITZ!-Name steht.
- **Beim Anbieter nachfragen.** Viele schalten auf Wunsch kostenlos zurück auf
  „echtes" IPv4 (Stichwort: *DS-Lite deaktivieren* oder *öffentliche IPv4*).
  Bei Vodafone und o2 geht das oft über die Hotline oder das Kundenportal.
- **Sonst** bleibt nur ein Vermittlungsdienst wie Tailscale. Physikalisch führt
  kein anderer Weg zu einem Anschluss ohne eigene Adresse.

## Andere Router

Kein FritzBox-Nutzer? Schau im Router-Menü nach **„VPN"** oder **„WireGuard"**:

- **Speedport (Telekom):** kein WireGuard. Neuere Modelle haben IPSec-VPN –
  umständlicher einzurichten, funktioniert aber genauso.
- **OpenWrt, UniFi, OPNsense:** WireGuard vorhanden, Einrichtung je nach System.
- **Router ohne VPN:** WireGuard direkt auf dem Rechner betreiben und im Router
  genau *einen* UDP-Port dorthin weiterleiten. Das ist immer noch dein
  Rechner und dein Router – nur eben mehr Handarbeit.

## Wenn es klemmt

**Tunnel verbindet nicht**
Meist DS-Lite (siehe oben) oder ein Firmen-/Hotel-WLAN, das UDP sperrt. Zum
Testen: Handy ins Mobilfunknetz, nicht in fremdes WLAN.

**Tunnel ist an, aber der Viewer lädt nicht**
Hat dein Rechner noch dieselbe Adresse? Mit `--netzcheck` prüfen. Wenn sie sich
geändert hat: Schritt 1 nachholen. Sonst blockt die Firewall – unter Windows die
Freigabe für private Netzwerke prüfen.

**Bild kommt, ist aber langsam**
Das VPN kostet etwas Leistung. Im Einstellungsmenü Bildrate auf 5–8 fps und
Qualität auf 40 stellen; „Standbilder überspringen" muss an sein.

**Adresse hat sich geändert und der QR-Code stimmt nicht mehr**
Neuen ausgeben lassen:

```bash
python run_host.py --qr 192.168.178.20
```

## Warum das der sauberste Weg ist

Der Datenstrom läuft ausschließlich Handy → dein Router → dein Rechner,
verschlüsselt durch WireGuard. Kein fremder Server sieht dein Bild, kein Konto,
kein Abo. Das Einzige, was einen Namen deiner wechselnden Heim-IP zuordnet, ist
DynDNS – und den Anbieter dafür suchst du dir selbst aus.
