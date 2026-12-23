import { League } from "./core/league";
import { makeRng } from "./core/rng";
import { NAMES } from "./names";
import { SYSTEMS } from "./systems/registry";

const seed = Number(new URLSearchParams(location.search).get("seed") ?? Math.floor(Math.random() * 1e6));
const league = new League(SYSTEMS, makeRng(seed));
league.addCharacters(6, NAMES);

const $ = (id: string) => document.getElementById(id)!;
const esc = (s: string) => s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]!);

function render() {
  const rows = league.standings().filter((r) => r.alive).slice(0, 20).map((r) =>
    `<tr><td>${r.elo}</td><td>${esc(r.name)}</td><td>${r.system}</td><td>${r.role}</td><td>${r.level}</td><td>${r.wins}-${r.losses}-${r.draws}</td><td>${r.xp}</td><td>${r.injuries.map((i) => esc(i.name)).join(", ")}</td></tr>`).join("");
  $("standings").innerHTML = `<tr><th>Elo</th><th>Name</th><th>System</th><th>Class</th><th>Lv</th><th>W-L-D</th><th>XP</th><th>Injuries</th></tr>${rows}`;
  const last = league.history[league.history.length - 1];
  if (last) {
    $("log").textContent = `${last.log.join("\n")}\n\n${last.notes.join("\n")}`;
    $("headline").textContent = `${last.a} vs ${last.b}: ${last.winner ?? "draw"} (${last.rounds} rounds)`;
  }
  $("seed").textContent = `seed ${seed}, ${league.history.length} matches`;
}

function play() {
  if (league.living().length < 2) return;
  league.playRandomMatch(NAMES);
  for (const r of league.roster.filter((x) => !x.alive && !(x as any)._replaced)) {
    (r as any)._replaced = true;
    league.roster.push(league.newCharacter(SYSTEMS[r.system], NAMES));
  }
  render();
}

let timer: number | undefined;
$("next").addEventListener("click", play);
$("auto").addEventListener("click", () => {
  if (timer) { clearInterval(timer); timer = undefined; $("auto").textContent = "Auto-play"; }
  else { timer = window.setInterval(play, 1200); $("auto").textContent = "Pause"; }
});
$("attribution").innerHTML = Object.values(SYSTEMS).map((s) => `<p>${esc(s.attribution)}</p>`).join("");
play();
