# Space Door – Projektübersicht

## Was ist das Projekt?

"Space Door" ist ein bestehendes Unity-Projekt (Sci-Fi, Multiplayer), das als Basis analysiert und dessen Features **komplett neu implementiert** werden. Ziel dieser Neuimplementierung ist ein **vollständiger, spielbarer Prototyp** mit sauberer, modularer Architektur, der langfristig erweiterbar bleibt.

Kernidee der Spielwelt: Der Spieler startet auf einem Raumschiff (Hub-Level), reist von dort zu verschiedenen Planeten, erkundet dort handgebaute und/oder prozedural generierte Dungeons, kämpft in einem rundenbasierten taktischen Kampfsystem, hackt Türen/Kameras/Sicherheitssysteme und rüstet seinen Charakter über ein Gen-System (DNA-Stränge) auf. Alles läuft im Netzwerk-Multiplayer synchronisiert.

## Leitprinzip der Architektur

**Jedes Feature ist ein eigenständiges System mit genau einer Schnittstelle.** Andere Systeme sprechen ein System ausschließlich über diese Schnittstelle an – niemals über interne Implementierungsdetails.

> Beispiel: Das Kampfsystem wird ausschließlich über `BattleSystem` angesprochen (z. B. `BattleSystem.Instance.StartBattle(...)`). Auch **alle Einstellungen** (z. B. Kampffeldgröße) laufen über diese eine Schnittstelle bzw. über die zugehörigen ScriptableObject-Konfigurationen, die dem System übergeben werden.

Details dazu: siehe [`01-Architektur-Richtlinien.md`](./01-Architektur-Richtlinien.md) – **diese Datei zuerst lesen**, bevor an einem der Systeme gearbeitet wird.

## Systemübersicht

| # | System | Datei | Kurzbeschreibung |
|---|--------|-------|-------------------|
| 01 | Architektur-Richtlinien | [01-Architektur-Richtlinien.md](./01-Architektur-Richtlinien.md) | Verbindliche Regeln für alle Systeme (Schnittstellen, ScriptableObjects, Netzwerk, Naming) |
| 02 | Battle System | [02-Battle-System.md](./02-Battle-System.md) | Rundenbasiertes taktisches Kampfsystem auf Gitter-Kampffeld |
| 03 | Dungeon Generator | [03-Dungeon-Generator.md](./03-Dungeon-Generator.md) | Prozedurale Raum-Aneinanderreihung, Editor- und Runtime-fähig |
| 04 | Planet System | [04-Planet-System.md](./04-Planet-System.md) | Planeten-Definitionen, Eigenschaften, Distanzberechnung, Zugriffsregeln |
| 05 | Raumschiff | [05-Raumschiff.md](./05-Raumschiff.md) | Start-Level, Hub, verbindet alle Schiffsräume |
| 06 | Cryo-Kammer | [06-Cryo-Kammer.md](./06-Cryo-Kammer.md) | Spawnbereich mit Warteschlange für beitretende Spieler |
| 07 | Planeten-Miniatur & Navigation | [07-Planeten-Miniatur-Navigation.md](./07-Planeten-Miniatur-Navigation.md) | Begehbare Mini-Version eines geladenen Planeten, nahtlose Umrundung, Marker |
| 08 | Hacking System | [08-Hacking-System.md](./08-Hacking-System.md) | Hacken von Planeten, Räumen und einzelnen Objekten (Türen, Kameras, Sicherheitssysteme) |
| 09 | Monitor / Kommandozentrale | [09-Monitor-Kommandozentrale.md](./09-Monitor-Kommandozentrale.md) | Zentrales UI: Planeten laden/vergleichen, Charakter-Upgrades, Hacking-Einstellungen, Server-Einstellungen |
| 10 | Gen-System (Charakter-Upgrades) | [10-Gen-System.md](./10-Gen-System.md) | DNA-Stränge ("Gene") zur Charakter-Progression außerhalb des Kampfes |
| 11 | Inventar System | [11-Inventar-System.md](./11-Inventar-System.md) | Hotbar mit 9 Slots, Drop/Pickup-Logik |
| 12 | Network System | [12-Network-System.md](./12-Network-System.md) | Zentrale Synchronisationsschicht für alle Systeme + Beispiel-NPC |
| 13 | Enemy AI | [13-Enemy-AI.md](./13-Enemy-AI.md) | Kampf-KI, die logisch den nächsten Zug bestimmt |
| 99 | Offene Fragen & Backlog | [99-Offene-Fragen-Backlog.md](./99-Offene-Fragen-Backlog.md) | Laufende Sammlung offener Entscheidungen, künftiger Ergänzungen ("weitere Infos folgen") |

## Wie diese Dateien genutzt werden sollen

- Jede Datei ist **eigenständig lesbar** und beschreibt genau ein System: Zweck, Schnittstelle, Datenmodell, Detailfeatures, Abhängigkeiten, Erweiterbarkeit, offene Punkte und Abnahmekriterien für den Prototyp.
- Neue Erkenntnisse, Änderungen oder zusätzliche Anforderungen werden **in der jeweiligen Datei ergänzt**, nicht in neuen losen Dateien – Ausnahme: ein komplett neues System bekommt eine neue nummerierte Datei nach dem gleichen Schema.
- Diese Dateien sind die Grundlage für spätere Implementierungs-Tickets/Prompts an KI-Agenten (daher `Ki Agents MD`). Sie sollen so präzise sein, dass ein Agent direkt lauffähigen Code daraus ableiten kann, ohne den ursprünglichen Chatverlauf zu kennen.

## Analyse des bestehenden Unity-Projekts

Bevor die Neuimplementierung beginnt, sollte ein Analyse-Pass über das bestehende Projekt erfolgen:

1. Alle vorhandenen Features/Systeme auflisten (Scripts, Szenen, Prefabs, ScriptableObjects).
2. Für jedes gefundene Feature: Zuordnung zu einem der Systeme oben (oder Vermerk "neues System" in `99-Offene-Fragen-Backlog.md`).
3. Wiederverwendbare Assets (Modelle, Prefabs, Art) von wiederverwendbarem Code trennen – Code wird laut Vorgabe **komplett neu geschrieben**, Assets können übernommen werden, sofern sinnvoll.
4. Ergebnis der Analyse als Ergänzung in der jeweiligen System-Datei unter einem Abschnitt "Bestandsaufnahme (Altprojekt)" festhalten.
