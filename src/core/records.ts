import type { Combatant, SystemId } from "./types";
import type { Rng } from "./rng";

export interface Injury {
  id: string;
  name: string;
  /** Fights remaining before it heals. */
  fightsLeft: number;
  /** Penalties are applied by every system the same way, in that system's own terms. */
  attackPenalty: number;
  acPenalty: number;
  hpPenalty: number;
  initiativePenalty: number;
}

export interface FighterRecord {
  id: string;
  name: string;
  system: SystemId;
  kind: "character" | "monster";
  /** Class or monster id. */
  role: string;
  level: number;
  xp: number;
  /** System-specific persistent data (abilities, max HP, gear...). */
  data: Record<string, any>;
  injuries: Injury[];
  wins: number;
  losses: number;
  draws: number;
  elo: number;
  alive: boolean;
}

export interface BestiaryEntry {
  id: string;
  name: string;
  /** Level or CR-equivalent, the same scale as character level. */
  threat: number;
}

export interface SystemModule {
  id: SystemId;
  name: string;
  /** Attribution / licence line shown in the UI and README. */
  attribution: string;
  maxLevel: number;
  generateCharacter(rng: Rng, name: string): FighterRecord;
  bestiary(): BestiaryEntry[];
  spawnMonster(rng: Rng, entryId?: string): FighterRecord;
  toCombatant(rec: FighterRecord, rng: Rng): Combatant;
  /** Apply gained levels to the record (HP, features). Returns log lines. */
  levelUp(rec: FighterRecord, rng: Rng): string[];
}

/** Cumulative arena XP needed for each level (index = level). Mirrors the 5e curve; all systems share it. */
export const XP_FOR_LEVEL = [0, 0, 300, 900, 2700, 6500, 14000];

export function levelForXp(xp: number, max: number): number {
  let level = 1;
  for (let l = 2; l < XP_FOR_LEVEL.length && l <= max; l++) if (xp >= XP_FOR_LEVEL[l]) level = l;
  return level;
}

export function sumInjuries(rec: FighterRecord) {
  const t = { attack: 0, ac: 0, hp: 0, initiative: 0 };
  for (const i of rec.injuries) {
    t.attack += i.attackPenalty;
    t.ac += i.acPenalty;
    t.hp += i.hpPenalty;
    t.initiative += i.initiativePenalty;
  }
  return t;
}
