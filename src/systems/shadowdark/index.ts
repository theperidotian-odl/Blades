import { BaseCombatant } from "../../core/base";
import { combineModes, d20, mod, roll, rollCrit, signed } from "../../core/dice";
import { sumInjuries, type BestiaryEntry, type FighterRecord, type SystemModule } from "../../core/records";
import type { Rng } from "../../core/rng";
import type { Combatant, DamageType, FightCtx, SaveKind } from "../../core/types";

type Ab = "str" | "dex" | "con" | "int" | "wis" | "cha";
type Role = "fighter" | "thief" | "priest" | "wizard";
type Ancestry = "human" | "dwarf" | "elf" | "halfling" | "half-orc";

interface Weapon { name: string; dmg: string; type: DamageType; finesse?: boolean; ranged?: boolean }
const WEAPONS: Record<string, Weapon> = {
  longsword: { name: "longsword", dmg: "1d8", type: "slashing" },
  greataxe: { name: "greataxe", dmg: "1d10", type: "slashing" },
  shortsword: { name: "shortsword", dmg: "1d6", type: "slashing" },
  dagger: { name: "dagger", dmg: "1d4", type: "piercing", finesse: true },
  mace: { name: "mace", dmg: "1d6", type: "bludgeoning" },
  crossbow: { name: "crossbow", dmg: "1d6", type: "piercing", ranged: true },
  staff: { name: "staff", dmg: "1d4", type: "bludgeoning" },
};

const HIT_DIE: Record<Role, number> = { fighter: 8, thief: 4, priest: 6, wizard: 4 };

function roll3d6(rng: Rng) {
  return rng.d(6) + rng.d(6) + rng.d(6);
}

function generate(rng: Rng, name: string): FighterRecord {
  const role = rng.pick(["fighter", "thief", "priest", "wizard"] as Role[]);
  const ancestry = rng.pick(["human", "dwarf", "elf", "halfling", "half-orc"] as Ancestry[]);
  // 3d6 six times, then arrange to taste (the usual "roll then assign" house arrangement).
  const scores = [0, 0, 0, 0, 0, 0].map(() => roll3d6(rng)).sort((a, b) => b - a);
  const prio: Record<Role, Ab[]> = {
    fighter: ["str", "con", "dex", "wis", "cha", "int"],
    thief: ["dex", "con", "str", "int", "wis", "cha"],
    priest: ["wis", "con", "str", "dex", "cha", "int"],
    wizard: ["int", "dex", "con", "wis", "cha", "str"],
  };
  const abilities = {} as Record<Ab, number>;
  prio[role].forEach((a, i) => (abilities[a] = scores[i]));
  const data: FighterRecord["data"] = { ancestry, abilities, spellsKnown: [] as string[], mastery: undefined };
  switch (role) {
    case "fighter": Object.assign(data, { weapon: rng.pick(["longsword", "greataxe"]), armor: 13, shield: false }); data.shield = data.weapon === "longsword"; data.mastery = data.weapon; break;
    case "thief": Object.assign(data, { weapon: "dagger", armor: 11, shield: false }); break;
    case "priest": Object.assign(data, { weapon: "mace", armor: 13, shield: true, spellsKnown: ["cure-wounds", "shield-of-faith"] }); break;
    case "wizard": Object.assign(data, { weapon: "staff", armor: 10, shield: false, spellsKnown: ["magic-missile", "mage-armor"] }); break;
  }
  const dwarfBonus = ancestry === "dwarf" ? 2 : 0;
  // Arena house rule: level 1 fighters start at maximum hit die (the pit does not take fresh recruits).
  data.maxHp = Math.max(1, HIT_DIE[role] + mod(abilities.con) + dwarfBonus);
  return { id: "", name, system: "shadowdark", kind: "character", role, level: 1, xp: 0, data, injuries: [], wins: 0, losses: 0, draws: 0, elo: 850, alive: true };
}

function levelUp(rec: FighterRecord, rng: Rng): string[] {
  const role = rec.role as Role;
  const gain = Math.max(1, rng.d(HIT_DIE[role]) + mod(rec.data.abilities.con));
  rec.data.maxHp += gain;
  const notes = [`${rec.name} reaches level ${rec.level} (Shadowdark ${role}): +${gain} HP.`];
  // Talents on odd levels. Simplified table: +1 to hit with main weapon, +1 AC (armor training), or +2 HP.
  if (rec.level % 2 === 1) {
    const t = rng.d(3);
    if (t === 1) { rec.data.talentAttack = (rec.data.talentAttack ?? 0) + 1; notes.push(`${rec.name} takes a talent: +1 to attack rolls.`); }
    else if (t === 2) { rec.data.talentAc = (rec.data.talentAc ?? 0) + 1; notes.push(`${rec.name} takes a talent: +1 AC.`); }
    else { rec.data.maxHp += 2; notes.push(`${rec.name} takes a talent: +2 max HP.`); }
  }
  return notes;
}

class CombatantSD extends BaseCombatant {
  private abil: Record<Ab, number>;
  private role: Role;
  private injury: ReturnType<typeof sumInjuries>;
  private weapon: Weapon;
  private lostSpells = new Set<string>();
  private hidden = false;
  private mageArmor = false;
  private shieldOfFaith = 0;
  private ancestry: Ancestry;

  constructor(private rec: FighterRecord, private rng: Rng) {
    const inj = sumInjuries(rec);
    super(rec.name, "shadowdark", rec.level, Math.max(1, rec.data.maxHp + inj.hp));
    this.injury = inj;
    this.abil = rec.data.abilities;
    this.role = rec.role as Role;
    this.weapon = WEAPONS[rec.data.weapon];
    this.ancestry = rec.data.ancestry;
  }

  get ac() {
    const dex = mod(this.abil.dex);
    let base = this.rec.data.armor + (this.rec.data.armor >= 15 ? 0 : dex);
    if (this.mageArmor) base = Math.max(base, 14);
    return base + (this.rec.data.shield ? 2 : 0) + (this.shieldOfFaith > 0 ? 2 : 0) + (this.rec.data.talentAc ?? 0) + this.injury.ac - (this.hasCondition("offGuard") ? 2 : 0);
  }

  // Shadowdark has no saves; checks use the matching ability modifier (+ half level).
  saveBonus(kind: SaveKind) {
    const ab: Ab = kind === "fortitude" ? "con" : kind === "reflex" ? "dex" : "wis";
    return mod(this.abil[ab]) + Math.floor(this.rec.level / 2);
  }
  perceptionDc() { return 10 + mod(this.abil.wis); }
  rollInitiative(rng: Rng) { return d20(rng).value + mod(this.abil.dex) + this.injury.initiative; }

  private attackBonus(): number {
    const w = this.weapon;
    const ab = w.ranged || (w.finesse && mod(this.abil.dex) > mod(this.abil.str)) ? "dex" : "str";
    let b = mod(this.abil[ab]) + (this.rec.data.talentAttack ?? 0) + this.injury.attack;
    if (this.role === "fighter" && this.rec.data.mastery === this.rec.data.weapon) b += 1 + Math.floor(this.rec.level / 2);
    if (this.ancestry === "half-orc" && !w.ranged) b += 1;
    if (this.ancestry === "elf" && w.ranged) b += 1;
    return b;
  }
  private damageBonus(): number {
    let d = 0;
    if (this.role === "fighter" && this.rec.data.mastery === this.rec.data.weapon) d += 1 + Math.floor(this.rec.level / 2);
    if (this.ancestry === "half-orc" && !this.weapon.ranged) d += 1;
    return d;
  }

  private weaponAttack(foe: Combatant, ctx: FightCtx) {
    const w = this.weapon;
    const bonus = this.attackBonus();
    const mode = combineModes(false, this.hasCondition("poisoned"));
    const r = d20(this.rng, mode);
    const prone = foe.hasCondition("prone") && !w.ranged ? 2 : 0;
    const crit = r.value === 20;
    const hit = r.value !== 1 && (crit || r.value + bonus + prone >= ctx.ac(foe));
    const wasHidden = this.hidden;
    this.hidden = false;
    ctx.log(`${this.name} attacks with ${w.name}: d20=${r.dice.join("/")} ${signed(bonus)} vs AC ${ctx.ac(foe)} - ${crit ? "CRIT" : hit ? "hit" : "miss"}.`);
    if (!hit) return;
    let dmg = (crit ? rollCrit(this.rng, w.dmg) : roll(this.rng, w.dmg)) + this.damageBonus(); // Shadowdark adds no ability modifier to damage
    if (this.role === "thief" && wasHidden) {
      const extra = Math.ceil(this.rec.level / 2) + 0; // Backstab: extra weapon dice vs unaware foes
      for (let i = 0; i < extra; i++) dmg += roll(this.rng, w.dmg);
      ctx.log(`${this.name} Backstabs (+${extra} weapon di${extra === 1 ? "e" : "ce"}).`);
    }
    foe.receiveDamage(Math.max(1, dmg), w.type, ctx, `${this.name}'s ${w.name}`);
  }

  /** Spellcasting check: d20 + casting stat mod + talents vs DC 10 + tier. Failure loses the spell until rest. */
  private castCheck(spell: string, ctx: FightCtx): "ok" | "crit" | "fail" {
    const stat = this.role === "wizard" ? "int" : "wis";
    const r = d20(this.rng).value;
    const total = r + mod(this.abil[stat]) + (this.ancestry === "elf" ? 1 : 0);
    const ok = r !== 1 && (r === 20 || total >= 11);
    ctx.log(`${this.name} casts ${spell}: ${r} ${signed(mod(this.abil[stat]))} = ${total} vs DC 11 - ${r === 20 ? "CRIT" : ok ? "success" : "FAIL (spell lost)"}.`);
    if (!ok) { this.lostSpells.add(spell); return "fail"; }
    return r === 20 ? "crit" : "ok";
  }
  private has(spell: string) {
    return (this.rec.data.spellsKnown as string[]).includes(spell) && !this.lostSpells.has(spell);
  }

  takeTurn(foe: Combatant, ctx: FightCtx) {
    const low = this.hp <= this.maxHp / 2;
    switch (this.role) {
      case "wizard": {
        if (this.has("mage-armor") && !this.mageArmor) {
          if (this.castCheck("Mage Armor", ctx) !== "fail") this.mageArmor = true;
        } else if (this.has("magic-missile")) {
          const res = this.castCheck("Magic Missile", ctx);
          if (res !== "fail") foe.receiveDamage(roll(this.rng, "1d4") * (res === "crit" ? 2 : 1) + 1, "force", ctx, "Magic Missile");
        } else this.weaponAttack(foe, ctx);
        break;
      }
      case "priest": {
        if (low && this.has("cure-wounds")) {
          if (this.castCheck("Cure Wounds", ctx) !== "fail") this.heal(roll(this.rng, "1d6") + 1, ctx);
        } else if (this.shieldOfFaith === 0 && this.has("shield-of-faith") && ctx.round === 1) {
          if (this.castCheck("Shield of Faith", ctx) !== "fail") this.shieldOfFaith = 5;
        } else this.weaponAttack(foe, ctx);
        break;
      }
      case "thief": {
        if (!this.hidden && ctx.round === 1) {
          const check = d20(this.rng).value + mod(this.abil.dex) + 2; // Thievery bonus
          this.hidden = check >= ctx.perception(foe);
          ctx.log(`${this.name} slips into the shadows: ${check} vs ${ctx.perception(foe)} - ${this.hidden ? "unseen" : "spotted"}.`);
        }
        this.weaponAttack(foe, ctx);
        break;
      }
      default:
        this.weaponAttack(foe, ctx);
    }
    if (this.shieldOfFaith > 0) this.shieldOfFaith--;
    this.tickConditions();
  }
}

interface MonsterSD {
  id: string; name: string; level: number; ac: number; hp: number; dexMod: number;
  atk: { name: string; bonus: number; dmg: string; type: DamageType }[]; saves: number; perception: number;
  immune?: DamageType[]; vulnerable?: DamageType[];
}
/** Approximations in the style of the Shadowdark bestiary. See docs/DATA_VERIFICATION.md; replace with sourced values. */
const MONSTERS_SD: MonsterSD[] = [
  { id: "giant-rat", name: "Giant Rat", level: 0.5, ac: 12, hp: 3, dexMod: 2, atk: [{ name: "Bite", bonus: 1, dmg: "1d4", type: "piercing" }], saves: 0, perception: 10 },
  { id: "goblin", name: "Goblin", level: 1, ac: 11, hp: 5, dexMod: 0, atk: [{ name: "Club", bonus: 0, dmg: "1d4", type: "bludgeoning" }], saves: 0, perception: 9 },
  { id: "skeleton", name: "Skeleton", level: 1, ac: 13, hp: 5, dexMod: 0, atk: [{ name: "Rusty sword", bonus: 1, dmg: "1d6", type: "slashing" }], saves: 0, perception: 9, immune: ["poison"], vulnerable: ["bludgeoning"] },
  { id: "wolf", name: "Wolf", level: 2, ac: 12, hp: 9, dexMod: 1, atk: [{ name: "Bite", bonus: 2, dmg: "1d6", type: "piercing" }], saves: 1, perception: 12 },
  { id: "zombie", name: "Zombie", level: 2, ac: 8, hp: 13, dexMod: -2, atk: [{ name: "Slam", bonus: 2, dmg: "1d6", type: "bludgeoning" }], saves: 1, perception: 8, immune: ["poison"] },
  { id: "orc", name: "Orc", level: 2, ac: 11, hp: 11, dexMod: 0, atk: [{ name: "Greataxe", bonus: 3, dmg: "1d10", type: "slashing" }], saves: 1, perception: 10 },
  { id: "giant-spider", name: "Giant Spider", level: 3, ac: 12, hp: 16, dexMod: 2, atk: [{ name: "Bite", bonus: 3, dmg: "1d6+1", type: "piercing" }], saves: 1, perception: 11 },
  { id: "bear", name: "Bear", level: 4, ac: 11, hp: 20, dexMod: 0, atk: [{ name: "Claw", bonus: 4, dmg: "1d6", type: "slashing" }, { name: "Bite", bonus: 4, dmg: "1d8", type: "piercing" }], saves: 2, perception: 12 },
];

class MonsterCombatantSD extends BaseCombatant {
  constructor(private m: MonsterSD, private rng: Rng) {
    super(m.name, "shadowdark", m.level, m.hp);
    for (const t of m.immune ?? []) this.damageMods[t] = "immune";
    for (const t of m.vulnerable ?? []) this.damageMods[t] = "vulnerable";
  }
  get ac() { return this.m.ac - (this.hasCondition("offGuard") ? 2 : 0); }
  saveBonus(_k: SaveKind) { return this.m.saves; }
  perceptionDc() { return this.m.perception; }
  rollInitiative(rng: Rng) { return d20(rng).value + this.m.dexMod; }
  takeTurn(foe: Combatant, ctx: FightCtx) {
    for (const a of this.m.atk) {
      if (foe.down) break;
      const r = d20(this.rng);
      const crit = r.value === 20;
      const hit = r.value !== 1 && (crit || r.value + a.bonus >= ctx.ac(foe));
      ctx.log(`${this.name} uses ${a.name}: d20=${r.value} ${signed(a.bonus)} vs AC ${ctx.ac(foe)} - ${crit ? "CRIT" : hit ? "hit" : "miss"}.`);
      if (hit) foe.receiveDamage(crit ? rollCrit(this.rng, a.dmg) : roll(this.rng, a.dmg), a.type, ctx, `${this.name}'s ${a.name}`);
    }
    this.tickConditions();
  }
}

export const shadowdark: SystemModule = {
  id: "shadowdark",
  name: "Shadowdark RPG",
  attribution: "Shadowdark RPG is copyright The Arcane Library, LLC, and Kelsey Dionne. This is an independent production by Peridot and is not affiliated with The Arcane Library, LLC. Shadowdark RPG is published under the Shadowdark RPG Third-Party License.",
  maxLevel: 5,
  generateCharacter: generate,
  bestiary: (): BestiaryEntry[] => MONSTERS_SD.map((m) => ({ id: m.id, name: m.name, threat: m.level })),
  spawnMonster(rng, id) {
    const m = id ? MONSTERS_SD.find((x) => x.id === id)! : rng.pick(MONSTERS_SD);
    return { id: `msd-${m.id}`, name: m.name, system: "shadowdark", kind: "monster", role: m.id, level: m.level, xp: 0, data: { maxHp: m.hp }, injuries: [], wins: 0, losses: 0, draws: 0, elo: 1000, alive: true };
  },
  toCombatant(rec, rng) {
    if (rec.kind === "monster") return new MonsterCombatantSD(MONSTERS_SD.find((x) => x.id === rec.role)!, rng);
    return new CombatantSD(rec, rng);
  },
  levelUp,
};
