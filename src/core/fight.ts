import type { Combatant } from "./types";
import type { Rng } from "./rng";

export interface FightResult {
  /** 0 = first combatant won, 1 = second, null = draw. */
  winner: 0 | 1 | null;
  rounds: number;
  timedOut: boolean;
  hpLeft: [number, number];
  /** Damage past zero HP for each side; used to decide injury severity. */
  overkill: [number, number];
  log: string[];
}

const MAX_ROUNDS = 30;

export function runFight(a: Combatant, b: Combatant, rng: Rng): FightResult {
  const log: string[] = [];
  const emit = (round: number) => (text: string) => log.push(round === 0 ? text : `R${round}: ${text}`);
  const sides = [a, b] as const;

  const ia = a.rollInitiative(rng);
  const ib = b.rollInitiative(rng);
  const order: (0 | 1)[] = ia > ib || (ia === ib && rng.chance(0.5)) ? [0, 1] : [1, 0];
  emit(0)(`${a.name} (${a.system}) vs ${b.name} (${b.system}). Initiative ${ia} / ${ib}.`);

  let round = 0;
  while (round < MAX_ROUNDS && !a.down && !b.down) {
    round++;
    const ctx = { rng, round, log: emit(round) };
    for (const idx of order) {
      const self = sides[idx];
      const foe = sides[1 - idx];
      if (self.down || foe.down) break;
      self.takeTurn(foe, ctx);
    }
  }

  let winner: 0 | 1 | null;
  const timedOut = !a.down && !b.down;
  if (a.down && b.down) winner = null;
  else if (a.down) winner = 1;
  else if (b.down) winner = 0;
  else {
    const fa = a.hp / a.maxHp;
    const fb = b.hp / b.maxHp;
    winner = fa === fb ? null : fa > fb ? 0 : 1;
  }
  const hpLeft: [number, number] = [Math.max(0, a.hp), Math.max(0, b.hp)];
  const overkill: [number, number] = [Math.max(0, -a.hp), Math.max(0, -b.hp)];
  emit(0)(
    winner === null ? `Draw after ${round} rounds.` : `${sides[winner].name} wins in ${round} rounds${timedOut ? " on points" : ""}.`,
  );
  a.endFight();
  b.endFight();
  return { winner, rounds: round, timedOut, hpLeft, overkill, log };
}
