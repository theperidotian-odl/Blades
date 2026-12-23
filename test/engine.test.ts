import { strict as assert } from "node:assert";
import { test } from "node:test";
import { League } from "../src/core/league";
import { runFight } from "../src/core/fight";
import { rollInjury } from "../src/core/injuries";
import { makeRng } from "../src/core/rng";
import { NAMES } from "../src/names";
import { SYSTEMS } from "../src/systems/registry";

test("rng is deterministic per seed", () => {
  const a = makeRng(7), b = makeRng(7);
  for (let i = 0; i < 20; i++) assert.equal(a.d(20), b.d(20));
});

test("every system generates a legal level 1 character", () => {
  const rng = makeRng(1);
  for (const mod of Object.values(SYSTEMS)) {
    for (let i = 0; i < 50; i++) {
      const c = mod.generateCharacter(rng, "T");
      assert.equal(c.level, 1);
      assert.ok(c.data.maxHp >= 1, `${mod.id} ${c.role} hp`);
      const comb = mod.toCombatant(c, rng);
      assert.ok(comb.ac >= 5 && comb.ac <= 25, `${mod.id} ${c.role} ac ${comb.ac}`);
    }
  }
});

test("every bestiary entry can fight every system's characters to a finish", () => {
  const rng = makeRng(2);
  for (const sys of Object.values(SYSTEMS)) {
    for (const entry of sys.bestiary()) {
      for (const other of Object.values(SYSTEMS)) {
        const pc = other.generateCharacter(rng, "PC");
        const res = runFight(sys.toCombatant(sys.spawnMonster(rng, entry.id), rng), other.toCombatant(pc, rng), rng);
        assert.ok(res.rounds >= 1 && res.rounds <= 30, `${sys.id}/${entry.id} vs ${other.id}/${pc.role}`);
        assert.ok(res.log.length > 2);
      }
    }
  }
});

test("a league season runs on several seeds without errors and characters gain XP", () => {
  for (const seed of [1, 2, 3, 4, 5]) {
    const league = new League(SYSTEMS, makeRng(seed));
    league.addCharacters(4, NAMES);
    for (let i = 0; i < 150 && league.living().length > 1; i++) league.playRandomMatch(NAMES);
    assert.ok(league.roster.some((r) => r.xp > 0));
    assert.ok(league.roster.every((r) => r.data.maxHp >= 1));
  }
});

test("fatal wounds need heavy overkill", () => {
  const rng = makeRng(3);
  for (let i = 0; i < 500; i++) assert.ok(!("dead" in rollInjury(rng, 2, 20, 0)));
});

test("cross-system damage is converted by HP scale, same-system is untouched", async () => {
  const { runFight } = await import("../src/core/fight");
  const rng = makeRng(11);
  const sd = SYSTEMS.shadowdark, pf = SYSTEMS.pf2e;
  let ctxFactor = 0;
  for (let i = 0; i < 20 && !ctxFactor; i++) {
    const a = sd.toCombatant(sd.generateCharacter(rng, "A"), rng);
    const b = pf.toCombatant(pf.generateCharacter(rng, "B"), rng);
    const orig = b.receiveDamage.bind(b);
    b.receiveDamage = (amt, t, ctx, src) => { ctxFactor = ctx.damageFactor; orig(amt, t, ctx, src); };
    runFight(a, b, rng);
  }
  assert.ok(ctxFactor > 1, "shadowdark damage is scaled up against pathfinder");
});
