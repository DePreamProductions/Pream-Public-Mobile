# Architektur-Richtlinien

Verbindlich für **alle** Systeme in diesem Projekt. Jedes System-Dokument verweist hierher statt Regeln zu wiederholen.

## 1. Ein System = eine Schnittstelle

Jedes Feature (Battle, Dungeon-Generator, Hacking, Inventar, …) wird als eigenständiges System gebaut, das ausschließlich über **eine** öffentliche Schnittstelle angesprochen wird.

- Pro System ein Interface `I<System>System` (z. B. `IBattleSystem`) plus eine MonoBehaviour-Singleton-Implementierung `<System>System` (z. B. `BattleSystem`), erreichbar über `<System>System.Instance`.
- Andere Systeme dürfen **nur** öffentliche Methoden/Properties/Events der Schnittstelle nutzen. Kein Zugriff auf interne Klassen, private Felder oder Szenenobjekte eines fremden Systems.
- Kommunikation zwischen Systemen bevorzugt über **Events/Callbacks** (C#-Events oder `UnityEvent`), damit Systeme sich nicht direkt kennen müssen (lose Kopplung). Direkte Methodenaufrufe über die Schnittstelle sind für Anfragen ("gib mir Zustand X") in Ordnung, für Reaktionen ("wenn X passiert, tu Y") sind Events vorzuziehen.

## 2. Einstellungen laufen über das System, nicht daneben

Alle Konfigurationswerte eines Systems (z. B. Kampffeldgröße, maximale Spieleranzahl, Planetengröße) werden **über die Schnittstelle des jeweiligen Systems** gesetzt/gelesen – nie durch direktes Verändern von Szenenobjekten von außen.

- Konfigurationen werden als **ScriptableObjects** modelliert, die intern ein **serialisierbares Struct** mit den eigentlichen Werten halten (siehe Battle System als Referenzbeispiel: `CharacterBattleSettings` SO enthält ein `BattleSettings`-Struct).
- Struct statt reinem SO-Feld-Wirrwarr, damit Werte einfach kopiert, verglichen, gespeichert (JSON) und zur Laufzeit geladen werden können (z. B. Presets, Savegames, Netzwerk-Sync).
- Jedes System bietet Methoden zum Laden/Anwenden eines Settings-Objekts: `ApplySettings(XSettings settings)` bzw. `GetCurrentSettings()`.

## 3. ScriptableObjects für Daten, MonoBehaviours für Verhalten

- Fähigkeiten, Attacken, Gene, Planeten-Definitionen, Item-Definitionen, Dekorations-Prefab-Listen etc. sind **ScriptableObjects** (Designer-editierbar, ohne Szenenbindung).
- Laufzeit-Logik/Ausführung übernehmen MonoBehaviours bzw. reine C#-Klassen, die diese SOs referenzieren und interpretieren.

## 4. Modularität & Erweiterbarkeit

- Neue Varianten (neue Attacke, neuer Planetentyp, neues hackbares Objekt, neues Item) müssen sich **ohne Änderung an bestehendem Code** hinzufügen lassen – i. d. R. durch: neues ScriptableObject-Asset anlegen und in eine Liste/Registry eintragen, oder neue Klasse, die ein bestehendes Interface implementiert (z. B. `IHackable`, `IAbilityEffect`).
- Bevorzugt: Interfaces + Strategy-Pattern für austauschbares Verhalten (z. B. Angriffsmuster, KI-Entscheidungsschritte) statt große `switch`-Blöcke.

## 5. Netzwerk-Bewusstsein von Anfang an

- Jedes System, dessen Zustand für andere Spieler sichtbar sein muss (Position, HP, Inventar, Tür-Zustand, Hacking-Fortschritt, NPC-Bewegung …), definiert von Beginn an, **welche Zustandsänderungen** über das [Network System](./12-Network-System.md) repliziert werden müssen. Diese Punkte werden im jeweiligen System-Dokument unter "Netzwerk-Aspekte" gelistet.
- Server-autoritative Grundannahme: spielrelevante Entscheidungen (Trefferberechnung, Inventar-Änderung, Tür-Zustand) werden serverseitig validiert; Clients zeigen Vorschau/Prediction wo sinnvoll.

## 6. Namenskonvention

| Element | Konvention | Beispiel |
|---|---|---|
| System-Interface | `I<Name>System` | `IBattleSystem` |
| System-Singleton | `<Name>System` | `BattleSystem` |
| Settings-ScriptableObject | `<Name>Settings` | `BattleSettings` (als Struct) / `CharacterBattleSettingsSO` |
| Daten-ScriptableObject | `<Name>Definition` bzw. `<Name>Data` | `PlanetDefinition`, `AbilityData` |
| Fähigkeits-Interface | `IAbility`, `IPassiveAbility`, `IActiveAbility` | – |
| Hackbares Objekt | `IHackable` | `HackableDoor`, `HackableCamera` |

## 7. Ordnerstruktur (Vorschlag, im Code-Projekt)

```
Assets/
  _Space Door/
    Scripts/
      Battle/
      DungeonGenerator/
      Planets/
      Spaceship/
      Hacking/
      Inventory/
      Network/
      Genes/
      AI/
      Shared/          <- Interfaces, Basisklassen, Utility, keine Systemlogik
    ScriptableObjects/
      Battle/
      Planets/
      Items/
      Genes/
    Prefabs/
    Scenes/
```

## 8. Prototyp-Priorität

Ziel ist zunächst ein **vollständiger, spielbarer Prototyp**, kein Feature-Vollausbau. Für jedes System gilt: erst die Kernschleife (Interface + Minimalfunktion) lauffähig bekommen, dann Detailfeatures aus der jeweiligen Datei ergänzen. Jedes System-Dokument enthält dazu einen Abschnitt "Abnahmekriterien Prototyp".
