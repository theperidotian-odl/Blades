import { League } from "./core/league";
import { makeRng } from "./core/rng";
import { NAMES } from "./names";
import { SYSTEMS } from "./systems/registry";

const seed = Number(process.argv[2] ?? Date.now() % 100000);
const matches = Number(process.argv[3] ?? 300);
const perSystem = Number(process.argv[4] ?? 6);
const verbose = process.argv.includes("--log");

const league = new League(SYSTEMS, makeRng(seed));
league.addCharacters(perSystem, NAMES);
let played = 0;
for (let i = 0; i < matches; i++) {
  if (league.living().length < 2) break;
  const m = league.playRandomMatch(NAMES);
  played++;
  if (verbose) console.log(m.log.join("\n"), "\n" + m.notes.join("\n"), "\n");
  // Replace the dead so the league keeps its size.
  for (const r of league.roster.filter((x) => !x.alive && !(x as any)._replaced)) {
    (r as any)._replaced = true;
    league.roster.push(league.newCharacter(SYSTEMS[r.system], NAMES));
  }
}
console.log(`Seed ${seed}, ${played} matches played.\n`);
console.log("Standings (living fighters):");
for (const r of league.standings().filter((r) => r.alive).slice(0, 15)) {
  console.log(`${String(r.elo).padStart(5)}  ${r.name.padEnd(10)} ${r.system.padEnd(10)} ${r.role.padEnd(9)} L${r.level} ${r.wins}-${r.losses}-${r.draws}  XP ${r.xp}${r.injuries.length ? "  injured: " + r.injuries.map((i) => i.name).join(", ") : ""}`);
}
console.log(`\nFallen: ${league.roster.filter((r) => !r.alive).length}`);
// Per-system win rates for sanity checking balance.
const stats: Record<string, { w: number; l: number }> = {};
for (const r of league.roster) {
  stats[r.system] ??= { w: 0, l: 0 };
  stats[r.system].w += r.wins;
  stats[r.system].l += r.losses;
}
for (const [s, v] of Object.entries(stats)) console.log(`${s}: ${v.w}W-${v.l}L (${((100 * v.w) / Math.max(1, v.w + v.l)).toFixed(0)}%)`);
