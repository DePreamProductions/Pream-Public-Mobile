# Planet System

Siehe zuerst [01-Architektur-Richtlinien.md](./01-Architektur-Richtlinien.md).

## Zweck

Verwaltet die Definition aller bereisbaren Planeten (Eigenschaften, Zugriffsregeln) sowie die Berechnung dynamischer Werte wie der Entfernung zum Raumschiff. Andere Systeme (Monitor, Planeten-Miniatur, Dungeon Generator) fragen Planetendaten ausschließlich über `PlanetSystem.Instance` ab.

## Öffentliche Schnittstelle (Auszug)

```csharp
public interface IPlanetSystem
{
    PlanetDefinition GetPlanet(string planetId);
    IReadOnlyList<PlanetDefinition> GetAllPlanets();
    float CalculateDistanceToShip(string planetId, Vector3 shipPosition);
    bool CanCharacterEnter(CharacterData character, string planetId);

    event Action<PlanetDefinition> OnPlanetRegistered;
}
```

## Datenmodell

```csharp
public class PlanetDefinition : ScriptableObject
{
    public string planetId;           // eindeutig, Basis für Laden der Mini-Version
    public string displayName;
    public float radius;              // Planetengröße
    public Vector3 orbitalPosition;   // oder Bahnparameter für dynamische Position
    public PlanetType planetType;     // Natur, Lava, Eis, Bewohnt, ...
    public List<SpeciesTag> allowedSpecies; // wer darf landen
    public bool hostileAtmosphere;
    public bool requiresHackToReveal; // siehe Hacking System
    public DungeonReference fixedDungeon;    // optional: fester, handgebauter Dungeon
    public DungeonGenerationSettings randomDungeonSettings; // optional: random Dungeon
    public List<PointOfInterest> pointsOfInterest;
}

public enum PlanetType { Natur, Lava, Eis, Bewohnt, Wueste, Ozean, Gasriese /* erweiterbar */ }
```

### Distanzberechnung

`CalculateDistanceToShip` berechnet die Entfernung dynamisch aus aktueller Schiffsposition und Planetenposition (nicht als statischer Wert gepflegt) – relevant für Anzeige im [Monitor](./09-Monitor-Kommandozentrale.md) (Planetenvergleich) und ggf. Reisezeiten/Treibstoff (Erweiterung).

### Zugriffsregeln

`CanCharacterEnter` prüft `allowedSpecies`/Charaktereigenschaften gegen `PlanetType`/`hostileAtmosphere` – z. B. ein Charakter ohne Kälteschutz darf keinen Eisplaneten betreten. Regeln sollen erweiterbar sein (z. B. benötigte Ausrüstung/Gene als Voraussetzung).

## Netzwerk-Aspekte

- Planeten-Definitionen sind statische Daten (ScriptableObjects, auf allen Clients identisch vorhanden) – es muss nur die **Auswahl** (welcher Planet aktuell geladen/angezeigt ist) sowie ggf. Laufzeitzustand (z. B. bereits gehackt) synchronisiert werden.

## Abhängigkeiten

- [Dungeon Generator](./03-Dungeon-Generator.md) – referenzierter fester oder random Dungeon.
- [Hacking System](./08-Hacking-System.md) – `requiresHackToReveal`.
- [Monitor](./09-Monitor-Kommandozentrale.md) – Laden/Vergleichen von Planeten.
- [Planeten-Miniatur & Navigation](./07-Planeten-Miniatur-Navigation.md) – Laden der begehbaren Mini-Version per `planetId`.

## Erweiterbarkeit

- Neuer Planet = neues `PlanetDefinition`-Asset, keine Code-Änderung.
- Neue Zugriffsregeln als zusätzliche, kombinierbare `IEntryRequirement`-Objekte statt fest verdrahteter Bedingungen.

## Abnahmekriterien Prototyp

- [ ] Mindestens 3 Planeten mit unterschiedlichem `PlanetType` als Assets definiert.
- [ ] Distanzberechnung liefert plausible, sich mit der Schiffsposition ändernde Werte.
- [ ] Ein Charakter ohne passende `allowedSpecies`/Ausrüstung wird vom Betreten abgehalten (mind. eine Testregel).
