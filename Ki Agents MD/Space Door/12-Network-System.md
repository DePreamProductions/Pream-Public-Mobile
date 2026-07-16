# Network System

Siehe zuerst [01-Architektur-Richtlinien.md](./01-Architektur-Richtlinien.md).

## Zweck

Zentrale Synchronisationsschicht für alle Systeme, die geteilten Zustand haben (Spielerposition, Inventar, aufgehobene Items, Kampf, Hacking, Cryo-Warteschlange, Lobby/Server-Einstellungen). Andere Systeme lösen Netzwerk-Sync **nicht selbst per eigenem Transport-Code** aus, sondern über die Schnittstelle des `NetworkSystem` bzw. über dessen Replikations-Bausteine (z. B. Networked-Variablen/RPCs eines darunterliegenden Netzwerk-Frameworks).

## Öffentliche Schnittstelle (Auszug)

```csharp
public interface INetworkSystem
{
    void CreateLobby(LobbySettings settings);
    void JoinLobby(string lobbyName, PlayerJoinRequest request);
    bool IsLobbyNameAvailable(string lobbyName);

    void BlockPlayer(PlayerId playerId);
    void UnblockPlayer(PlayerId playerId);

    bool IsServer { get; }
    bool IsHost { get; }

    event Action<PlayerRef> OnPlayerJoined;
    event Action<PlayerRef> OnPlayerLeft;
    event Action<string> OnLobbyCreationFailed; // z.B. Name bereits vergeben
}
```

```csharp
[Serializable]
public struct LobbySettings
{
    public string shipName;     // = Lobbyname, muss eindeutig sein
    public int maxPlayers;
    public List<PlayerId> blockedPlayers;
}
```

## Feature-Details

### Lobby/Server

- `CreateLobby` prüft über `IsLobbyNameAvailable`, ob der gewünschte Raumschiffname (= Lobbyname) bereits vergeben ist → bei Kollision Fehler statt Erstellung (angebunden an [Monitor](./09-Monitor-Kommandozentrale.md), Server-Einstellungen).
- Maximale Spieleranzahl und Blockliste werden bei `JoinLobby` serverseitig geprüft; geblockte Spieler werden vor dem Beitritt abgewiesen.

### Zu synchronisierende Bereiche (Checkliste, pro System siehe jeweiliges Dokument)

| Bereich | Was wird repliziert | Referenz |
|---|---|---|
| Spieler | Position, Rotation, Basis-Zustand | – |
| Inventar | Slot-Inhalte, Pickups in der Welt | [Inventar-System](./11-Inventar-System.md) |
| Kampf | Initiative-Liste, Grid-Zustand, HP, Aktionen | [Battle System](./02-Battle-System.md) |
| Hacking | Hack-Start/-Fortschritt/-Ergebnis, Objektzustand | [Hacking System](./08-Hacking-System.md) |
| Cryo-Kammer | Warteschlange, Spawn-Events | [Cryo-Kammer](./06-Cryo-Kammer.md) |
| Planeten-Miniatur | Spielerpositionen, geteilte Marker | [Planeten-Miniatur & Navigation](./07-Planeten-Miniatur-Navigation.md) |
| Dungeon | Seed/Layout bei Runtime-Generierung | [Dungeon Generator](./03-Dungeon-Generator.md) |
| NPC | Position/Zustand des Beispiel-NPCs | siehe unten |

### Beispiel-NPC (Referenzimplementierung für Sync-Muster)

- Ein einfacher NPC, der serverseitig zwischen Wegpunkten patrouilliert ("geht"), dessen Position/Animation-Zustand an alle Clients repliziert wird.
- Dient als **Referenzmuster**, wie zukünftige KI-gesteuerte, netzwerk-synchronisierte Objekte (z. B. Gegner außerhalb des Kampfes) aufgebaut werden sollen: Server berechnet Bewegung, Clients interpolieren den replizierten Zustand.

```csharp
public interface INetworkedNpc
{
    string NpcId { get; }
    void ServerTick(float deltaTime); // nur auf Server ausgeführt
}
```

## Netzwerk-Aspekte (Meta)

- Framework-Wahl (z. B. Unity Netcode for GameObjects, Mirror, Fish-Networking) ist eine technische Grundsatzentscheidung, die vor Beginn der Implementierung getroffen werden sollte – siehe [99-Offene-Fragen-Backlog.md](./99-Offene-Fragen-Backlog.md).
- Server-autoritatives Modell als Grundannahme für alle spielrelevanten Entscheidungen (siehe [01-Architektur-Richtlinien.md](./01-Architektur-Richtlinien.md), Punkt 5).

## Abhängigkeiten

- Wird von praktisch allen anderen Systemen genutzt (siehe Tabelle oben) – bleibt selbst aber unabhängig von deren interner Logik (kennt nur, *dass* Zustand X repliziert werden muss, nicht *wie* X inhaltlich funktioniert).

## Erweiterbarkeit

- Neue zu synchronisierende Systeme tragen sich in die Checkliste/Registrierung ein, ohne den Netzwerk-Kern zu verändern.

## Abnahmekriterien Prototyp

- [ ] Lobby erstellen inkl. Namens-Eindeutigkeitsprüfung funktioniert.
- [ ] Zwei Clients sehen sich gegenseitig (Position) in Echtzeit.
- [ ] Beispiel-NPC bewegt sich serverseitig und wird auf allen Clients synchron angezeigt.
- [ ] Aufgehobenes Item verschwindet nachweislich auf allen Clients gleichzeitig aus der Welt.
