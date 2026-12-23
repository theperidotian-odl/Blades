import type { Combatant, Condition, DamageType, FightCtx, SaveKind, SystemId } from "./types";
import type { Rng } from "./rng";

export type DamageMod = "resist" | "vulnerable" | "immune";

/** Shared plumbing: HP, conditions, damage application, logging. Systems extend this. */
export abstract class BaseCombatant implements Combatant {
  hp: number;
  protected conditions = new Map<Condition, number>();
  protected damageMods: Partial<Record<DamageType, DamageMod>> = {};

  constructor(
    readonly name: string,
    readonly system: SystemId,
    readonly level: number,
    readonly maxHp: number,
  ) {
    this.hp = maxHp;
  }

  get down() {
    return this.hp <= 0;
  }

  abstract get ac(): number;
  abstract saveBonus(kind: SaveKind): number;
  abstract perceptionDc(): number;
  abstract rollInitiative(rng: Rng): number;
  abstract takeTurn(foe: Combatant, ctx: FightCtx): void;

  hasCondition(c: Condition) {
    return (this.conditions.get(c) ?? 0) > 0;
  }
  addCondition(c: Condition, rounds: number) {
    this.conditions.set(c, Math.max(rounds, this.conditions.get(c) ?? 0));
  }
  protected tickConditions() {
    for (const [c, n] of this.conditions) {
      if (n <= 1) this.conditions.delete(c);
      else this.conditions.set(c, n - 1);
    }
  }
  protected clearCondition(c: Condition) {
    this.conditions.delete(c);
  }

  /** Systems override to add their own rules (flat reduction, temp HP...). */
  protected adjustDamage(amount: number, type: DamageType): number {
    const m = this.damageMods[type];
    if (m === "immune") return 0;
    if (m === "resist") return Math.floor(amount / 2);
    if (m === "vulnerable") return amount * 2;
    return amount;
  }

  receiveDamage(amount: number, type: DamageType, ctx: FightCtx, source: string) {
    const dealt = this.adjustDamage(amount, type);
    this.hp -= dealt;
    ctx.log(`${source}: ${dealt} ${type} to ${this.name} (${Math.max(0, this.hp)}/${this.maxHp} HP).`);
    if (dealt > 0) this.afterDamage(dealt, type, ctx);
  }

  protected afterDamage(_dealt: number, _type: DamageType, _ctx: FightCtx) {}

  heal(amount: number, ctx: FightCtx) {
    const before = this.hp;
    this.hp = Math.min(this.maxHp, this.hp + amount);
    ctx.log(`${this.name} recovers ${this.hp - before} HP (${this.hp}/${this.maxHp}).`);
  }

  endFight() {
    this.conditions.clear();
  }
}
