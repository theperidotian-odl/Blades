import type { Rng } from "./rng";

/** Roll "2d6+3", "1d8", "d20-1" or a flat number. Returns the total (min 0). */
export function roll(rng: Rng, expr: string): number {
  const m = /^\s*(\d*)d(\d+)\s*([+-]\s*\d+)?\s*$/i.exec(expr);
  if (!m) {
    const n = Number(expr);
    if (Number.isNaN(n)) throw new Error(`bad dice expression: ${expr}`);
    return n;
  }
  const count = m[1] ? Number(m[1]) : 1;
  const sides = Number(m[2]);
  const mod = m[3] ? Number(m[3].replace(/\s/g, "")) : 0;
  let total = mod;
  for (let i = 0; i < count; i++) total += rng.d(sides);
  return Math.max(0, total);
}

/** Roll the dice of an expression twice as many times (critical hits: double the dice, not the bonus). */
export function rollCrit(rng: Rng, expr: string): number {
  const m = /^\s*(\d*)d(\d+)\s*([+-]\s*\d+)?\s*$/i.exec(expr);
  if (!m) return roll(rng, expr);
  const count = (m[1] ? Number(m[1]) : 1) * 2;
  return roll(rng, `${count}d${m[2]}${m[3] ?? ""}`);
}

export type RollMode = "normal" | "advantage" | "disadvantage";

export interface D20 {
  value: number;
  dice: number[];
}

export function d20(rng: Rng, mode: RollMode = "normal"): D20 {
  const a = rng.d(20);
  if (mode === "normal") return { value: a, dice: [a] };
  const b = rng.d(20);
  return { value: mode === "advantage" ? Math.max(a, b) : Math.min(a, b), dice: [a, b] };
}

export function combineModes(adv: boolean, dis: boolean): RollMode {
  if (adv && !dis) return "advantage";
  if (dis && !adv) return "disadvantage";
  return "normal";
}

export const mod = (score: number) => Math.floor((score - 10) / 2);
export const signed = (n: number) => (n >= 0 ? `+${n}` : `${n}`);
