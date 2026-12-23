import { runFight } from "../src/core/fight";
import { makeRng } from "../src/core/rng";
import { SYSTEMS } from "../src/systems/registry";

// Level-1 round robin: characters vs characters of other systems, and characters vs each system's monsters.
const N = Number(process.argv[2] ?? 3000);
const level = Number(process.argv[3] ?? 1);
const rng = makeRng(99);
const mods = Object.values(SYSTEMS);
const make = (m: (typeof mods)[number]) => {
  const c = m.generateCharacter(rng, "x");
  while (c.level < level) { c.level++; m.levelUp(c, rng); }
  return c;
};
const bySys: Record<string, [number, number]> = {};
const byClass: Record<string, [number, number]> = {};
const add = (t: Record<string, [number, number]>, k: string, w: number) => { (t[k] ??= [0, 0])[w ? 0 : 1]++; };
for (let i = 0; i < N; i++) {
  const a = rng.pick(mods), b = rng.pick(mods.filter((m) => m !== a));
  const ca = make(a), cb = make(b);
  const r = runFight(a.toCombatant(ca, rng), b.toCombatant(cb, rng), rng);
  if (r.winner === null) continue;
  add(bySys, a.id, r.winner === 0 ? 1 : 0); add(bySys, b.id, r.winner === 1 ? 1 : 0);
  add(byClass, `${a.id}:${ca.role}`, r.winner === 0 ? 1 : 0); add(byClass, `${b.id}:${cb.role}`, r.winner === 1 ? 1 : 0);
}
const fmt = (t: Record<string, [number, number]>) => Object.entries(t).sort().map(([k, [w, l]]) => `${k.padEnd(22)} ${(100 * w / (w + l)).toFixed(0).padStart(3)}%  (${w + l})`).join("\n");
console.log(`PC vs PC (cross-system), level ${level}\n${fmt(bySys)}\n\n${fmt(byClass)}`);

// PCs vs own-system monsters at fitting threat
const mon: Record<string, [number, number]> = {};
for (let i = 0; i < N; i++) {
  const m = rng.pick(mods);
  const pc = make(m);
  const fit = m.bestiary().filter((e) => e.threat <= level + 1 && e.threat >= level / 4);
  const e = rng.pick(fit.length ? fit : m.bestiary());
  const r = runFight(m.toCombatant(pc, rng), m.toCombatant(m.spawnMonster(rng, e.id), rng), rng);
  if (r.winner === null) continue;
  add(mon, `${m.id}:${pc.role}`, r.winner === 0 ? 1 : 0);
}
console.log(`\nPC win rate vs own bestiary\n${fmt(mon)}`);
