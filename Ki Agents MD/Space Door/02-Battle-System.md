# Battle System

Siehe zuerst [01-Architektur-Richtlinien.md](./01-Architektur-Richtlinien.md).

## Zweck

Rundenbasiertes, taktisches Kampfsystem auf einem Gitter-Kampffeld. Wird ausschließlich über `BattleSystem.Instance` angesprochen – inklusive sämtlicher Einstellungen (Kampffeldgröße, Zuganzahl etc.).

## Öffentliche Schnittstelle (Auszug)

```csharp
public interface IBattleSystem
{
    void StartBattle(BattleStartContext context);
    void EndBattle(BattleResult result);

    void ApplySettings(BattleSettings settings);
    BattleSettings GetCurrentSettings();

    // Zug-Aktionen (vom aktuell aktiven Spieler aufgerufen)
    void EndTurn();
    void UseItem(ItemInstance item, GridCell target);
    void SelectAttack(ActiveAbilityData ability);
    void ExecuteAttack(GridCell targetOrDirection);
    void MoveTo(GridCell destination);

    event Action<TurnOrderEntry> OnTurnStarted;
    event Action<BattleResult> OnBattleEnded;
    event Action<GridCell, GridCell> OnUnitMoved;
    event Action<AttackExecutedContext> OnAttackExecuted;
}
```

Alle Einstellungen (siehe unten) laufen über `BattleSettings`/`ApplySettings`, nicht über direkte Referenzen auf Kampffeld-Objekte.

## Datenmodell

### `BattleSettings` (Struct, in ScriptableObject verpackt)

Pro Charakter (ScriptableObject) editierbar, speicher- und ladbar:

```csharp
[Serializable]
public struct BattleSettings
{
    public GridShape gridShape;          // z.B. Hexagon mit 6 Ecken, Größe konfigurierbar
    public int gridRadius;               // Kampffeldgröße
    public bool useRandomGrid;           // random generieren vs. vorhandenes Layout nutzen
    public GridLayoutPreset predefinedLayout; // falls useRandomGrid == false
    public MovementMode movementMode;    // EinzelSchrittEinmalig vs. MehrfachBisMaximum
    public int maxMoveDistancePerTurn;   // Basiswert, wird von Genen/Buffs modifiziert
    public BattleStartTriggerType startTrigger; // Trigger-Collider vs. Distanz
    public float startTriggerRadius;     // falls Distanz-basiert
}

public enum MovementMode { EinmaligBisZuMaximum, MehrfachBisMaximum }
public enum BattleStartTriggerType { TriggerCollider, DistanceToPoint }
```

### Kampffeld (Grid)

- Sechseckiges Kampffeld ("6 Ecken") – Grid-Layout ist eine Hexagon-Fläche aus einzelnen Feldern/Zellen (`GridCell`).
- Zwei Erzeugungsmodi, per `BattleSettings.useRandomGrid` wählbar:
  - **Random**: prozedural erzeugt (Größe/Hindernisse aus Settings).
  - **Vorhanden**: ein vordefiniertes `GridLayoutPreset`-Asset wird geladen.
- `GridCell` kennt Position, Begehbarkeit, aktuell stehende Einheit, Höhenstufe (optional, Erweiterung).

### Angriffsreihenfolge (Initiative)

- `TurnOrderEntry`-Liste, sortiert nach effektivem Speed-Wert (Basiswert + Buffs/Debuffs).
- Buffs/Debuffs können die Position in der Liste verändern (schneller = weiter vorne, langsamer = weiter hinten) – Neuberechnung nach jeder Statusänderung, die Initiative beeinflusst.
- Liste ist für alle Teilnehmer sichtbar/UI-anzeigbar.

### Fähigkeiten (modular, ScriptableObjects)

```csharp
public abstract class AbilityData : ScriptableObject { public string abilityName; public Sprite icon; }

public class PassiveAbilityData : AbilityData
{
    public List<StatModifier> modifiers; // z.B. +Speed, +MaxHP, +Movement
}

public class ActiveAbilityData : AbilityData
{
    public AttackRangeData range;
    public DamageFalloffSettings falloff;
    public int baseDamage;
    public List<AbilityEffect> onHitEffects; // Status, Buff/Debuff, etc.
}
```

- **Passiv**: wirkt dauerhaft/automatisch (mehr Stats, schneller in der Initiative, mehr Bewegungsreichweite etc.).
- **Aktiv**: Angriffe (z. B. Flammenatem). Außerhalb des Kampfes UI zum Hinzufügen/Zuweisen aktiver Fähigkeiten zu einem Charakter (Loadout-Auswahl), verknüpft mit dem [Gen-System](./10-Gen-System.md).

### Angriffsreichweite/-muster

```csharp
[Serializable]
public class AttackRangeData
{
    public AttackShapeType shapeType;      // RadiusUmAngreifer, Richtung
    public int maxDistance;                // Felder vom Angreifer aus
    public List<HexDirection> directions;  // falls Richtung: eine oder mehrere Richtungen
}
public enum AttackShapeType { RadiusUmAngreifer, Richtung }

[Serializable]
public class DamageFalloffSettings
{
    public bool weakensWithDistance;
    public AnimationCurve falloffCurve; // optional, für nicht-lineares Abschwächen
}
```

- Hover mit der Maus über eine Richtung → visuelle farbliche Markierung der betroffenen Felder (Preview).
- Ob eine Attacke mit Entfernung schwächer wird, ist Teil der Ability-Definition und wird **auch in der Attacken-Auswahl-UI angezeigt** (z. B. Farbverlauf/Icon).
- Bei der Zielauswahl: **HP der Ziele wird angezeigt** (über den betroffenen Feldern/Einheiten).

### Zugoptionen pro Runde

Ein Spieler kann in seinem Zug **eine** der folgenden Aktionen wählen (bzw. Bewegung + eine weitere, je nach `MovementMode`):

1. **Runde beenden** (`EndTurn`) → nächster in der Initiative-Liste ist dran.
2. **Item einsetzen** (`UseItem`) – Inventar-Zugriff über [Inventar-System](./11-Inventar-System.md).
3. **Attacke auswählen und ausführen** (`SelectAttack` → `ExecuteAttack`) – nur wenn in diesem Zug noch keine Attacke ausgeführt wurde.
4. **Bewegen** (`MoveTo`) – entlang des Feldmusters, bis zu `maxMoveDistancePerTurn` (modifiziert durch Gene/Buffs).

`MovementMode` steuert, ob Bewegung nur **einmalig gesamt** (ein Bewegungsvorgang bis zu X Felder, danach keine weitere Bewegung mehr in dieser Runde) oder **mehrfach bis zum Maximum** (mehrere kleinere Bewegungen, solange das Kontingent reicht) erlaubt ist. Einstellung ist Teil von `BattleSettings`.

Maximale Schrittzahl pro Charakter ist **modular außerhalb des Kampfes** upgradebar (siehe [Gen-System](./10-Gen-System.md)).

### Kampfstart

Automatischer Kampfstart über `BattleSettings.startTrigger`:

- `TriggerCollider`: Betreten eines Trigger-Volumens löst `StartBattle` aus.
- `DistanceToPoint`: Unterschreiten einer Distanz zu einem definierten Startpunkt löst `StartBattle` aus.

Auswahl ist pro Encounter/Charakter-Setup konfigurierbar.

## Netzwerk-Aspekte

- Initiative-Liste, aktuelle Runde, Grid-Zustand (Einheiten-Positionen, HP), ausgeführte Aktionen müssen für alle Teilnehmer eines Kampfes repliziert werden.
- Serverautoritative Validierung von Zügen (Reichweite, Bewegungskontingent, Cooldowns) – siehe [Network System](./12-Network-System.md).

## Abhängigkeiten (nur über deren Schnittstellen)

- [Inventar-System](./11-Inventar-System.md) – Item-Einsatz im Kampf.
- [Gen-System](./10-Gen-System.md) – Basiswerte (Speed, HP, Movement), freigeschaltete Fähigkeiten.
- [Enemy AI](./13-Enemy-AI.md) – steuert gegnerische Einheiten über dieselbe Schnittstelle wie ein Spieler-Zug.
- [Network System](./12-Network-System.md) – Synchronisation.

## Erweiterbarkeit

- Neue Angriffsformen: neues `AttackShapeType` + Implementierung einer `IAttackPatternResolver`-Strategie, kein Eingriff in `BattleSystem` selbst nötig.
- Neue Statuseffekte: neue `AbilityEffect`-Subklasse.
- Neue Kampffeld-Formen (nicht nur Hexagon): `GridShape`-Enum + Generator-Strategie erweitern.

## Abnahmekriterien Prototyp

- [ ] Kampf startet automatisch (mind. eine Trigger-Variante) und lädt ein Hexagon-Grid (random ODER preset).
- [ ] Initiative-Liste wird berechnet, angezeigt und reagiert auf mind. einen Buff/Debuff.
- [ ] Zug-Aktionen End/Item/Attacke/Bewegen funktionieren inkl. `MovementMode`-Unterscheidung.
- [ ] Mind. eine passive und eine aktive Fähigkeit als ScriptableObject vorhanden und im Kampf wirksam.
- [ ] Mind. ein Radius- und ein Richtungs-Angriff inkl. Hover-Markierung und Falloff-Anzeige.
- [ ] HP-Anzeige bei Zielauswahl funktioniert.
- [ ] `BattleSettings` pro Charakter speicher-/ladbar (z. B. JSON).
