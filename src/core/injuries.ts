import type { Injury } from "./records";
import type { Rng } from "./rng";

/**
 * Lingering injuries (arena rule, system-neutral). Rolled by the loser of a fight.
 * Severity grows with overkill damage. Death is rare (see rollInjury).
 * Original table written for this project; swap for richer tables later.
 */
interface Entry extends Omit<Injury, "fightsLeft"> {
  fights: number;
}

const TABLE: Entry[] = [
  { id: "bruised-ribs", name: "Bruised ribs", fights: 1, attackPenalty: 0, acPenalty: 0, hpPenalty: 2, initiativePenalty: 0 },
  { id: "black-eye", name: "Black eye", fights: 2, attackPenalty: -1, acPenalty: 0, hpPenalty: 0, initiativePenalty: 0 },
  { id: "twisted-ankle", name: "Twisted ankle", fights: 2, attackPenalty: 0, acPenalty: 0, hpPenalty: 0, initiativePenalty: -2 },
  { id: "cracked-shield-arm", name: "Cracked shield arm", fights: 3, attackPenalty: 0, acPenalty: -1, hpPenalty: 0, initiativePenalty: 0 },
  { id: "concussion", name: "Concussion", fights: 3, attackPenalty: -1, acPenalty: 0, hpPenalty: 0, initiativePenalty: -2 },
  { id: "gashed-thigh", name: "Gashed thigh", fights: 3, attackPenalty: 0, acPenalty: -1, hpPenalty: 3, initiativePenalty: -1 },
  { id: "broken-fingers", name: "Broken fingers", fights: 4, attackPenalty: -2, acPenalty: 0, hpPenalty: 0, initiativePenalty: 0 },
  { id: "punctured-lung", name: "Punctured lung", fights: 5, attackPenalty: -1, acPenalty: 0, hpPenalty: 5, initiativePenalty: -1 },
  { id: "shattered-knee", name: "Shattered knee", fights: 6, attackPenalty: -1, acPenalty: -1, hpPenalty: 0, initiativePenalty: -4 },
  { id: "deep-scar", name: "Deep scar (heals stiff)", fights: 8, attackPenalty: 0, acPenalty: 0, hpPenalty: 2, initiativePenalty: 0 },
];

export type InjuryOutcome = { injury: Injury } | { dead: true; reason: string } | { none: true };

/**
 * `overkill` is damage past zero HP, `maxHp` the loser's max HP. Higher overkill shifts the roll
 * toward worse entries. A fatal wound needs overkill >= maxHp AND a 1 on a d6 (about 1 in 6 of those).
 */
export function rollInjury(rng: Rng, overkill: number, maxHp: number, existing: number): InjuryOutcome {
  if (overkill >= maxHp && rng.d(6) === 1) return { dead: true, reason: "a fatal wound" };
  if (rng.chance(0.25) && overkill === 0) return { none: true };
  const shift = Math.min(4, Math.floor((overkill / Math.max(1, maxHp)) * 6)) + Math.min(2, existing);
  const idx = Math.min(TABLE.length - 1, rng.d(6) - 1 + shift);
  const e = TABLE[idx];
  const { fights, ...rest } = e;
  return { injury: { ...rest, fightsLeft: fights } };
}

/** Called after each fight a character takes part in. */
export function healInjuries(injuries: Injury[]): Injury[] {
  return injuries.map((i) => ({ ...i, fightsLeft: i.fightsLeft - 1 })).filter((i) => i.fightsLeft > 0);
}
