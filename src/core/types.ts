import type { Rng } from "./rng";

export type SystemId = "dnd5e" | "shadowdark" | "pf2e";

export type DamageType =
  | "slashing" | "piercing" | "bludgeoning"
  | "fire" | "cold" | "lightning" | "acid" | "poison"
  | "radiant" | "necrotic" | "force" | "spirit" | "mental";

/** Cross-system save categories. Each system maps its own saves onto these. */
export type SaveKind = "fortitude" | "reflex" | "will";

/** Conditions that can cross system boundaries; each system interprets them by its own rules. */
export type Condition = "prone" | "poisoned" | "offGuard";

export interface FightCtx {
  rng: Rng;
  round: number;
  log: (text: string) => void;
}

/**
 * A fighter as seen by the arena. Everything crossing a system boundary goes through this
 * interface and only this interface: AC, saves, damage, conditions. That is the translation layer.
 *
 * - `ac` is on the shared d20 scale (all supported systems roll d20 + bonus vs AC).
 * - `saveBonus` is the defender's modifier for a save of the given kind.
 * - Damage is delivered as (amount, type); the defender applies its own resistances and HP rules.
 */
export interface Combatant {
  readonly name: string;
  readonly system: SystemId;
  /** Level or CR-equivalent. */
  readonly level: number;
  hp: number;
  readonly maxHp: number;
  readonly ac: number;
  readonly down: boolean;
  saveBonus(kind: SaveKind): number;
  /** Perception-type DC used by Hide / Feint style abilities (10 + modifier). */
  perceptionDc(): number;
  hasCondition(c: Condition): boolean;
  addCondition(c: Condition, rounds: number): void;
  rollInitiative(rng: Rng): number;
  takeTurn(foe: Combatant, ctx: FightCtx): void;
  receiveDamage(amount: number, type: DamageType, ctx: FightCtx, source: string): void;
  heal(amount: number, ctx: FightCtx): void;
  /** Called once at the end of the fight (reset per-fight resources, tick conditions). */
  endFight(): void;
}
