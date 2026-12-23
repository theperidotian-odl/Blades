# Blades

A gladiatorial simulator where randomly generated low-level characters from different tabletop RPG systems fight 1v1 in an arena, earn XP, level up, and carry lingering injuries. Each fighter runs by its own system's rules; a thin layer translates between systems.

Systems so far: D&D 5e, Shadowdark, Pathfinder 2e. Planned: Pathfinder 1e, D&D 2e, Dungeon Crawl Classics, Warhammer Fantasy RP.

```
npm install
npm run sim -- 42 400 6        # seed, matches, characters per system  (add --log for fight logs)
npm test
npm run build:web              # then open web/index.html
```

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the design and [docs/DATA_VERIFICATION.md](docs/DATA_VERIFICATION.md) for what still needs checking against the rulebooks.

## Attribution

This work includes material from the System Reference Document 5.1 by Wizards of the Coast LLC, licensed under CC-BY-4.0.
Shadowdark RPG is copyright The Arcane Library, LLC, and Kelsey Dionne. This is an independent production and is not affiliated with The Arcane Library, LLC. Published under the Shadowdark RPG Third-Party License.
Pathfinder is a trademark of Paizo Inc. This project uses material under the ORC License and Paizo's Community Use Policy; it is not published, endorsed, or specifically approved by Paizo.
