# Data verification

The environment this was built in could not reach rules websites, so stat blocks were entered from memory. **Every number below needs to be checked against the source before being treated as canonical.**

- **D&D 5e monsters and classes (SRD 5.1):** high confidence, but unchecked. Check AC, hit dice, attack bonuses and damage.
- **Shadowdark:** the bestiary values (`src/systems/shadowdark/index.ts`, `MONSTERS_SD`) are approximations in the style of the book, not copied from it. Several class details are assumptions: Magic Missile and Mage Armor numbers, Shield of Faith, Cure Wounds healing, thief Backstab only after a successful hide (the rulebook says unaware targets), talent table. Replace with the owner's PDF.
- **Pathfinder 2e:** the bestiary (`MONSTERS_PF2E`) values are approximations. Spell numbers (Force Barrage, Electric Arc, Heal) and the automatic bonus progression are simplified.
- **Warhammer Fantasy RP, Dungeon Crawl Classics, D&D 2e, Pathfinder 1e:** not started. WFRP has no open SRD.

Licences: 5e under CC-BY-4.0 (SRD 5.1), Shadowdark under its Third-Party License, Pathfinder 2e under the ORC License and Paizo's Community Use Policy. The attribution lines are shown on the site. Check each licence's current terms before launching publicly.
