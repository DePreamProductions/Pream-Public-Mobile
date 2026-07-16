# Offene Fragen & Backlog

Sammelstelle für Punkte, die noch nicht final entschieden sind, sowie für "weitere Infos folgen" aus dem ursprünglichen Briefing. Wird laufend ergänzt/abgehakt – neue Anforderungen aus künftigen Nachrichten werden hier zuerst notiert und, sobald ausformuliert, in das jeweilige System-Dokument übernommen.

## Technische Grundsatzentscheidungen

- [ ] Netzwerk-Framework-Wahl (Unity Netcode for GameObjects vs. Mirror vs. Fish-Networking vs. anderes) – betrifft [12-Network-System.md](./12-Network-System.md).
- [ ] Dungeon-Generierung im Netzwerk: gleicher Seed pro Client generieren lassen vs. Server generiert und verteilt fertiges Layout – siehe [03-Dungeon-Generator.md](./03-Dungeon-Generator.md).
- [ ] Technik für nahtlose Planetenumrundung final festlegen (Floating Origin vs. gewrappte Weltkoordinaten vs. Shader-Lösung) – siehe [07-Planeten-Miniatur-Navigation.md](./07-Planeten-Miniatur-Navigation.md).

## Gameplay-Detailfragen

- [ ] Sind fremde Hotbars für andere Spieler sichtbar? – [11-Inventar-System.md](./11-Inventar-System.md).
- [ ] Gibt es neben der Hotbar später ein größeres Lager-/Rucksack-Inventar?
- [ ] Genaue Definition der KI-Zielwahl-Heuristik über "nächstes/schwächstes Ziel" hinaus (z. B. Bedrohungspriorisierung) – [13-Enemy-AI.md](./13-Enemy-AI.md).
- [ ] Reisezeit/Ressourcenverbrauch beim tatsächlichen Bereisen eines Planeten (nicht nur Anzeige der Distanz) – [04-Planet-System.md](./04-Planet-System.md).
- [ ] Genaue Balance/Werte für Gene, Fähigkeiten, Schadenswerte (Prototyp-Platzhalterwerte vs. finale Balance) – [10-Gen-System.md](./10-Gen-System.md), [02-Battle-System.md](./02-Battle-System.md).

## Noch nicht spezifizierte Bereiche

Platzhalter für Themen, die laut Briefing noch folgen ("Reicht erstmal. Weiter Infos folgen"). Sobald neue Anforderungen kommen, hier stichpunktartig eintragen und danach in eigene bzw. bestehende System-Dateien überführen.

- [ ] …

## Bestandsaufnahme Altprojekt (aus der Analyse zu befüllen)

Ergebnisse der Analyse des bestehenden Unity-Projekts, die keinem der Systeme oben eindeutig zugeordnet werden konnten, werden hier zunächst gesammelt:

- [ ] …
