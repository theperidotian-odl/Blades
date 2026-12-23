import { BaseCombatant } from "../../core/base";
import { d20, mod, roll, rollCrit, signed } from "../../core/dice";
import { sumInjuries, type BestiaryEntry, type FighterRecord, type SystemModule } from "../../core/records";
import type { Rng } from "../../core/rng";
import type { Combatant, DamageType, FightCtx, SaveKind } from "../../core/types";

type Ab = "str" | "dex" | "con" | "int" | "wis" | "cha";
type Role = "fighter" | "rogue" | "wizard" | "cleric";
type Ancestry = "human" | "dwarf" | "elf" | "halfling" | "goblin" | "half-orc";

interface Weapon { name: string; dice: number; die: number; type: DamageType; agile?: boolean; finesse?: boolean; ranged?: boolean }
const WEAPONS: Record<string, Weapon> = {
  longsword: { name: "longsword", dice: 1, die: 8, type: "slashing" },
  greatsword: { name: "greatsword", dice: 1, die: 12, type: "slashing" },
  rapier: { name: "rapier", dice: 1, die: 6, type: "piercing", finesse: true },
  shortsword: { name: "shortsword", dice: 1, die: 6, type: "slashing", agile: true, finesse: true },
  mace: { name: "mace", dice: 1, die: 6, type: "bludgeoning" },
  staff: { name: "staff", dice: 1, die: 4, type: "bludgeoning" },
};

const CLASS_HP: Record<Role, number> = { fighter: 10, rogue: 8, wizard: 6, cleric: 8 };
const ANCESTRY_HP: Record<Ancestry, number> = { human: 8, dwarf: 10, elf: 6, halfling: 6, goblin: 6, "half-orc": 8 };
// Proficiency ranks: 0 untrained, 1 trained, 2 expert, 3 master.
const RANKS: Record<Role, { weapon: number; armor: number; fort: number; ref: number; will: number; perception: number }> = {
  fighter: { weapon: 2, armor: 1, fort: 2, ref: 2, will: 1, perception: 2 },
  rogue: { weapon: 1, armor: 1, fort: 1, ref: 2, will: 2, perception: 2 },
  wizard: { weapon: 1, armor: 1, fort: 1, ref: 1, will: 2, perception: 1 },
  cleric: { weapon: 1, armor: 1, fort: 1, ref: 1, will: 2, perception: 1 },
};
const KEY: Record<Role, Ab> = { fighter: "str", rogue: "dex", wizard: "int", cleric: "wis" };

/** Proficiency bonus: 0 if untrained, else level + 2 per rank. */
const prof = (rank: number, level: number) => (rank === 0 ? 0 : level + rank * 2);

function generate(rng: Rng, name: string): FighterRecord {
  const role = rng.pick(["fighter", "rogue", "wizard", "cleric"] as Role[]);
  const ancestry = rng.pick(["human", "dwarf", "elf", "halfling", "goblin", "half-orc"] as Ancestry[]);
  // Standard level 1 boost spread: key +4, then +3 / +2 / +1 / +0 / -1 over the others.
  const order: Record<Role, Ab[]> = {
    fighter: ["str", "con", "dex", "wis", "cha", "int"],
    rogue: ["dex", "int", "con", "cha", "wis", "str"],
    wizard: ["int", "dex", "con", "wis", "cha", "str"],
    cleric: ["wis", "con", "str", "cha", "dex", "int"],
  };
  const spread = [4, 3, 2, 1, 0, -1];
  const mods = {} as Record<Ab, number>;
  order[role].forEach((a, i) => (mods[a] = spread[i]));
  const data: FighterRecord["data"] = { ancestry, mods, focusSlots: 0 };
  switch (role) {
    case "fighter": {
      const w = rng.pick(["longsword", "greatsword"]);
      Object.assign(data, { weapon: w, armorBonus: 4, dexCap: 1, shield: w === "longsword" });
      break;
    }
    case "rogue": Object.assign(data, { weapon: rng.pick(["rapier", "shortsword"]), armorBonus: 1, dexCap: 4, shield: false }); break;
    case "wizard": Object.assign(data, { weapon: "staff", armorBonus: 0, dexCap: 5, shield: false, slots: 2 }); break;
    case "cleric": Object.assign(data, { weapon: "mace", armorBonus: 2, dexCap: 3, shield: true, slots: 4 }); break;
  }
  data.maxHp = ANCESTRY_HP[ancestry] + CLASS_HP[role] + mods.con;
  return { id: "", name, system: "pf2e", kind: "character", role, level: 1, xp: 0, data, injuries: [], wins: 0, losses: 0, draws: 0, elo: 1150, alive: true };
}

function levelUp(rec: FighterRecord, _rng: Rng): string[] {
  const role = rec.role as Role;
  const gain = CLASS_HP[role] + rec.data.mods.con;
  rec.data.maxHp += gain;
  const notes = [`${rec.name} reaches level ${rec.level} (Pathfinder 2e ${role}): +${gain} HP.`];
  if (rec.level === 2) notes.push(`${rec.name} gains a +1 potency rune on their weapon (automatic bonus progression).`);
  if (rec.level === 4) notes.push(`${rec.name}'s weapon gains a striking rune (extra damage die).`);
  if (rec.level === 5) {
    rec.data.mods[KEY[role]] += 1;
    notes.push(`${rec.name} boosts ${KEY[role].toUpperCase()}; armor and (for fighters) weapon proficiency improve.`);
  }
  if (role === "wizard" || role === "cleric") rec.data.slots = (rec.data.slots ?? 0) + (rec.level % 2 === 0 ? 1 : 0);
  return notes;
}

/** Rough PF2e creature level to CR-equivalent threat on the shared scale. */
const threatOf = (lvl: number) => (lvl <= -1 ? 0.25 : lvl === 0 ? 0.5 : lvl);

/** Degree of success: 0 crit fail, 1 fail, 2 success, 3 crit success. */
function degree(total: number, dc: number, nat: number): number {
  let d = total >= dc + 10 ? 3 : total >= dc ? 2 : total <= dc - 10 ? 0 : 1;
  if (nat === 20) d = Math.min(3, d + 1);
  else if (nat === 1) d = Math.max(0, d - 1);
  return d;
}

class CombatantPF2e extends BaseCombatant {
  private mods: Record<Ab, number>;
  private role: Role;
  private injury: ReturnType<typeof sumInjuries>;
  private weapon: Weapon;
  private raised = false;
  private slots: number;

  constructor(private rec: FighterRecord, private rng: Rng) {
    const inj = sumInjuries(rec);
    super(rec.name, "pf2e", rec.level, Math.max(1, rec.data.maxHp + inj.hp));
    this.injury = inj;
    this.mods = rec.data.mods;
    this.role = rec.role as Role;
    this.weapon = WEAPONS[rec.data.weapon];
    this.slots = rec.data.slots ?? 0;
  }

  get inflation() { return Math.max(0, this.rec.level - 1); }
  private get lvl() { return this.rec.level; }
  private rank(k: "weapon" | "armor" | "fort" | "ref" | "will" | "perception") {
    let r = RANKS[this.role][k];
    if (this.role === "fighter" && this.lvl >= 5 && (k === "weapon" || k === "armor")) r += 1; // weapon mastery / armor expertise
    return r;
  }

  get ac() {
    const dex = Math.min(this.mods.dex, this.rec.data.dexCap);
    const armorPotency = this.lvl >= 5 ? 1 : 0;
    let ac = 10 + dex + prof(this.rank("armor"), this.lvl) + this.rec.data.armorBonus + armorPotency + this.injury.ac;
    if (this.raised) ac += 2;
    if (this.hasCondition("offGuard") || this.hasCondition("prone")) ac -= 2;
    return ac;
  }
  saveBonus(kind: SaveKind) {
    const k = kind === "fortitude" ? "fort" : kind === "reflex" ? "ref" : "will";
    const ab: Ab = kind === "fortitude" ? "con" : kind === "reflex" ? "dex" : "wis";
    return this.mods[ab] + prof(this.rank(k), this.lvl) + (this.lvl >= 8 ? 1 : 0);
  }
  perceptionDc() { return 10 + this.mods.wis + prof(this.rank("perception"), this.lvl); }
  rollInitiative(rng: Rng) { return d20(rng).value + this.mods.wis + prof(this.rank("perception"), this.lvl) + this.injury.initiative; }

  private attackBonus(map: number): number {
    const w = this.weapon;
    const ab: Ab = w.finesse && this.mods.dex > this.mods.str ? "dex" : "str";
    const potency = this.lvl >= 2 ? 1 : 0;
    const sick = this.hasCondition("poisoned") ? -1 : 0;
    return this.mods[ab] + prof(this.rank("weapon"), this.lvl) + potency + sick + this.injury.attack - map;
  }

  /** Strike; `n` is how many attacks have been made this turn (0-based) for multiple attack penalty. */
  private strike(foe: Combatant, ctx: FightCtx, n: number): boolean {
    const w = this.weapon;
    const map = n === 0 ? 0 : (w.agile ? 4 : 5) * Math.min(2, n);
    const bonus = this.attackBonus(map);
    const r = d20(this.rng).value;
    const deg = degree(r + bonus, ctx.ac(foe), r);
    ctx.log(`${this.name} Strikes with ${w.name} (${signed(bonus)}${map ? `, MAP -${map}` : ""}): d20=${r} = ${r + bonus} vs AC ${ctx.ac(foe)} - ${["critical miss", "miss", "hit", "CRIT"][deg]}.`);
    if (deg < 2) return false;
    const dice = w.dice + (this.lvl >= 4 ? 1 : 0);
    const ab = w.ranged ? 0 : this.mods.str;
    let dmg = roll(this.rng, `${dice}d${w.die}`) + ab;
    if (this.role === "rogue" && foe.hasCondition("offGuard")) {
      const sneak = roll(this.rng, `${this.lvl >= 5 ? 2 : 1}d6`);
      dmg += sneak;
      ctx.log(`${this.name} deals Sneak Attack precision damage (+${sneak}).`);
    }
    if (deg === 3) dmg *= 2;
    foe.receiveDamage(Math.max(1, dmg), w.type, ctx, `${this.name}'s ${w.name}`);
    return true;
  }

  private spellDc() { return 10 + this.lvl + prof(1, this.lvl) + this.mods[KEY[this.role]]; }

  private cantripDice() { return Math.ceil(this.lvl / 2); } // heightened cantrips

  takeTurn(foe: Combatant, ctx: FightCtx) {
    this.raised = false;
    let actions = 3;
    const hurt = this.hp < this.maxHp * 0.5;
    let n = 0;
    const strikeAll = () => {
      while (actions > 0 && !foe.down) { this.strike(foe, ctx, n++); actions--; }
    };
    switch (this.role) {
      case "fighter":
        if (this.rec.data.shield) {
          // Strike, Strike, Raise a Shield.
          for (let i = 0; i < 2 && !foe.down; i++) { this.strike(foe, ctx, n++); actions--; }
          if (!foe.down) { this.raised = true; ctx.log(`${this.name} raises a shield (+2 AC).`); }
        } else strikeAll();
        break;
      case "rogue": {
        // Feint (Deception vs Perception DC): off-guard foes take sneak attack damage.
        const r = d20(this.rng).value;
        const bonus = this.mods.cha + prof(1, this.lvl) + (this.lvl >= 1 ? 2 : 0); // Deception, trained + skill increase
        const deg = degree(r + bonus, ctx.perception(foe), r);
        ctx.log(`${this.name} Feints: ${r + bonus} vs DC ${ctx.perception(foe)} - ${deg >= 2 ? "foe is off-guard" : "fails"}.`);
        if (deg >= 2) foe.addCondition("offGuard", 1);
        actions--;
        strikeAll();
        break;
      }
      case "wizard": {
        if (this.slots > 0 && ctx.ac(foe) >= 15) {
          this.slots--;
          const darts = 3;
          let total = 0;
          for (let i = 0; i < darts; i++) total += roll(this.rng, "1d4+1");
          ctx.log(`${this.name} casts Force Barrage (${darts} missiles).`);
          foe.receiveDamage(total, "force", ctx, "Force Barrage");
        } else {
          const dc = this.spellDc();
          const r = d20(this.rng).value;
          const save = r + ctx.save(foe, "reflex");
          const deg = degree(save, dc, r);
          ctx.log(`${this.name} casts Electric Arc (DC ${dc}): foe rolls ${save} - ${["critical failure", "failure", "success", "critical success"][deg]}.`);
          const dice = 1 + this.cantripDice();
          const base = roll(this.rng, `${dice}d4`) + this.mods.int;
          const dmg = deg === 0 ? base * 2 : deg === 1 ? base : deg === 2 ? Math.floor(base / 2) : 0;
          if (dmg > 0) foe.receiveDamage(dmg, "lightning", ctx, "Electric Arc");
        }
        break;
      }
      case "cleric": {
        if (hurt && this.slots > 0) {
          this.slots--;
          ctx.log(`${this.name} casts Heal (2 actions).`);
          this.heal(roll(this.rng, "1d8") + 8, ctx);
          actions -= 2;
          this.raised = !!this.rec.data.shield;
        } else {
          for (let i = 0; i < 2 && !foe.down; i++) { this.strike(foe, ctx, n++); actions--; }
          if (this.rec.data.shield && !foe.down) { this.raised = true; ctx.log(`${this.name} raises a shield (+2 AC).`); }
        }
        break;
      }
    }
    this.tickConditions();
  }
}

interface MonsterPF2e {
  id: string; name: string; level: number; ac: number; hp: number; init: number; perceptionDc: number;
  saves: { fortitude: number; reflex: number; will: number };
  strike: { name: string; bonus: number; dmg: string; type: DamageType; agile?: boolean; knockdown?: boolean };
  immune?: DamageType[]; vulnerable?: DamageType[];
}
/** Approximations in the style of the Pathfinder 2e bestiaries. See docs/DATA_VERIFICATION.md; replace with sourced values. */
const MONSTERS_PF2E: MonsterPF2e[] = [
  { id: "giant-rat", name: "Giant Rat", level: -1, ac: 14, hp: 8, init: 4, perceptionDc: 15, saves: { fortitude: 5, reflex: 7, will: 3 }, strike: { name: "Jaws", bonus: 7, dmg: "1d6", type: "piercing", agile: true } },
  { id: "goblin-warrior", name: "Goblin Warrior", level: -1, ac: 16, hp: 6, init: 2, perceptionDc: 12, saves: { fortitude: 5, reflex: 7, will: 3 }, strike: { name: "Dogslicer", bonus: 7, dmg: "1d6+2", type: "slashing", agile: true } },
  { id: "skeleton-guard", name: "Skeleton Guard", level: 0, ac: 16, hp: 4, init: 2, perceptionDc: 12, saves: { fortitude: 6, reflex: 6, will: 2 }, strike: { name: "Scimitar", bonus: 7, dmg: "1d6+2", type: "slashing" }, immune: ["poison", "mental"] },
  { id: "zombie-shambler", name: "Zombie Shambler", level: 1, ac: 12, hp: 20, init: -2, perceptionDc: 12, saves: { fortitude: 9, reflex: 3, will: 3 }, strike: { name: "Fist", bonus: 7, dmg: "1d6+4", type: "bludgeoning" }, immune: ["poison", "mental"] },
  { id: "wolf", name: "Wolf", level: 1, ac: 15, hp: 24, init: 7, perceptionDc: 19, saves: { fortitude: 8, reflex: 7, will: 4 }, strike: { name: "Jaws", bonus: 8, dmg: "1d6+2", type: "piercing", knockdown: true } },
  { id: "hobgoblin-soldier", name: "Hobgoblin Soldier", level: 1, ac: 18, hp: 20, init: 5, perceptionDc: 17, saves: { fortitude: 7, reflex: 6, will: 4 }, strike: { name: "Longsword", bonus: 8, dmg: "1d8+3", type: "slashing" } },
  { id: "brown-bear", name: "Brown Bear", level: 1, ac: 15, hp: 28, init: 5, perceptionDc: 19, saves: { fortitude: 9, reflex: 6, will: 4 }, strike: { name: "Claw", bonus: 9, dmg: "1d8+4", type: "slashing", agile: true } },
];

class MonsterCombatantPF2e extends BaseCombatant {
  constructor(private m: MonsterPF2e, private rng: Rng) {
    super(m.name, "pf2e", threatOf(m.level), m.hp);
    for (const t of m.immune ?? []) this.damageMods[t] = "immune";
    for (const t of m.vulnerable ?? []) this.damageMods[t] = "vulnerable";
  }
  get ac() { return this.m.ac - (this.hasCondition("offGuard") || this.hasCondition("prone") ? 2 : 0); }
  saveBonus(k: SaveKind) { return this.m.saves[k]; }
  perceptionDc() { return this.m.perceptionDc; }
  rollInitiative(rng: Rng) { return d20(rng).value + this.m.init; }
  takeTurn(foe: Combatant, ctx: FightCtx) {
    const s = this.m.strike;
    for (let n = 0; n < 3 && !foe.down; n++) {
      const map = n === 0 ? 0 : (s.agile ? 4 : 5) * n;
      const bonus = s.bonus - map;
      const r = d20(this.rng).value;
      const deg = degree(r + bonus, ctx.ac(foe), r);
      ctx.log(`${this.name} Strikes with ${s.name} (${signed(bonus)}): d20=${r} = ${r + bonus} vs AC ${ctx.ac(foe)} - ${["critical miss", "miss", "hit", "CRIT"][deg]}.`);
      if (deg < 2) continue;
      const dmg = roll(this.rng, s.dmg) * (deg === 3 ? 2 : 1);
      foe.receiveDamage(dmg, s.type, ctx, `${this.name}'s ${s.name}`);
      if (s.knockdown && !foe.down) {
        const check = d20(this.rng).value + 8;
        const dc = 10 + ctx.save(foe, "reflex");
        if (check >= dc) { foe.addCondition("prone", 1); ctx.log(`${foe.name} is knocked prone (${check} vs DC ${dc}).`); }
      }
    }
    this.tickConditions();
  }
}

export const pf2e: SystemModule = {
  id: "pf2e",
  name: "Pathfinder Second Edition",
  attribution: "Pathfinder is a trademark of Paizo Inc. This project uses material under the ORC License and Paizo's Community Use Policy; it is not published, endorsed, or specifically approved by Paizo.",
  maxLevel: 5,
  generateCharacter: generate,
  bestiary: (): BestiaryEntry[] => MONSTERS_PF2E.map((m) => ({ id: m.id, name: m.name, threat: threatOf(m.level) })),
  spawnMonster(rng, id) {
    const m = id ? MONSTERS_PF2E.find((x) => x.id === id)! : rng.pick(MONSTERS_PF2E);
    return { id: `mpf2e-${m.id}`, name: m.name, system: "pf2e", kind: "monster", role: m.id, level: threatOf(m.level), xp: 0, data: { maxHp: m.hp }, injuries: [], wins: 0, losses: 0, draws: 0, elo: 1000, alive: true };
  },
  toCombatant(rec, rng) {
    if (rec.kind === "monster") return new MonsterCombatantPF2e(MONSTERS_PF2E.find((x) => x.id === rec.role)!, rng);
    return new CombatantPF2e(rec, rng);
  },
  levelUp,
};
