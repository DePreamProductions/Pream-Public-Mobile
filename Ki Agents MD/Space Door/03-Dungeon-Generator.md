# Dungeon Generator

Siehe zuerst [01-Architektur-Richtlinien.md](./01-Architektur-Richtlinien.md).

## Zweck

Reiht Räume (Prefabs) so aneinander, dass ein zusammenhängender, immer vollständig erreichbarer Dungeon entsteht – **ohne**, dass zwingend jeder Raum eine Tür zu jedem Nachbarraum hat. Zusätzlich werden Räume thematisch/logisch mit Deko-Objekten ausgestattet. Funktioniert sowohl im Unity-Editor (Edit Mode) als auch zur Laufzeit (Play Mode).

## Öffentliche Schnittstelle (Auszug)

```csharp
public interface IDungeonGenerator
{
    DungeonResult Generate(DungeonGenerationSettings settings);
    void GenerateInEditor(DungeonGenerationSettings settings); // Edit-Mode-Only Tool-Aufruf
    void Clear(DungeonInstance instance);

    event Action<DungeonResult> OnDungeonGenerated;
}
```

## Datenmodell

```csharp
[Serializable]
public struct DungeonGenerationSettings
{
    public int seed;
    public bool useRandomSeed;
    public int roomCount;
    public RoomLibrary roomLibrary;          // verfügbare Raum-Prefabs pro Typ
    public DecorationLibrary decorationLibrary;
    public float doorProbability;            // Wahrscheinlichkeit, dass benachbarte Räume verbunden werden
    public bool guaranteeFullConnectivity;   // Pflicht: true im Prototyp
}

public class RoomLibrary : ScriptableObject
{
    public List<RoomDefinition> rooms;
}

[Serializable]
public class RoomDefinition
{
    public GameObject prefab;
    public RoomType type;                    // Korridor, Standardraum, Sonderraum, ...
    public List<DoorSocket> doorSockets;      // mögliche Verbindungspunkte + erlaubte Ausrichtung
}

public class DecorationLibrary : ScriptableObject
{
    public List<DecorationRule> rules;
}

[Serializable]
public class DecorationRule
{
    public GameObject prefab;
    public DecorationPlacementType placement; // WandOben, WandMitte, Boden, Ecke, ...
    public RoomType[] allowedRoomTypes;
    [Range(0,1)] public float spawnChance;
}
```

## Feature-Details

### Verbindungslogik

1. Räume werden als Graph modelliert (Knoten = Raum, Kante = mögliche Türverbindung zwischen benachbarten `DoorSocket`s).
2. Ein **Spanning Tree** über den Graphen garantiert, dass jeder Raum erreichbar ist (`guaranteeFullConnectivity`).
3. Zusätzliche Kanten (über den Spanning Tree hinaus) werden **zufällig gemäß `doorProbability`** hinzugefügt – dadurch entstehen Schleifen/Alternativwege, aber eben nicht an jeder möglichen Nachbarschaft eine Tür.
4. Räume ohne Tür zueinander bleiben als reine Wand/kein Durchgang bestehen (visuelle Konsistenz prüfen: Wandsegment statt offener Lücke).

### Deko-Platzierung ("logisch, nicht mitten im Raum")

- Deko-Objekte werden nicht frei im Raum platziert, sondern über `DecorationPlacementType` an sinnvolle Ankerpunkte gebunden, die pro Raum-Prefab als Marker/Sockets vorhanden sind (z. B. `WandMarker`, `BodenMarker`, `EckMarker`).
- `DecorationRule.allowedRoomTypes` verhindert thematisch unpassende Kombinationen (z. B. Labor-Deko in einem Frachtraum).
- Kein Decorator platziert Objekte ohne passenden Marker – ein Bild braucht z. B. einen `WandMarker`.

### Zwei Betriebsmodi

- **Edit-Mode-Tool** (Editor-Skript/`[MenuItem]` oder Custom Inspector-Button): erzeugt Dungeon direkt in der Szene, damit von Hand nachgearbeitet werden kann (kuratierte/handgebaute Dungeons entstehen so – siehe Unterscheidung "fest" vs. "random" in [Planeten-Miniatur & Navigation](./07-Planeten-Miniatur-Navigation.md)).
- **Runtime-Generierung**: schnelle Generierung während des Spiels (z. B. beim Betreten eines Planeten), inkl. Netzwerk-Sync (alle Clients erhalten denselben Dungeon über denselben `seed`).

## Netzwerk-Aspekte

- Bei Runtime-Generierung: Server erzeugt Dungeon und verteilt `seed` + `DungeonGenerationSettings`-Referenz an Clients, die denselben Dungeon deterministisch lokal generieren (oder Server sendet fertiges Layout) – Entscheidung siehe [99-Offene-Fragen-Backlog.md](./99-Offene-Fragen-Backlog.md).

## Abhängigkeiten

- [Planet System](./04-Planet-System.md) – welcher Dungeon zu welchem Planeten gehört (fest vs. random).
- [Hacking System](./08-Hacking-System.md) – hackbare Objekte (Türen etc.) müssen bei der Generierung korrekt registriert werden.

## Erweiterbarkeit

- Neue Raumtypen/Deko: neue Assets in `RoomLibrary`/`DecorationLibrary`, kein Code-Eingriff.
- Alternative Generierungsalgorithmen (z. B. BSP, Cellular Automata) als austauschbare `IDungeonLayoutStrategy`-Implementierung.

## Abnahmekriterien Prototyp

- [ ] Random-Dungeon mit konfigurierbarer Raumanzahl generierbar, alle Räume nachweislich erreichbar (Pathfinding-Check).
- [ ] Mindestens ein Raum ohne Tür zu einem Nachbarraum (Beweis, dass nicht "alles verbunden" ist).
- [ ] Deko wird nur an Markern platziert, mind. 2 `DecorationPlacementType`-Varianten getestet.
- [ ] Generierung im Edit Mode über Menü/Button auslösbar.
- [ ] Generierung im Play Mode zur Laufzeit auslösbar.
