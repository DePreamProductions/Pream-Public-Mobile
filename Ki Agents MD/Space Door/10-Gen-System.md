# Gen-System (Charakter-Upgrades)

Siehe zuerst [01-Architektur-Richtlinien.md](./01-Architektur-Richtlinien.md).

## Zweck

Außerhalb des Kampfes werden Charaktere über "Gene" (DNA-Stränge) aufgewertet: mehr Schrittzahl, zusätzliche Fähigkeiten (passiv/aktiv), verbesserte Werte etc. Wird ausschließlich über `GeneSystem.Instance` angesprochen, u. a. vom [Battle System](./02-Battle-System.md) (Basiswerte) und vom [Monitor](./09-Monitor-Kommandozentrale.md) (Upgrade-UI).

## Öffentliche Schnittstelle (Auszug)

```csharp
public interface IGeneSystem
{
    void ApplyGene(CharacterData character, GeneDefinition gene);
    void RemoveGene(CharacterData character, GeneDefinition gene);
    IReadOnlyList<GeneDefinition> GetEquippedGenes(CharacterData character);
    CharacterStats GetEffectiveStats(CharacterData character); // Basiswerte + alle Gene kombiniert

    event Action<CharacterData, GeneDefinition> OnGeneApplied;
}
```

## Datenmodell

```csharp
public class GeneDefinition : ScriptableObject
{
    public string geneName;
    public GeneCategory category;       // Stat, Fähigkeit, Bewegung, ...
    public List<StatModifier> statModifiers;
    public ActiveAbilityData grantedActiveAbility; // optional
    public PassiveAbilityData grantedPassiveAbility; // optional
    public List<GeneDefinition> prerequisites; // optionale Abhängigkeiten für Progression
}
```

## Feature-Details

- Gene werden einem Charakter außerhalb des Kampfes zugewiesen (über den [Monitor](./09-Monitor-Kommandozentrale.md), Panel "Charakter-Upgrade").
- `GetEffectiveStats` liefert die kombinierten Werte (Basis + alle aktiven Gene) – dies ist die Quelle für `BattleSettings.maxMoveDistancePerTurn`, Initiative-Speed, HP etc. im [Battle System](./02-Battle-System.md).
- Gene können sowohl reine Statboni (`statModifiers`) als auch neue Fähigkeiten (`grantedActiveAbility`/`grantedPassiveAbility`) gewähren.
- Optionale Progression über `prerequisites` (Gen A muss vorhanden sein, bevor Gen B ausrüstbar ist) – für Prototyp optional, aber von Anfang an im Datenmodell vorgesehen.

## Netzwerk-Aspekte

- Ausgerüstete Gene sind Teil des replizierten Charakterzustands (andere Spieler/der Server müssen wissen, welche Fähigkeiten/Werte ein Charakter aktuell hat), siehe [Network System](./12-Network-System.md).

## Abhängigkeiten

- [Battle System](./02-Battle-System.md) – nutzt `GetEffectiveStats` und gewährte Fähigkeiten.
- [Monitor](./09-Monitor-Kommandozentrale.md) – UI zum Zuweisen von Genen.

## Erweiterbarkeit

- Neues Gen = neues `GeneDefinition`-Asset.
- Neue `GeneCategory`-Werte für zukünftige Upgrade-Arten (z. B. Aussehen, Ressourcenproduktion) ohne Bruch der Schnittstelle.

## Abnahmekriterien Prototyp

- [ ] Mind. 3 Gene definiert: eines mit reinem Statbonus, eines mit passiver Fähigkeit, eines mit aktiver Fähigkeit.
- [ ] Zuweisen eines Gens wirkt sich nachweislich im Kampf aus (z. B. höhere Initiative oder mehr Bewegungsreichweite).
