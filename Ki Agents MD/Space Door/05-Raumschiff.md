# Raumschiff

Siehe zuerst [01-Architektur-Richtlinien.md](./01-Architektur-Richtlinien.md).

## Zweck

Das Raumschiff ist der Start des Levels/Hub der Spielsitzung. Es verbindet die einzelnen Schiffsräume (jeweils eigene Systeme) über einen zentralen Gang. Für den Prototyp: einfaches Blockout aus Cubes.

## Aufbau (Prototyp-Blockout)

- Grobe Struktur aus Primitives (Cubes) für Rumpf, Gang, Räume.
- Ein zentraler, leerer Gang verbindet die Räume.
- Räume mit eigenen Features (jeweils eigenes System-Dokument):
  - [Cryo-Kammer](./06-Cryo-Kammer.md) – Spawnbereich.
  - [Planeten-Miniatur & Navigation](./07-Planeten-Miniatur-Navigation.md) – begehbare Mini-Version eines Planeten.
  - [Monitor / Kommandozentrale](./09-Monitor-Kommandozentrale.md) – zentrales Steuerungs-UI.

## Öffentliche Schnittstelle (Auszug)

```csharp
public interface ISpaceshipSystem
{
    Transform GetRoomAnchor(ShipRoomType roomType);
    string ShipName { get; }              // muss serverweit eindeutig sein, siehe Monitor/Network
    void SetShipName(string newName);

    event Action OnShipLoaded;
}

public enum ShipRoomType { CryoKammer, PlanetenMiniatur, Monitor /* erweiterbar */ }
```

`SpaceshipSystem` selbst enthält keine Feature-Logik der Räume – es ist die "Hülle", die die Raum-Systeme referenziert/anordnet.

## Netzwerk-Aspekte

- Schiff ist die geteilte Session-Instanz aller Spieler einer Lobby (siehe [Network System](./12-Network-System.md), Lobby-/Server-Einstellungen im [Monitor](./09-Monitor-Kommandozentrale.md)).

## Abhängigkeiten

- [Cryo-Kammer](./06-Cryo-Kammer.md), [Planeten-Miniatur & Navigation](./07-Planeten-Miniatur-Navigation.md), [Monitor](./09-Monitor-Kommandozentrale.md) – als Räume, jeweils eigenständige Systeme.
- [Network System](./12-Network-System.md) – Lobby/Session-Zugehörigkeit.

## Erweiterbarkeit

- Weitere Räume (z. B. Werkstatt, Med-Bay) als zusätzlicher `ShipRoomType` + eigenes System-Dokument, ohne bestehende Räume zu verändern.

## Abnahmekriterien Prototyp

- [ ] Blockout-Schiff mit Gang + den drei genannten Räumen begehbar.
- [ ] Jeder Raum ist über `GetRoomAnchor` auffindbar (keine harten Szenenpfade in anderem Code).
