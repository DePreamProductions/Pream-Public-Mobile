# Inventar System

Siehe zuerst [01-Architektur-Richtlinien.md](./01-Architektur-Richtlinien.md).

## Zweck

Für den Prototyp zunächst nur eine Hotbar: 9 Slots, aktivierbar über die Zifferntasten 1–9. Items können gedroppt werden; ist die Leiste voll, kann nichts weiter aufgesammelt werden. Wird ausschließlich über `InventorySystem.Instance` angesprochen (u. a. vom [Battle System](./02-Battle-System.md) für Item-Einsatz und vom [Hacking System](./08-Hacking-System.md) für Hack-Item-Voraussetzungen).

## Öffentliche Schnittstelle (Auszug)

```csharp
public interface IInventorySystem
{
    bool TryPickUp(ItemInstance item);       // false, wenn Leiste voll
    void DropItem(int slotIndex);
    void SelectSlot(int slotIndex);          // 0-8, entspricht Taste 1-9
    ItemInstance GetSelectedItem();
    IReadOnlyList<ItemInstance> GetSlots();  // Länge 9, Einträge können null sein

    event Action<int, ItemInstance> OnSlotChanged;
    event Action<int> OnSlotSelected;
}
```

## Datenmodell

```csharp
public class ItemDefinition : ScriptableObject
{
    public string itemId;
    public string displayName;
    public Sprite icon;
    public bool stackable;
    public int maxStackSize;
}

[Serializable]
public struct ItemInstance
{
    public ItemDefinition definition;
    public int stackCount;
}
```

## Feature-Details

- Genau **9 Slots** (Hotbar), keine separates Rucksack-Inventar im Prototyp (spätere Erweiterung möglich, siehe unten).
- Zifferntasten 1–9 rufen `SelectSlot(0..8)` auf.
- `TryPickUp`: schlägt fehl (Rückgabe `false`, Item bleibt in der Welt liegen), wenn kein Slot frei bzw. kein passender Stack mit Platz vorhanden ist.
- `DropItem`: entfernt Item aus dem Slot und erzeugt ein Welt-Objekt (Pickup) an der Spielerposition.

## Netzwerk-Aspekte

- Slot-Inhalte sind Teil des replizierten Spielerzustands (zumindest für den Besitzer; ob andere Spieler fremde Hotbars sehen, ist Designentscheidung – siehe [99-Offene-Fragen-Backlog.md](./99-Offene-Fragen-Backlog.md)).
- Gedroppte Items in der Welt müssen für alle Clients sichtbar/aufsammelbar synchronisiert sein (siehe [Network System](./12-Network-System.md)).

## Abhängigkeiten

- [Battle System](./02-Battle-System.md) – `UseItem` im Kampf.
- [Hacking System](./08-Hacking-System.md) – Item-Voraussetzung für bestimmte Hacks.
- [Network System](./12-Network-System.md) – Sync von Pickups/Inventarzustand.

## Erweiterbarkeit

- Zusätzliches Rucksack-/Lager-Inventar später als paralleles System (`IStorageInventorySystem`), ohne die Hotbar-Schnittstelle zu verändern.
- Stackbare/nicht-stackbare Items bereits im Datenmodell berücksichtigt.

## Abnahmekriterien Prototyp

- [ ] 9 Slots vorhanden, Auswahl per Taste 1–9 funktioniert.
- [ ] Aufsammeln bei voller Leiste schlägt nachweislich fehl (Item bleibt liegen).
- [ ] Droppen eines Items erzeugt ein aufsammelbares Welt-Objekt.
