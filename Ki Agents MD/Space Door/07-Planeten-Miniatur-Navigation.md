# Planeten-Miniatur & Navigation

Siehe zuerst [01-Architektur-Richtlinien.md](./01-Architektur-Richtlinien.md).

## Zweck

Begehbare Mini-Version eines per ID geladenen Planeten (Schiffsraum "Planet"). Zeigt Spielerposition(en), feste und random generierte Dungeons (getrennt behandelt), sowie weitere Spieler/wichtige Orte. Ermöglicht nahtloses Umrunden des Planeten ohne für den Spieler sichtbare Teleports sowie das Setzen lokaler/geteilter Marker.

## Öffentliche Schnittstelle (Auszug)

```csharp
public interface IPlanetMapSystem
{
    void LoadPlanet(string planetId);
    void UnloadCurrentPlanet();

    Vector2 GetPlayerSurfaceCoordinates(PlayerRef player); // Position auf Planetenoberfläche (Länge/Breite-artig)
    IReadOnlyList<DungeonMarker> GetFixedDungeons();
    IReadOnlyList<DungeonMarker> GetRandomDungeons();
    IReadOnlyList<PointOfInterest> GetPointsOfInterest();

    void AddLocalMarker(Vector2 surfaceCoordinates, string label);
    void AddSharedMarker(Vector2 surfaceCoordinates, string label); // für alle Clients sichtbar

    event Action<string> OnPlanetLoaded;
}
```

## Feature-Details

### Laden per ID

- `LoadPlanet(planetId)` lädt die Mini-Version über [Planet System](./04-Planet-System.md) (`PlanetSystem.Instance.GetPlanet(planetId)`), inkl. Skalierung/Terrain-Repräsentation für die begehbare Miniatur.

### Anzeige-Ebenen

- **Exakte Spielerposition** (der eigene Charakter, ggf. weitere Spieler).
- **Feste Dungeons** (`fixedDungeon` aus `PlanetDefinition`) – handgebaute, wiederkehrende Orte.
- **Random Dungeons** (`randomDungeonSettings`) – prozedural erzeugt, **explizit unterschiedlich behandelt/markiert** von festen Dungeons (eigene visuelle Kennzeichnung, eigene Datenliste, keine Vermischung).
- **Andere Spieler** und **wichtige Orte** (Häuser, Berge, POIs aus `PlanetDefinition.pointsOfInterest`).

### Nahtlose Umrundung ohne Teleport

- Bewegung auf der Planetenoberfläche wird über **umlaufende Oberflächenkoordinaten** (z. B. `Vector2` mit modulo-behafteter Länge, analog Längen-/Breitengrad oder eine abgewickelte Zylinder-/Kugelparametrisierung) realisiert statt über eine harte Weltposition mit Kante.
- Praktisch: Spieler kann eine Richtung beliebig lange weiterlaufen; die Koordinate läuft nach Erreichen von "einmal herum" transparent über (Modulo-Rechnung), **ohne sichtbaren Sprung/Teleport** – umgesetzt z. B. über Floating-Origin-Technik (Welt wird um den Spieler herum neu verortet) oder eine gekrümmte/gewrappte Shader-Darstellung des Terrains.
- Ziel: Spieler kann z. B. eine Stunde in eine Richtung laufen und den Planeten mehrfach umrundet haben, ohne dass ein Bruch wahrnehmbar ist.

### Marker

- **Lokale Marker**: nur für den eigenen Client sichtbar/gespeichert (z. B. um sich selbst Ziele zu merken, um später auf den Planeten reisen und suchen zu können).
- **Geteilte Marker**: für andere Clients sichtbar, um ihnen den Weg zu zeigen.

## Netzwerk-Aspekte

- Geteilte Marker und andere-Spieler-Positionen müssen repliziert werden (siehe [Network System](./12-Network-System.md)).
- Lokale Marker verbleiben rein client-seitig (kein Netzwerk-Traffic).

## Abhängigkeiten

- [Planet System](./04-Planet-System.md) – Planetendaten, feste/random Dungeon-Referenzen.
- [Dungeon Generator](./03-Dungeon-Generator.md) – erzeugt random Dungeons, deren Marker hier angezeigt werden.
- [Network System](./12-Network-System.md) – Sync von Spielerposition und geteilten Markern.

## Erweiterbarkeit

- Neue POI-Typen (z. B. Ressourcenvorkommen) als zusätzlicher `PointOfInterestType`, ohne Kernlogik zu ändern.
- Alternative Wrap-Techniken austauschbar hinter einer `ISurfaceWrapStrategy`.

## Abnahmekriterien Prototyp

- [ ] Ein Planet lässt sich per ID laden und als begehbare Miniatur betreten.
- [ ] Dauerhaftes Laufen in eine Richtung führt nachweislich zu mehrfacher Umrundung ohne sichtbaren Teleport.
- [ ] Feste und random Dungeons werden getrennt/unterscheidbar angezeigt.
- [ ] Lokaler Marker und geteilter Marker (für zweiten Testclient sichtbar) können gesetzt werden.
