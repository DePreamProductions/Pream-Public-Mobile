# Hacking System

Siehe zuerst [01-Architektur-Richtlinien.md](./01-Architektur-Richtlinien.md).

## Zweck

Ermöglicht das Hacken von Planeten (Oberfläche sichtbar machen), Dungeons/Orten (Informationen beschaffen) sowie einzelnen Objekten (Türen, Kameras, Sicherheitssysteme). Modular pro hackbarem Objekt und netzwerk-sichtbar (andere Clients sehen laufende Hacks in Echtzeit).

## Hierarchie

```
Planet
 └─ Dungeon / Ort
     └─ Objekt (Tür, Kamera, Sicherheitssystem, Laser, ...)
```

Jede Ebene kann eigene Hack-Anforderungen/-Ergebnisse haben.

## Öffentliche Schnittstelle (Auszug)

```csharp
public interface IHackingSystem
{
    bool IsPlanetRevealed(string planetId);
    void HackPlanet(string planetId, PlayerRef initiator);

    void BeginHack(IHackable target, PlayerRef initiator);
    void CancelHack(IHackable target, PlayerRef initiator);

    event Action<IHackable, PlayerRef> OnHackStarted;   // für Netzwerk-Sichtbarkeit anderer Clients
    event Action<IHackable, HackResult> OnHackCompleted;
}

public interface IHackable
{
    string ObjectId { get; }
    HackDifficulty Difficulty { get; }
    bool RequiresCarriedHackItem { get; } // Item muss vorher in den Dungeon gebracht werden
    void OnHackSucceeded(PlayerRef initiator);
    void OnHackFailed(PlayerRef initiator);
}
```

## Feature-Details

### Planeten-Ebene

- `PlanetDefinition.requiresHackToReveal` (siehe [Planet System](./04-Planet-System.md)) steuert, ob die Oberfläche erst nach `HackPlanet` sichtbar wird oder standardmäßig sichtbar ist.

### Objekt-Ebene (modulare `IHackable`-Implementierungen)

Beispiele, jeweils eigene Klasse, die `IHackable` implementiert:

- `HackableDoor` – öffnen/schließen.
- `HackableCamera` – einsehen, Infrarot/Nachtsicht umschalten.
- `HackableSecuritySystem` – deaktivieren (z. B. Laser, Alarme).

Neue hackbare Objekttypen werden durch neue `IHackable`-Implementierungen ergänzt, ohne `HackingSystem` selbst zu ändern (Registrierung z. B. über Interface-Discovery/Registry beim Szenen-Laden).

### Hack-Voraussetzungen

- `RequiresCarriedHackItem`: Hacken ist erst möglich, nachdem ein passendes Item in den Dungeon gebracht wurde (Kopplung an [Inventar-System](./11-Inventar-System.md)).
- Alternative: Hacken "in der Nähe" ohne Item-Voraussetzung – Auswahl pro Objekt/Dungeon konfigurierbar (siehe auch [Monitor](./09-Monitor-Kommandozentrale.md), Hacking-Einstellungen).

## Netzwerk-Aspekte

- `OnHackStarted`/`OnHackCompleted` werden an alle Clients im selben Dungeon repliziert, damit andere Spieler den Hack-Vorgang live sehen (z. B. Tür animiert sich, während ein anderer Spieler sichtbar am Panel hackt).
- Ergebnis (z. B. Tür-Zustand offen/geschlossen, Kamera-Modus) ist Teil des replizierten Objekt-Zustands, serverautoritativ bestätigt.

## Abhängigkeiten

- [Planet System](./04-Planet-System.md) – `requiresHackToReveal`.
- [Dungeon Generator](./03-Dungeon-Generator.md) – hackbare Objekte müssen bei Generierung korrekt registriert werden.
- [Inventar-System](./11-Inventar-System.md) – Hack-Item-Voraussetzung.
- [Monitor](./09-Monitor-Kommandozentrale.md) – zentrale Hacking-Einstellungen/-Auswahl.
- [Network System](./12-Network-System.md) – Sync von Hack-Fortschritt und -Ergebnis.

## Erweiterbarkeit

- Neue hackbare Objekte: neue `IHackable`-Klasse.
- Neue Hack-Mechaniken (Minispiele, Schwierigkeitsgrade): `HackDifficulty`/Ausführungsstrategie hinter `IHackExecutionStrategy` austauschbar, unabhängig vom Interface.

## Abnahmekriterien Prototyp

- [ ] Ein Planet mit `requiresHackToReveal = true` zeigt Oberfläche erst nach erfolgreichem `HackPlanet`.
- [ ] Mind. eine `HackableDoor`-Instanz hackbar (öffnen/schließen).
- [ ] Ein zweiter Testclient sieht den Hack-Vorgang/-Erfolg eines anderen Spielers live.
