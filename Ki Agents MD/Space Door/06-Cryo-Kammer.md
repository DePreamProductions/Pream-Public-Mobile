# Cryo-Kammer

Siehe zuerst [01-Architektur-Richtlinien.md](./01-Architektur-Richtlinien.md).

## Zweck

Spawnbereich für Spieler, die online einer laufenden Session beitreten. Verwaltet eine Warteschlange, damit nicht mehrere Spieler gleichzeitig am selben Spawnpunkt erscheinen, und lässt frisch gespawnte Spieler eigenständig zu einem freien Platz außerhalb der Kammer navigieren.

## Öffentliche Schnittstelle (Auszug)

```csharp
public interface ICryoChamberSystem
{
    void RequestSpawn(PlayerRef player);      // reiht Spieler in Warteschlange ein
    bool IsChamberOccupied { get; }
    int QueueLength { get; }

    event Action<PlayerRef> OnPlayerSpawned;
    event Action<PlayerRef> OnPlayerLeftChamber;
}
```

## Feature-Details

### Warteschlange

1. `RequestSpawn` wird beim Beitritt eines Spielers aufgerufen.
2. Ist die Kammer/der Spawnpunkt frei, spawnt der Spieler sofort (Cryo-Kapsel öffnet sich, kleine Aufwach-Sequenz optional).
3. Ist die Kammer belegt (ein vorheriger Spieler hat den definierten Kammerbereich noch nicht verlassen), wird der nächste Spieler in eine FIFO-Warteschlange (`Queue<PlayerRef>`) eingereiht und wartet, bis die Kammer wieder frei ist.
4. "Kammer verlassen" = Spieler hat einen definierten Trigger-Bereich der Kammer verlassen (Collider-Check, analog Battle-Start-Trigger-Prinzip).

### Automatische Platzierung nach dem Spawn

- Nach dem Spawn navigiert der Spieler-Charakter **selbstständig** (NavMesh/Pfadsuche) zu einem logisch freien Platz außerhalb der Kammer (kein Overlap mit anderen Spielern/Objekten).
- "Logisch frei" = vordefinierte, gültige Stehpunkte (`SpawnExitPoint`-Marker) im Gang/angrenzenden Bereich, die aktuell nicht belegt sind.
- Während dieser automatischen Bewegung hat der Spieler ggf. noch keine volle Kontrolle (kurze Cutscene-artige Phase) – Übergang zu freier Steuerung nach Erreichen des Zielpunkts.

## Netzwerk-Aspekte

- Warteschlangen-Zustand ist server-autoritativ (ein Server entscheidet Reihenfolge und Freigabe).
- Spawn-Event und automatische Zielposition werden an alle Clients repliziert (andere Spieler sehen den Neuankömmling erscheinen und zum Zielpunkt gehen).

## Abhängigkeiten

- [Network System](./12-Network-System.md) – Spieler-Beitritt, Positions-Sync.
- [Raumschiff](./05-Raumschiff.md) – Kammer ist einer der Schiffsräume.

## Erweiterbarkeit

- Mehrere Cryo-Kapseln/Spawnpunkte parallel: `RequestSpawn` erweiterbar um Kapsel-Auswahl-Strategie, ohne Interface-Bruch.

## Abnahmekriterien Prototyp

- [ ] Zwei gleichzeitig beitretende Spieler: der zweite wartet nachweislich, bis der erste die Kammer verlassen hat.
- [ ] Nach Spawn bewegt sich der Charakter automatisch zu einem freien Punkt außerhalb der Kammer.
