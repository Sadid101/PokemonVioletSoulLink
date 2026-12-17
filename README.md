# Paldea Soul Link

A Next.js Soul Link Nuzlocke tracker for Pokémon Violet. Supports three or more players, shareable adventure URLs, Supabase persistence/realtime, area-specific encounter rolls, a separate random starter roll, rerolls, catch/miss/death tracking, manual encounter edits, a shared activity log, and a Paldea Pokédex that can be filtered by area.

## Run locally

```bash
npm install
npm run dev
```

Run the encounter-data integrity checks with `npm run verify:data`.

Open http://localhost:3000. Create an adventure with at least three player names. Without Supabase credentials, the app uses browser localStorage and only works in that browser.

## Enable shared adventures

1. Create a Supabase project.
2. In the Supabase SQL Editor, run `supabase/schema.sql`.
3. Copy `.env.example` to `.env.local`.
4. Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
5. Restart the Next.js server.
6. Create an adventure and share its generated URL.

## Encounter data

The tracker exposes 37 Paldea locations for Pokémon Violet, plus a separate Starter Selection. Each location has its own pool; there is no fallback to a region-wide pool. The roll pool is the union of the location's Violet wild species and its documented fixed encounters, with duplicate species counted once. All eligible species have equal odds. Encounter probabilities and exact in-game spawn coordinates are intentionally not modelled.

The wild species lists are Violet-filtered location lists cross-referenced against Bulbapedia location data. Every selectable Paldea location links directly to its Bulbapedia article. South Province (Area One) is transcribed from the habitat table supplied for this project and its Bulbapedia article. The other area pools use Bulbapedia-derived area availability lists rather than probability-weighted habitat tables.

Fixed encounters are stored separately and merged into each area's wild pool. Bulbapedia's respawning fixed tables are represented for 26 locations, and Great Crater of Paldea's listed fixed Garchomp and Magnezone are also included. Locations without a separate fixed-encounter table do not receive invented fixed entries. One-time story encounters and Terastallized static encounters are not added as extra rolls unless they are listed in the location's ordinary fixed encounter table.

The randomizer checks every configured Pokémon name against the canonical PokéAPI species list and the Paldea Pokédex before rolling. This is important for alternate forms: the app resolves base species names (for example Oricorio and Squawkabilly) to their National Pokédex species IDs, rather than relying on PokéAPI's form-specific Pokémon endpoint names.

## Updated features

- Minimum three players; more players can be added during an adventure.
- Starter Selection rolls Sprigatito, Fuecoco, or Quaxly.
- Each Paldea area has its own encounter pool; there is no fallback regional pool.
- The animation only cycles through the selected area's eligible pool and decelerates before revealing the chosen result.
- Each player's rolled Pokémon and sprite are displayed beside that player's name; the large reveal identifies whose roll is being shown.
- Players can manually change a Pokémon recorded for an area; the change is logged.
- The Pokédex can be filtered by area.
- Each player's caught species are excluded from their future rolls; a dead species becomes eligible again.
- Marking an encounter missed makes the area's linked Pokémon unusable.
- Marking any linked Pokémon dead marks the entire linked group dead.
- Rerolls are allowed and logged.

## Known limitations

- Spawn rates and encounter conditions are not modelled; species in each area are equally likely.
- Some Pokémon have regional or cosmetic forms that share a National Pokédex species ID; the current sprite/name mapping uses the standard species artwork.
- The first version stores one JSONB state record per adventure. It is suitable for a small friend group, but simultaneous edits can overwrite one another if two updates happen at exactly the same time.
- There is no authentication or audit-proof event history.


## Update notes (17 December 2026)

- Player names can be edited from the trainer strip.
- Linked deaths now ask for the responsible player and a free-text cause.
- Dead and unusable encounters appear in the Graveyard with their reason and responsible player.
- Linked-team and Graveyard views can reverse a linked death; the prior statuses are restored.
- South Province (Area One) is now the 36-species union of the supplied Violet wild and fixed encounter tables, with habitat, level, weight and fixed-respawn metadata retained.
- Respawning fixed-encounter tables were added or expanded for 15 additional locations.
- One-time Former Titan and Terastallized static encounters are excluded from the fixed roll lists.
- All 37 configured pools fail closed on missing PokéAPI/Paldea Pokédex names instead of silently shortening the roll pool.
- Alternate-form labels are persisted with each encounter while the species clause still uses the base National Pokédex species ID.

The full wild habitat-table audit is complete only for South Province (Area One). Fixed-encounter records are present for 27 of the 37 locations; the remaining locations do not have a separate fixed-encounter table recorded in Bulbapedia. The remaining wild area lists and 11 locations without fixed-table transcription remain provisional for strict encounter-table Nuzlockes; see **Encounter data** above.

## December 17 update: two-player setup and roster

- Adventures now support two or more players (the minimum is two).
- Players can be removed from an active adventure while more than two remain; their encounter records are removed with them. The setup screen also allows removing any draft player while retaining the two-player minimum.
- New adventures begin at `Starter Selection`, before South Province (Area One). Existing empty adventures still pointing at South Province (Area One) are migrated to the starter step when loaded.
- Added a separate **Roster** tab. It lists each player's living caught Pokémon, lets the player move Pokémon between the active team and the box, and enforces a six-Pokémon active-team limit. Dead/unusable Pokémon are excluded.
- Roster Pokémon show their type and defensive weaknesses, resistances, and immunities using PokéAPI type relations.
- After a roll, the encounter view shows the known habitat or fixed-spawn location and links directly to the location's Bulbapedia article.

## Encounter-data audit status

This update does not claim that all 37 location pools are fully transcribed or 100% verified. South Province (Area One) is the only wild table transcribed habitat-by-habitat from the supplied Bulbapedia table. Fixed respawning rows exist for 26 locations, but not every row has a precise in-world location string. The other wild pools remain provisional area-level lists, and the encounter generator still uses equal species probability rather than the table's probability weights. The UI links each selected area to its Bulbapedia article and explicitly describes these gaps; do not treat the provisional pools as verified data.


## December 17 update: species resolver and fixed encounters

- Pokémon lookup now uses PokéAPI's canonical `pokemon-species` endpoint rather than the first 1,025 entries of the form-specific `pokemon` endpoint. This resolves base names such as Oricorio and Squawkabilly even when PokéAPI exposes their battle forms under suffixed names.
- Great Crater of Paldea includes Bulbapedia's fixed Garchomp and Magnezone encounters.
- Encounter reveal text now identifies the result as wild, fixed, or both; it no longer displays unverified spawn-location descriptions.
- `npm run verify:data` checks the species-resolver endpoint, all 37 area pools, 27 fixed-encounter datasets, the Great Crater fixed entries, and the South Province (Area One) 36-species union.
