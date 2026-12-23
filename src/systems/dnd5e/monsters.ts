import type { DamageType } from "../../core/types";

export interface Attack5e {
  name: string;
  bonus: number;
  dmg: string;
  type: DamageType;
  /** Save-or-effect riders. */
  prone?: { dc: number };
  poison?: { dc: number; dmg: string };
}

export interface Monster5e {
  id: string;
  name: string;
  cr: number;
  ac: number;
  hitDice: string; // rolled when spawned
  dexMod: number;
  saves: { fortitude: number; reflex: number; will: number };
  passivePerception: number;
  /** Attacks used each turn, in order (multiattack). A monster with several options picks `attacks[0]` by default. */
  turn: string[];
  attacks: Attack5e[];
  vulnerable?: DamageType[];
  immune?: DamageType[];
  undeadFortitude?: boolean;
}

/** Stat blocks from the 5e SRD 5.1 (CC-BY-4.0). Numbers entered from memory: see docs/DATA_VERIFICATION.md. */
export const MONSTERS_5E: Monster5e[] = [
  { id: "kobold", name: "Kobold", cr: 0.125, ac: 12, hitDice: "2d6-2", dexMod: 2, saves: { fortitude: -1, reflex: 2, will: -2 }, passivePerception: 8, turn: ["Dagger"], attacks: [{ name: "Dagger", bonus: 4, dmg: "1d4+2", type: "piercing" }] },
  { id: "giant-rat", name: "Giant Rat", cr: 0.125, ac: 12, hitDice: "2d6", dexMod: 2, saves: { fortitude: 0, reflex: 2, will: -1 }, passivePerception: 10, turn: ["Bite"], attacks: [{ name: "Bite", bonus: 4, dmg: "1d4+2", type: "piercing" }] },
  { id: "bandit", name: "Bandit", cr: 0.125, ac: 12, hitDice: "2d8+2", dexMod: 1, saves: { fortitude: 1, reflex: 1, will: 0 }, passivePerception: 10, turn: ["Scimitar"], attacks: [{ name: "Scimitar", bonus: 3, dmg: "1d6+1", type: "slashing" }] },
  { id: "goblin", name: "Goblin", cr: 0.25, ac: 15, hitDice: "2d6", dexMod: 2, saves: { fortitude: -1, reflex: 2, will: -1 }, passivePerception: 9, turn: ["Scimitar"], attacks: [{ name: "Scimitar", bonus: 4, dmg: "1d6+2", type: "slashing" }] },
  { id: "skeleton", name: "Skeleton", cr: 0.25, ac: 13, hitDice: "2d8+4", dexMod: 2, saves: { fortitude: 2, reflex: 2, will: -1 }, passivePerception: 9, turn: ["Shortsword"], attacks: [{ name: "Shortsword", bonus: 4, dmg: "1d6+2", type: "piercing" }], vulnerable: ["bludgeoning"], immune: ["poison"] },
  { id: "zombie", name: "Zombie", cr: 0.25, ac: 8, hitDice: "3d8+9", dexMod: -2, saves: { fortitude: 3, reflex: -2, will: -2 }, passivePerception: 8, turn: ["Slam"], attacks: [{ name: "Slam", bonus: 3, dmg: "1d6+1", type: "bludgeoning" }], immune: ["poison"], undeadFortitude: true },
  { id: "wolf", name: "Wolf", cr: 0.25, ac: 13, hitDice: "2d8+2", dexMod: 2, saves: { fortitude: 1, reflex: 2, will: 0 }, passivePerception: 13, turn: ["Bite"], attacks: [{ name: "Bite", bonus: 4, dmg: "2d4+2", type: "piercing", prone: { dc: 11 } }] },
  { id: "orc", name: "Orc", cr: 0.5, ac: 13, hitDice: "2d8+6", dexMod: 1, saves: { fortitude: 3, reflex: 1, will: 0 }, passivePerception: 10, turn: ["Greataxe"], attacks: [{ name: "Greataxe", bonus: 5, dmg: "1d12+3", type: "slashing" }] },
  { id: "giant-spider", name: "Giant Spider", cr: 1, ac: 14, hitDice: "4d10+4", dexMod: 3, saves: { fortitude: 1, reflex: 3, will: -1 }, passivePerception: 10, turn: ["Bite"], attacks: [{ name: "Bite", bonus: 5, dmg: "1d8+3", type: "piercing", poison: { dc: 11, dmg: "2d8" } }] },
  { id: "brown-bear", name: "Brown Bear", cr: 1, ac: 11, hitDice: "4d10+12", dexMod: 0, saves: { fortitude: 3, reflex: 0, will: 0 }, passivePerception: 13, turn: ["Bite", "Claws"], attacks: [{ name: "Bite", bonus: 5, dmg: "1d8+4", type: "piercing" }, { name: "Claws", bonus: 5, dmg: "2d6+4", type: "slashing" }] },
];
