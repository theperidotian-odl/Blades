import { runFight, type FightResult } from "./fight";
import { healInjuries, rollInjury } from "./injuries";
import { levelForXp, type FighterRecord, type SystemModule } from "./records";
import type { Rng } from "./rng";
import type { SystemId } from "./types";

export type Systems = Record<SystemId, SystemModule>;

export interface MatchSummary {
  seed?: number;
  a: string;
  b: string;
  winner: string | null;
  rounds: number;
  notes: string[];
  log: string[];
}

export class League {
  roster: FighterRecord[] = [];
  history: MatchSummary[] = [];
  private nextId = 1;
  constructor(readonly systems: Systems, readonly rng: Rng) {}

  addCharacters(perSystem: number, names: readonly string[]) {
    for (const mod of Object.values(this.systems)) {
      for (let i = 0; i < perSystem; i++) this.roster.push(this.newCharacter(mod, names));
    }
  }

  newCharacter(mod: SystemModule, names: readonly string[]): FighterRecord {
    const rec = mod.generateCharacter(this.rng, this.rng.pick(names));
    rec.id = `c${this.nextId++}`;
    return rec;
  }

  living(): FighterRecord[] {
    return this.roster.filter((r) => r.alive);
  }

  /** Play one match: a random character vs either another character (1/3) or a bestiary monster (2/3). */
  playRandomMatch(names: readonly string[]): MatchSummary {
    const pool = this.living();
    const a = this.rng.pick(pool);
    const vsCharacter = pool.length > 1 && this.rng.chance(1 / 3);
    let b: FighterRecord;
    if (vsCharacter) {
      // Power-aware matchmaking: prefer opponents with a similar rating, so cross-system
      // mismatches (e.g. a level 1 Pathfinder 2e fighter vs a level 1 Shadowdark wizard) are rare.
      const others = pool.filter((r) => r !== a);
      const weights = others.map((r) => Math.exp(-Math.abs(r.elo - a.elo) / 120));
      let t = this.rng.next() * weights.reduce((x, y) => x + y, 0);
      b = others[others.length - 1];
      for (let i = 0; i < others.length; i++) { t -= weights[i]; if (t <= 0) { b = others[i]; break; } }
    } else {
      const sys = this.systems[this.rng.pick(Object.keys(this.systems) as SystemId[])];
      b = this.pickMonsterFor(sys, a.level);
    }
    return this.play(a, b, names);
  }

  private pickMonsterFor(sys: SystemModule, level: number): FighterRecord {
    const fit = sys.bestiary().filter((e) => e.threat <= level + 1 && e.threat >= level / 4);
    const entry = this.rng.pick(fit.length ? fit : sys.bestiary());
    return sys.spawnMonster(this.rng, entry.id);
  }

  play(a: FighterRecord, b: FighterRecord, names: readonly string[]): MatchSummary {
    const ca = this.systems[a.system].toCombatant(a, this.rng);
    const cb = this.systems[b.system].toCombatant(b, this.rng);
    const res = runFight(ca, cb, this.rng);
    const notes: string[] = [];
    this.settle(a, b, res, notes, [ca.maxHp, cb.maxHp]);
    const summary: MatchSummary = {
      a: `${a.name} (${a.system} ${a.role} L${a.level})`,
      b: `${b.name} (${b.system} ${b.role} L${b.level})`,
      winner: res.winner === null ? null : res.winner === 0 ? a.name : b.name,
      rounds: res.rounds,
      notes,
      log: res.log,
    };
    this.history.push(summary);
    if (this.history.length > 200) this.history.shift();
    return summary;
  }

  private settle(a: FighterRecord, b: FighterRecord, res: FightResult, notes: string[], maxHp: [number, number]) {
    const recs = [a, b] as const;
    const score = res.winner === null ? [0.5, 0.5] : res.winner === 0 ? [1, 0] : [0, 1];
    const expectA = 1 / (1 + 10 ** ((this.eloOf(b) - this.eloOf(a)) / 400));
    const K = 24;
    for (let i = 0; i < 2; i++) {
      const rec = recs[i];
      const foe = recs[1 - i];
      if (rec.kind !== "character") continue;
      const expect = i === 0 ? expectA : 1 - expectA;
      rec.elo = Math.round(rec.elo + K * (score[i] - expect));
      if (res.winner === null) rec.draws++;
      else if (res.winner === i) rec.wins++;
      else rec.losses++;

      // XP: scaled by foe level vs own level; winners get full, losers a quarter.
      // Beating a higher-rated foe is worth more; the multiplier is the foe's expected score against us, clamped.
      const upset = Math.min(2, Math.max(0.5, 2 * (1 - (i === 0 ? expectA : 1 - expectA))));
      const base = Math.round((100 * Math.max(0.25, this.threatOf(foe)) * upset) / Math.max(1, rec.level));
      const gained = res.winner === i ? base : res.winner === null ? Math.round(base / 2) : Math.round(base / 4);
      rec.xp += gained;
      notes.push(`${rec.name} gains ${gained} XP.`);
      const mod = this.systems[rec.system];
      const newLevel = levelForXp(rec.xp, mod.maxLevel);
      while (rec.level < newLevel) {
        rec.level++;
        notes.push(...mod.levelUp(rec, this.rng));
      }

      rec.injuries = healInjuries(rec.injuries);
      if (res.winner !== null && res.winner !== i) {
        const out = rollInjury(this.rng, res.overkill[i], maxHp[i], rec.injuries.length);
        if ("dead" in out) {
          rec.alive = false;
          notes.push(`${rec.name} dies of ${out.reason}.`);
        } else if ("injury" in out) {
          rec.injuries.push(out.injury);
          notes.push(`${rec.name} suffers: ${out.injury.name} (${out.injury.fightsLeft} fights).`);
        }
      }
    }
  }

  private threatOf(r: FighterRecord): number {
    return r.level;
  }
  private eloOf(r: FighterRecord): number {
    return r.kind === "character" ? r.elo : 1000 + 150 * r.level;
  }

  standings(): FighterRecord[] {
    return [...this.roster].sort((x, y) => y.elo - x.elo);
  }
}
