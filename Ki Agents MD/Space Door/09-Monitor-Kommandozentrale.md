# Monitor / Kommandozentrale

Siehe zuerst [01-Architektur-Richtlinien.md](./01-Architektur-Richtlinien.md).

## Zweck

Zentraler Bildschirm im Raumschiff, über den praktisch alle übergeordneten Aktionen ausgelöst werden: Planeten laden (zum Bereisen oder zur Anzeige in der Planeten-Miniatur), Planeten vergleichen, Charakter-Upgrades (Gene), Hacking-Einstellungen, Charakterauswahl für Mitspieler, lokale Charakter-Presets sowie Server-/Lobby-Einstellungen.

Der Monitor ist selbst kein eigenständiges Gameplay-System, sondern eine **UI-Schicht**, die ausschließlich über die Schnittstellen der jeweils zuständigen Systeme handelt (kein eigener Zustand außer UI-State).

## Öffentliche Schnittstelle (Auszug)

```csharp
public interface IMonitorSystem
{
    void OpenPanel(MonitorPanel panel);
    void ClosePanel();
}

public enum MonitorPanel
{
    PlanetTravel, PlanetMapDisplay, PlanetComparison,
    CharacterUpgrade, HackingSettings, CharacterSelectForJoin,
    LocalCharacterPresets, ServerSettings
}
```

Jedes Panel ruft ausschließlich die Schnittstelle des zuständigen Systems auf:

| Panel | Ruft |
|---|---|
| Planet laden (bereisen) | [`PlanetSystem`](./04-Planet-System.md) + Reise-/Ladelogik |
| Planet laden (Miniatur-Anzeige) | [`PlanetMapSystem.LoadPlanet`](./07-Planeten-Miniatur-Navigation.md) |
| Planetenvergleich | [`PlanetSystem.GetAllPlanets`](./04-Planet-System.md) + Vergleichsdaten (Größe, Distanz, Typ, ...) |
| Charakter-Upgrade | [`GeneSystem`](./10-Gen-System.md) |
| Hacking-Einstellungen | [`HackingSystem`](./08-Hacking-System.md) |
| Charakterauswahl für Beitritt | [`NetworkSystem`](./12-Network-System.md) |
| Lokale Presets | Lokales Speichersystem (siehe unten) |
| Server-Einstellungen | [`NetworkSystem`](./12-Network-System.md) |

## Feature-Details

### Planetenvergleich

Tabellarische/UI-Gegenüberstellung mehrerer `PlanetDefinition`-Datensätze (Größe, Distanz, Typ, Zugriffsregeln, hackbar ja/nein etc.).

### Hacking-Einstellungen

- Auswahl, **was** gehackt werden soll (Planet/Dungeon/Objekt).
- Einstellbar: Hacken **in der Nähe** möglich vs. **Item muss erst in den Dungeon gebracht werden**, bevor gehackt werden kann (Kopplung an `IHackable.RequiresCarriedHackItem`, siehe [Hacking System](./08-Hacking-System.md)).

### Charakterauswahl für Beitritt

- Ermöglicht, andere Personen (Clients) mit einer Charakterauswahl der Lobby beitreten zu lassen.

### Lokale Charakter-Presets

- Speichern/Laden von Charakteren **lokal** (z. B. JSON in `Application.persistentDataPath`) als Presets.
- **Wichtige Einschränkung**: Ein Client kann sein lokal gespeichertes Charakter-Preset **nicht** beim Host laden (kein Cross-Machine-Zugriff auf lokale Presets) – das ist bewusstes Verhalten, kein Bug.

### Server-/Lobby-Einstellungen

- Online-Verbindung herstellen, Lobby erstellen.
- **Raumschiffname** = Lobbyname, muss **serverweit eindeutig** sein → beim Erstellen wird geprüft, ob der Name bereits vergeben ist; falls ja, Fehlermeldung statt Erstellung.
- Maximale Spieleranzahl einstellbar.
- Spieler blockieren/vorab den Beitritt verhindern (Blockliste, Prüfung beim Verbindungsversuch).

## Netzwerk-Aspekte

- Lobby-Erstellung, Namensprüfung (Eindeutigkeit), Blockliste und Spieler-Cap sind serverseitige/Matchmaking-Belange – siehe [Network System](./12-Network-System.md).
- UI-Aktionen im Monitor lösen über die jeweilige Systemschnittstelle Netzwerk-Requests aus; der Monitor selbst enthält keine Netzwerklogik.

## Abhängigkeiten

- [Planet System](./04-Planet-System.md), [Planeten-Miniatur & Navigation](./07-Planeten-Miniatur-Navigation.md), [Gen-System](./10-Gen-System.md), [Hacking System](./08-Hacking-System.md), [Network System](./12-Network-System.md).

## Erweiterbarkeit

- Neue Panels als zusätzlicher `MonitorPanel`-Eintrag + zugehörige UI-Komponente, die ein bestehendes Systeminterface aufruft – kein Eingriff in andere Panels nötig.

## Abnahmekriterien Prototyp

- [ ] Alle acht Panels sind aus dem Monitor erreichbar (auch wenn Inhalte teils minimal sind).
- [ ] Lobbyname-Eindeutigkeit wird geprüft, Fehlermeldung bei Duplikat.
- [ ] Blockliste verhindert nachweislich den Beitritt eines geblockten Spielers.
- [ ] Lokales Charakter-Preset speicher-/ladbar; Cross-Client-Laden beim Host ist nachweislich nicht möglich.
