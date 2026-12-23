# Blades architecture

Blades is a simulator game: randomly generated level 1 characters from several tabletop RPG systems fight 1v1 in an arena, gain XP, level up, and pick up lingering injuries. Each fighter is resolved by its **own system's rules**. Only a thin translation layer crosses system boundaries.

## Layers

```
src/core/       system-agnostic engine (pure TypeScript, no DOM, no I/O)
  rng.ts        seeded PRNG, so every fight and season is reproducible
  dice.ts       dice expressions, d20 with advantage/disadvantage, crit dice
  types.ts      Combatant interface = the translation layer
  base.ts       BaseCombatant: HP, conditions, damage application
  fight.ts      runFight(a, b, rng): initiative, alternating turns, result + log
  records.ts    FighterRecord (persistent), SystemModule interface, XP curve
  injuries.ts   lingering-injury table and rolls
  league.ts     matchmaking, Elo, XP, level-ups, injuries, standings
src/systems/    one folder per rules system, each exporting a SystemModule
  dnd5e/ shadowdark/ pf2e/
src/cli.ts      run a league in the terminal
src/web.ts      browser front end (bundled by esbuild into web/app.js)
```

## The translation layer

A `SystemModule` knows how to generate a character, spawn bestiary monsters, build a `Combatant`, and level a record up. A `Combatant` runs its own turn using its own rules (5e action + bonus action, Shadowdark casting checks, PF2e three actions with the multiple attack penalty). Everything that crosses to the opponent goes through:

| Crossing | Translation |
| --- | --- |
| Attack vs defense | All supported systems roll d20 + bonus against an AC on a similar scale, so `foe.ac` is used directly. PF2e's higher AC and bonus scale cancel out. |
| Saves | Three normalized kinds: `fortitude`, `reflex`, `will`. 5e maps STR/CON to fortitude, DEX to reflex, WIS to will. Shadowdark has no saves, so it uses CON, DEX, WIS modifiers plus half level. |
| Damage | `receiveDamage(amount, type)`; the defender applies its own resistances, vulnerabilities and special rules (rage, undead fortitude, relentless endurance...). |
| Conditions | `prone`, `poisoned`, `offGuard`. Each defender and attacker interprets them by its own rules (5e gives advantage vs prone melee, PF2e gives -2 AC, and so on). |
| Hide / feint | The attacker rolls its own skill check against `foe.perceptionDc()`. |
| Monster scale | Characters have a level, monsters a threat on the same scale (5e CR; PF2e level mapped to a CR-like number). |

## League loop

1. Characters are generated at level 1 for each system.
2. A match is a random living character vs another character (1 in 3) or a bestiary monster of fitting threat (2 in 3).
3. The winner gains full XP, the loser a quarter, and a draw half, scaled by the foe's threat vs own level. The shared XP curve is the 5e one. Levels cap at 5 for now.
4. Elo updates for characters. Monsters have a fixed rating from their threat.
5. The loser rolls on the lingering-injury table. Injuries apply attack, AC, HP and initiative penalties for several fights. Death is rare: it needs overkill damage of at least the loser's max HP and a 1 on a d6.

## Implemented rules, by system

- **D&D 5e (SRD 5.1):** fighter (second wind, fighting styles, extra attack at 5), barbarian (rage, unarmored defense), rogue (hide, sneak attack, expertise), wizard (mage armor, fire bolt, magic missile, scorching ray), cleric (guiding bolt, sacred flame, cure wounds). Races: human, hill dwarf, high elf, lightfoot halfling, half-orc.
- **Shadowdark:** fighter (weapon mastery), thief (backstab), priest, wizard. Spellcasting checks with loss of a spell on failure. Talents on odd levels (simplified).
- **Pathfinder 2e:** fighter, rogue (feint plus sneak attack), wizard, cleric. Three actions, multiple attack penalty, four degrees of success, shield raise, proficiency by level, simplified automatic bonus progression.

## Known gaps and roadmap

- No positioning or range: everyone fights adjacent, so reach, movement and ranged penalties are ignored.
- Spell lists are tiny (one or two spells per caster). Next: broader lists per system.
- Reactions (attacks of opportunity, Shield Block) are not modeled.
- Level cap 5; character options are limited to a few classes per system.
- Balance is untuned. In a first 400-match run Pathfinder 2e fighters won about 80% and Shadowdark about 25%. Needs a tuning pass, mostly bestiary data and the Shadowdark monster values.
- Next systems: Pathfinder 1e, D&D 2e, Dungeon Crawl Classics (funnel-style 0-level and DCC's spell and crit tables), Warhammer Fantasy RP (needs the user's PDFs).
- Party modes after 1v1 is stable.
- Visual arena view and a scheduled slate of fights.
- More lingering-injury tables, per system and per damage type.
