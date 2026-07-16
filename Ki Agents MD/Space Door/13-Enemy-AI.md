# Enemy AI

Siehe zuerst [01-Architektur-Richtlinien.md](./01-Architektur-Richtlinien.md).

## Zweck

Kampf-KI, die für gegnerische Einheiten im [Battle System](./02-Battle-System.md) logisch den nächsten Zug bestimmt (Bewegen, Fähigkeit/Angriff einsetzen etc.) und ausschließlich über dieselbe Schnittstelle handelt, die auch Spielerzüge auslöst.

## Öffentliche Schnittstelle (Auszug)

```csharp
public interface IEnemyAiController
{
    void TakeTurn(BattleContext context); // wird vom BattleSystem aufgerufen, wenn ein KI-Unit am Zug ist
}
```

Die KI ruft intern **ausschließlich** `BattleSystem.Instance`-Methoden auf (`MoveTo`, `SelectAttack`, `ExecuteAttack`, `EndTurn`) – sie hat keinen privilegierten Zugriff auf Kampfzustand, den ein menschlicher Spieler nicht auch hätte.

## Feature-Details

### Entscheidungsablauf (pro Zug)

1. **Zustand erfassen**: verfügbare Ziele (Position, HP), eigene Position, eigene Fähigkeiten (aktiv/passiv), verbleibendes Bewegungskontingent – alles über die `BattleSystem`-Schnittstelle abgefragt.
2. **Ziel bewerten**: einfache Heuristik für den Prototyp, z. B. nächstgelegenes Ziel oder Ziel mit niedrigster HP in Reichweite.
3. **Aktion wählen**:
   - Ist ein Ziel bereits in Angriffsreichweite (unter Berücksichtigung `AttackRangeData`) → `SelectAttack` + `ExecuteAttack`.
   - Ist kein Ziel erreichbar → `MoveTo` in Richtung des bewerteten Ziels, innerhalb des Bewegungskontingents.
   - Kein sinnvoller Zug möglich → `EndTurn`.
4. **Zug abschließen**: nach Aktion(en) gemäß Kampfregeln (eine Attacke pro Zug, siehe [Battle System](./02-Battle-System.md)) `EndTurn` aufrufen.

### Aufbau als austauschbare Strategie

- `IEnemyAiController` als Interface, damit unterschiedliche Gegnertypen unterschiedliche Strategien bekommen können (z. B. `AggressiveAiController`, `DefensiveAiController`), ohne dass `BattleSystem` etwas über die konkrete Strategie wissen muss.

## Netzwerk-Aspekte

- KI-Entscheidungen laufen serverseitig (Server ist ohnehin autoritativ für Kampf-Aktionen, siehe [Battle System](./02-Battle-System.md) und [Network System](./12-Network-System.md)); Clients sehen nur die Resultate (Bewegung, Angriff) repliziert.

## Abhängigkeiten

- [Battle System](./02-Battle-System.md) – einzige Schnittstelle, über die die KI handelt.

## Erweiterbarkeit

- Neue KI-Verhalten als zusätzliche `IEnemyAiController`-Implementierung, zuweisbar pro Gegnertyp (z. B. über ein Feld auf der Gegner-`CharacterData`).

## Abnahmekriterien Prototyp

- [ ] Mindestens eine KI-Einheit führt in ihrem Zug automatisch eine sinnvolle Aktion aus (Bewegen oder Angreifen).
- [ ] KI verletzt keine Kampfregeln (max. eine Attacke pro Zug, Bewegungskontingent eingehalten).
