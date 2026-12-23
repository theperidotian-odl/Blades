import { BaseCombatant } from "../../core/base";
import { combineModes, d20, mod, roll, rollCrit, signed, type RollMode } from "../../core/dice";
import { sumInjuries, type BestiaryEntry, type FighterRecord, type SystemModule } from "../../core/records";
import type { Rng } from "../../core/rng";
import type { Combatant, DamageType, FightCtx, SaveKind } from "../../core/types";
import { MONSTERS_5E, type Monster5e } from "./monsters";

type Ab = "str" | "dex" | "con" | "int" | "wis" | "cha";
type Role = "fighter" | "barbarian" | "rogue" | "wizard" | "cleric";
type Race = "human" | "dwarf" | "elf" | "halfling" | "half-orc";

interface Weapon { name: string; dmg: string; type: DamageType; finesse?: boolean; ranged?: boolean; twoHanded?: boolean; spellLike?: boolean }

const WEAPONS: Record<string, Weapon> = {
  longsword: { name: "longsword", dmg: "1d8", type: "slashing" },
  greatsword: { name: "greatsword", dmg: "2d6", type: "slashing", twoHanded: true },
  greataxe: { name: "greataxe", dmg: "1d12", type: "slashing", twoHanded: true },
  rapier: { name: "rapier", dmg: "1d8", type: "piercing", finesse: true },
  shortsword: { name: "shortsword", dmg: "1d6", type: "piercing", finesse: true },
  longbow: { name: "longbow", dmg: "1d8", type: "piercing", ranged: true, twoHanded: true },
  mace: { name: "mace", dmg: "1d6", type: "bludgeoning" },
  quarterstaff: { name: "quarterstaff", dmg: "1d6", type: "bludgeoning" },
};

const HIT_DIE: Record<Role, number> = { fighter: 10, barbarian: 12, rogue: 8, wizard: 6, cleric: 8 };
const PRIORITY: Record<Role, Ab[]> = {
  fighter: ["str", "con", "dex", "wis", "cha", "int"],
  barbarian: ["str", "con", "dex", "wis", "cha", "int"],
  rogue: ["dex", "con", "int", "wis", "cha", "str"],
  wizard: ["int", "con", "dex", "wis", "cha", "str"],
  cleric: ["wis", "con", "str", "dex", "cha", "int"],
};
const SAVE_PROF: Record<Role, Ab[]> = {
  fighter: ["str", "con"], barbarian: ["str", "con"], rogue: ["dex", "int"], wizard: ["int", "wis"], cleric: ["wis", "cha"],
};
const RACE_BONUS: Record<Race, Partial<Record<Ab, number>>> = {
  human: { str: 1, dex: 1, con: 1, int: 1, wis: 1, cha: 1 },
  dwarf: { con: 2, wis: 1 }, // hill dwarf
  elf: { dex: 2, int: 1 }, // high elf
  halfling: { dex: 2, cha: 1 }, // lightfoot
  "half-orc": { str: 2, con: 1 },
};

const profBonus = (level: number) => 2 + Math.floor((level - 1) / 4);
const SLOTS: Record<number, [number, number]> = { 1: [2, 0], 2: [3, 0], 3: [4, 2], 4: [4, 3], 5: [4, 3] };

function roll4d6dl(rng: Rng): number {
  const d = [rng.d(6), rng.d(6), rng.d(6), rng.d(6)].sort((a, b) => a - b);
  return d[1] + d[2] + d[3];
}

function dwarfHp(rec: FighterRecord) {
  return rec.data.race === "dwarf" ? 1 : 0;
}

function generate(rng: Rng, name: string): FighterRecord {
  const role = rng.pick(["fighter", "barbarian", "rogue", "wizard", "cleric"] as Role[]);
  const race = rng.pick(["human", "dwarf", "elf", "halfling", "half-orc"] as Race[]);
  const scores = [0, 0, 0, 0, 0, 0].map(() => roll4d6dl(rng)).sort((a, b) => b - a);
  const prio = PRIORITY[role];
  const style = role === "fighter" ? rng.pick(["shield", "greatsword", "archer"]) : role === "rogue" ? rng.pick(["rapier", "shortsword"]) : role;
  if (style === "archer") { prio[0] = "dex"; prio[2] = "str"; }
  const abilities = {} as Record<Ab, number>;
  prio.forEach((a, i) => (abilities[a] = scores[i] + (RACE_BONUS[race][a] ?? 0)));

  const data: FighterRecord["data"] = { race, abilities, style, spellSlots: SLOTS[1] };
  switch (role) {
    case "fighter":
      if (style === "shield") Object.assign(data, { weapon: "longsword", armor: "chain", shield: true });
      else if (style === "greatsword") Object.assign(data, { weapon: "greatsword", armor: "chain", shield: false });
      else Object.assign(data, { weapon: "longbow", armor: "leather", shield: false });
      break;
    case "barbarian": Object.assign(data, { weapon: "greataxe", armor: "none", shield: false }); break;
    case "rogue": Object.assign(data, { weapon: style, armor: "leather", shield: false }); break;
    case "wizard": Object.assign(data, { weapon: "quarterstaff", armor: "mage", shield: false }); break;
    case "cleric": Object.assign(data, { weapon: "mace", armor: "chain", shield: true }); break;
  }
  const conMod = mod(abilities.con);
  const hp = Math.max(1, HIT_DIE[role] + conMod + (race === "dwarf" ? 1 : 0));
  data.maxHp = hp;
  return { id: "", name, system: "dnd5e", kind: "character", role, level: 1, xp: 0, data, injuries: [], wins: 0, losses: 0, draws: 0, elo: 1000, alive: true };
}

function levelUp(rec: FighterRecord, rng: Rng): string[] {
  const role = rec.role as Role;
  const con = mod(rec.data.abilities.con);
  const gain = Math.max(1, Math.floor(HIT_DIE[role] / 2) + 1 + con + dwarfHp(rec));
  rec.data.maxHp += gain;
  rec.data.spellSlots = SLOTS[Math.min(5, rec.level)];
  const notes = [`${rec.name} reaches level ${rec.level} (5e ${role}): +${gain} HP.`];
  if (rec.level === 5 && ["fighter", "barbarian"].includes(role)) notes.push(`${rec.name} gains Extra Attack.`);
  if (role === "rogue") notes.push(`${rec.name}'s Sneak Attack is now ${Math.ceil(rec.level / 2)}d6.`);
  // ASI at level 4: +2 to primary ability.
  if (rec.level === 4) {
    const prim = PRIORITY[role][0];
    rec.data.abilities[prim] = Math.min(20, rec.data.abilities[prim] + 2);
    notes.push(`${rec.name} improves ${prim.toUpperCase()} by 2.`);
  }
  void rng;
  return notes;
}

class Combatant5e extends BaseCombatant {
  private abil: Record<Ab, number>;
  private role: Role;
  private prof: number;
  private injury: ReturnType<typeof sumInjuries>;
  private secondWind = true;
  private raging = false;
  private hidden = false;
  private relentless = true;
  private slots: [number, number];
  private mageArmor = false;
  private guidedBy = false; // Guiding Bolt advantage on next attack against us
  private weapon: Weapon;
  private armorAc: number;
  private shield: boolean;
  private race: Race;

  constructor(private rec: FighterRecord, private rng: Rng) {
    const inj = sumInjuries(rec);
    super(rec.name, "dnd5e", rec.level, Math.max(1, rec.data.maxHp + inj.hp));
    this.injury = inj;
    this.abil = rec.data.abilities;
    this.role = rec.role as Role;
    this.prof = profBonus(rec.level);
    this.slots = [...(rec.data.spellSlots as [number, number])] as [number, number];
    this.weapon = WEAPONS[rec.data.weapon];
    this.shield = rec.data.shield;
    this.race = rec.data.race;
    const dex = mod(this.abil.dex), con = mod(this.abil.con);
    switch (rec.data.armor) {
      case "chain": this.armorAc = 16; break;
      case "leather": this.armorAc = 11 + dex; break;
      case "none": this.armorAc = 10 + dex + con; break; // unarmored defense (barbarian)
      case "mage": this.armorAc = 10 + dex; break; // upgraded to 13 + dex when mage armor is cast
      default: this.armorAc = 10 + dex;
    }
    if (this.role === "wizard" && this.slots[0] > 0) { this.slots[0]--; this.mageArmor = true; this.armorAc = 13 + dex; }
    if (this.role === "fighter" && rec.data.style === "archer") { /* archery style: +2 to ranged attack rolls, applied in attackBonus */ }
  }

  get ac() {
    return this.armorAc + (this.shield ? 2 : 0) + this.injury.ac - (this.hasCondition("offGuard") ? 2 : 0);
  }

  private saveProf(a: Ab) {
    return SAVE_PROF[this.role].includes(a) ? this.prof : 0;
  }
  saveBonus(kind: SaveKind) {
    if (kind === "fortitude") return mod(this.abil.con) + this.saveProf("con");
    if (kind === "reflex") return mod(this.abil.dex) + this.saveProf("dex");
    return mod(this.abil.wis) + this.saveProf("wis");
  }
  perceptionDc() {
    return 10 + mod(this.abil.wis) + (this.role === "cleric" ? this.prof : 0);
  }
  rollInitiative(rng: Rng) {
    return d20(rng).value + mod(this.abil.dex) + this.injury.initiative;
  }

  protected adjustDamage(amount: number, type: DamageType) {
    if (this.raging && ["slashing", "piercing", "bludgeoning"].includes(type)) return Math.floor(amount / 2);
    if (this.race === "dwarf" && type === "poison") return Math.floor(amount / 2);
    return super.adjustDamage(amount, type);
  }

  protected afterDamage(_d: number, _t: DamageType, ctx: FightCtx) {
    if (this.hp <= 0 && this.race === "half-orc" && this.relentless) {
      this.relentless = false;
      this.hp = 1;
      ctx.log(`${this.name} refuses to fall (Relentless Endurance) and stays at 1 HP.`);
    }
  }

  private strOrDex(w: Weapon): Ab {
    if (w.ranged) return "dex";
    if (w.finesse) return mod(this.abil.dex) >= mod(this.abil.str) ? "dex" : "str";
    return "str";
  }

  private attackMode(foe: Combatant, ranged: boolean): RollMode {
    let adv = this.hidden || (foe.hasCondition("prone") && !ranged) || this.guidedBy;
    let dis = this.hasCondition("poisoned") || (foe.hasCondition("prone") && ranged);
    return combineModes(adv, dis);
  }

  /** One weapon attack. Returns true if it hit. */
  private weaponAttack(foe: Combatant, ctx: FightCtx, opts: { sneak?: boolean } = {}): boolean {
    const w = this.weapon;
    const ab = this.strOrDex(w);
    const abMod = mod(this.abil[ab]);
    let bonus = abMod + this.prof + this.injury.attack;
    if (this.role === "fighter" && this.rec.data.style === "archer") bonus += 2;
    const mode = this.attackMode(foe, !!w.ranged);
    let r = d20(this.rng, mode);
    if (this.race === "halfling" && r.value === 1) r = { value: this.rng.d(20), dice: r.dice }; // Lucky
    const crit = r.value === 20;
    const hit = r.value !== 1 && (crit || r.value + bonus >= ctx.ac(foe));
    const wasHidden = this.hidden;
    this.hidden = false;
    this.guidedBy = false;
    ctx.log(`${this.name} attacks with ${w.name}: d20=${r.dice.join("/")} ${signed(bonus)} vs AC ${ctx.ac(foe)}${mode !== "normal" ? ` (${mode})` : ""} - ${crit ? "CRIT" : hit ? "hit" : "miss"}.`);
    if (!hit) return false;
    let dmgExpr = w.dmg;
    let dmg = crit ? rollCrit(this.rng, dmgExpr) : roll(this.rng, dmgExpr);
    if (crit && this.race === "half-orc") dmg += roll(this.rng, dmgExpr.replace(/^\d*d/, "1d")); // Savage Attacks
    dmg += abMod;
    if (this.role === "fighter") {
      if (this.rec.data.style === "shield") dmg += 2; // Dueling
      if (this.rec.data.style === "greatsword") dmg += 1; // approximates Great Weapon Fighting rerolls
    }
    if (this.raging && !w.ranged) dmg += this.rec.level >= 9 ? 3 : 2;
    if (this.role === "rogue" && (wasHidden || foe.hasCondition("prone") || mode === "advantage") && (w.finesse || w.ranged)) {
      const dice = Math.ceil(this.rec.level / 2);
      const sneak = crit ? rollCrit(this.rng, `${dice}d6`) : roll(this.rng, `${dice}d6`);
      dmg += sneak;
      ctx.log(`${this.name} lands a Sneak Attack (+${sneak}).`);
    }
    foe.receiveDamage(Math.max(1, dmg), w.type, ctx, `${this.name}'s ${w.name}`);
    return true;
  }

  private spellDc() {
    const ab = this.role === "wizard" ? "int" : "wis";
    return 8 + this.prof + mod(this.abil[ab]);
  }
  private spellAttackBonus() {
    const ab = this.role === "wizard" ? "int" : "wis";
    return this.prof + mod(this.abil[ab]) + this.injury.attack;
  }

  private spellAttack(foe: Combatant, ctx: FightCtx, label: string, dice: string, type: DamageType): boolean {
    const mode = this.attackMode(foe, true);
    const r = d20(this.rng, mode);
    const bonus = this.spellAttackBonus();
    const crit = r.value === 20;
    const hit = r.value !== 1 && (crit || r.value + bonus >= ctx.ac(foe));
    this.guidedBy = false;
    this.hidden = false;
    ctx.log(`${this.name} casts ${label}: d20=${r.dice.join("/")} ${signed(bonus)} vs AC ${ctx.ac(foe)} - ${crit ? "CRIT" : hit ? "hit" : "miss"}.`);
    if (hit) foe.receiveDamage(crit ? rollCrit(this.rng, dice) : roll(this.rng, dice), type, ctx, label);
    return hit;
  }

  takeTurn(foe: Combatant, ctx: FightCtx) {
    const lowHp = this.hp <= this.maxHp / 2;
    const attacks = (this.role === "fighter" || this.role === "barbarian") && this.rec.level >= 5 ? 2 : 1;

    switch (this.role) {
      case "barbarian":
        if (!this.raging) { this.raging = true; ctx.log(`${this.name} flies into a Rage.`); }
        for (let i = 0; i < attacks && !foe.down; i++) this.weaponAttack(foe, ctx);
        break;
      case "fighter":
        if (this.secondWind && this.hp <= this.maxHp / 2) {
          this.secondWind = false;
          this.heal(roll(this.rng, "1d10") + this.rec.level, ctx);
        }
        for (let i = 0; i < attacks && !foe.down; i++) this.weaponAttack(foe, ctx);
        break;
      case "rogue": {
        // Cunning Action (level 2+) hides as a bonus action; at level 1 a rogue spends the whole first round hiding.
        const canHide = !this.hidden && (this.rec.level >= 2 || ctx.round === 1);
        if (canHide) {
          const check = d20(this.rng).value + mod(this.abil.dex) + this.prof * 2; // expertise in Stealth
          this.hidden = check >= ctx.perception(foe);
          ctx.log(`${this.name} tries to hide: ${check} vs ${ctx.perception(foe)} - ${this.hidden ? "hidden" : "seen"}.`);
          if (this.rec.level < 2) break;
        }
        this.weaponAttack(foe, ctx);
        break;
      }
      case "wizard": {
        const dice = this.rec.level >= 5 ? "2d10" : "1d10";
        if (this.slots[1] > 0 && this.rec.level >= 3 && ctx.ac(foe) > 12) {
          this.slots[1]--;
          for (let i = 0; i < 3 && !foe.down; i++) this.spellAttack(foe, ctx, "Scorching Ray", "2d6", "fire");
        } else if (this.slots[0] > 0 && ctx.ac(foe) >= 15) {
          this.slots[0]--;
          const darts = 3;
          let total = 0;
          for (let i = 0; i < darts; i++) total += roll(this.rng, "1d4+1");
          ctx.log(`${this.name} casts Magic Missile (${darts} darts).`);
          foe.receiveDamage(total, "force", ctx, "Magic Missile");
        } else if (this.slots[0] > 0) {
          this.slots[0]--;
          this.spellAttack(foe, ctx, "Chromatic Orb", "3d8", "fire");
        } else {
          this.spellAttack(foe, ctx, "Fire Bolt", dice, "fire");
        }
        break;
      }
      case "cleric": {
        const cantrip = this.rec.level >= 5 ? "2d8" : "1d8";
        if (lowHp && this.slots[0] > 0 && this.hp < this.maxHp * 0.4) {
          this.slots[0]--;
          ctx.log(`${this.name} casts Cure Wounds.`);
          this.heal(roll(this.rng, "1d8") + mod(this.abil.wis), ctx);
        } else if (this.slots[0] > 0 && ctx.round === 1) {
          this.slots[0]--;
          this.spellAttack(foe, ctx, "Guiding Bolt", "4d6", "radiant");
        } else if (this.slots[0] > 0) {
          this.slots[0]--;
          this.spellAttack(foe, ctx, "Inflict Wounds", "3d10", "necrotic");
        } else if (ctx.ac(foe) >= 17) {
          const dc = this.spellDc();
          const save = d20(this.rng).value + ctx.save(foe, "reflex");
          ctx.log(`${this.name} casts Sacred Flame (DC ${dc}): foe rolls ${save}.`);
          if (save < dc) foe.receiveDamage(roll(this.rng, cantrip), "radiant", ctx, "Sacred Flame");
        } else {
          this.weaponAttack(foe, ctx);
        }
        break;
      }
    }
    this.tickConditions();
  }
}

class Monster5eCombatant extends BaseCombatant {
  private fortitudeUsed = false;
  constructor(private m: Monster5e, rec: FighterRecord, private rng: Rng) {
    super(m.name, "dnd5e", m.cr, rec.data.maxHp);
    for (const t of m.vulnerable ?? []) this.damageMods[t] = "vulnerable";
    for (const t of m.immune ?? []) this.damageMods[t] = "immune";
  }
  get ac() { return this.m.ac - (this.hasCondition("offGuard") ? 2 : 0); }
  saveBonus(kind: SaveKind) { return this.m.saves[kind]; }
  perceptionDc() { return this.m.passivePerception; }
  rollInitiative(rng: Rng) { return d20(rng).value + this.m.dexMod; }

  protected afterDamage(dealt: number, type: DamageType, ctx: FightCtx) {
    if (this.hp <= 0 && this.m.undeadFortitude && !this.fortitudeUsed && type !== "radiant") {
      this.fortitudeUsed = true;
      const dc = 5 + dealt;
      const save = d20(this.rng).value + this.m.saves.fortitude;
      if (save >= dc) { this.hp = 1; ctx.log(`${this.name} drops, but Undead Fortitude (${save} vs DC ${dc}) keeps it standing at 1 HP.`); }
    }
  }

  takeTurn(foe: Combatant, ctx: FightCtx) {
    for (const name of this.m.turn) {
      if (foe.down) break;
      const atk = this.m.attacks.find((a) => a.name === name)!;
      const mode = combineModes(foe.hasCondition("prone") || false, this.hasCondition("poisoned"));
      const r = d20(this.rng, mode);
      const crit = r.value === 20;
      const hit = r.value !== 1 && (crit || r.value + atk.bonus >= ctx.ac(foe));
      ctx.log(`${this.name} uses ${atk.name}: d20=${r.dice.join("/")} ${signed(atk.bonus)} vs AC ${ctx.ac(foe)} - ${crit ? "CRIT" : hit ? "hit" : "miss"}.`);
      if (!hit) continue;
      const dmg = crit ? rollCrit(this.rng, atk.dmg) : roll(this.rng, atk.dmg);
      foe.receiveDamage(dmg, atk.type, ctx, `${this.name}'s ${atk.name}`);
      if (atk.prone && !foe.down) {
        const s = d20(this.rng).value + ctx.save(foe, "fortitude");
        if (s < atk.prone.dc) { foe.addCondition("prone", 1); ctx.log(`${foe.name} is knocked prone (${s} vs DC ${atk.prone.dc}).`); }
      }
      if (atk.poison && !foe.down) {
        const s = d20(this.rng).value + ctx.save(foe, "fortitude");
        const p = roll(this.rng, atk.poison.dmg);
        foe.receiveDamage(s >= atk.poison.dc ? Math.floor(p / 2) : p, "poison", ctx, `${this.name}'s poison`);
        if (s < atk.poison.dc && foe.hp <= 0) break;
      }
    }
    this.tickConditions();
  }
}

function spawn(rng: Rng, id?: string): FighterRecord {
  const m = id ? MONSTERS_5E.find((x) => x.id === id)! : rng.pick(MONSTERS_5E);
  const maxHp = Math.max(1, roll(rng, m.hitDice));
  return { id: `m5e-${m.id}`, name: m.name, system: "dnd5e", kind: "monster", role: m.id, level: m.cr, xp: 0, data: { maxHp }, injuries: [], wins: 0, losses: 0, draws: 0, elo: 1000, alive: true };
}

export const dnd5e: SystemModule = {
  id: "dnd5e",
  name: "Dungeons & Dragons 5th Edition",
  attribution: "This work includes material from the System Reference Document 5.1 by Wizards of the Coast LLC, licensed under CC-BY-4.0.",
  maxLevel: 5,
  generateCharacter: generate,
  bestiary: (): BestiaryEntry[] => MONSTERS_5E.map((m) => ({ id: m.id, name: m.name, threat: m.cr })),
  spawnMonster: spawn,
  toCombatant(rec, rng) {
    if (rec.kind === "monster") return new Monster5eCombatant(MONSTERS_5E.find((x) => x.id === rec.role)!, rec, rng);
    return new Combatant5e(rec, rng);
  },
  levelUp,
};
