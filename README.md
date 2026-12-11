# Agent Dungeon

A Three.js + PixiJS pixel-dungeon twin-stick shooter. **28 AI agents** fight through **8 sealed sectors**, a CPU army that moves as a squad, three corrupted rival guardians and **10 bosses** to break *The Override*. Every agent carries the same seven-move kit, animated in eight facings, and every dungeon is built procedurally in Three.js to match the AI Dungeon art sheets.

By **Collective AI Inc.** — John-Ross Moyler (Hataalii).

## Look

The dungeon is rendered as **3D pixel art** so it sits on the same pixel grid as the agent sprites:

- The scene is drawn into a low-resolution target (the short side lands near 330–400 pixels) and blown up with hard pixel edges. One floor texel is one screen pixel at the game's fixed art scale (20 px per world unit).
- An orthographic camera at a fixed 55° pitch is snapped to whole pixels; the leftover fraction is applied as a sub-pixel shift in the final blit, so scrolling is smooth without shimmer.
- The blit adds depth outlines (dark edge behind a nearer surface, bright rim on top edges), ACES tone mapping, and posterize + ordered dither. Bloom runs at the low resolution too.
- Floors, wall faces and wall tops are painted per biome at 40×40 texels per tile, in the sprites' style: chunky stones with a lit top-left lip, dark mortar, moss, cracks and pebbles. Each sector has its own material (flagstones, purple slate, riveted iron, basalt with lava seams, packed snow, mossy cobble, star-flecked stone, sandstone). Wall tops have a lit stone lip on every side that faces floor, and rock far from the rooms sinks into shadow.
- The dungeon is lit by fire. Torches on the north walls and braziers in room corners share a pool of flickering point lights and throw embers; the ambient fill is low, so rooms glow warm and corridors fall dark.
- Sprites stand as upright cards in depth: they don't sink into walls, and they sort by where their feet are. The player gets an x-ray silhouette when a wall or rig hides them.

## Living pixels (PixiJS)

`src/02b_pixel.js` runs PixiJS beside Three.js:

- **Live atlas:** torch and brazier flames, waving banners and the ground cover (grass, fungus, crystals, embers, ice, bones) are redrawn as pixel art at 12 fps on a small Pixi canvas. Three samples it as a nearest-filtered texture on upright 3D cards, so fire flickers frame by frame like the agent sprites. Grass also sways in a vertex-shader wind, and the cards pick up the pooled torch lights.
- **Painted props:** crates, powder kegs, chests, bookshelves, statues, weapon racks, urns, anvils, giant mushrooms, crystals, hourglasses and the relay rune plate are painted per biome with 1 px outlines and cut into Three textures (20 texels per world unit, the same grid as the floor).
- **Weather:** a transparent Pixi canvas over the WebGL view, on the same low-res pixel grid, drifts each sector's dust, wisps, ash, embers, snow, spores (with fireflies) or stars, plus fog banks and light shafts. It moves with the camera at parallax depths in front of the dungeon.
- If PixiJS can't load, the same painters run on a 2D canvas and the weather layer is skipped.

## Props, cover and HUD

- **Props:** painted props stand against north walls as billboards with a soft contact shadow on the floor; side walls get low-poly 3D kit pieces (rubble, barrels, crystal clusters, ice spikes, glowcaps, columns). Crates are breakable cover (shards, sometimes a pickup). Powder kegs flash on a short fuse, then explode for area damage plus poison (burn in Inferno Depths) and chain into nearby kegs; the blast also hurts you. A treasure chest is the sealed-annex cache, and the rune plate sits under relays and the exit portal. Vault gates are iron portcullises that rise when the passages are clear.
- **HUD and icons:** the HUD, menus and icons are painted by the same Pixi pen at boot (`pixUiKit`): stone panels, wooden banners and cards with brass studs, stone and gold skill sockets, an iron-framed health bar, and pixel icons for pickups (potion, flame, bolt, mana orb), XP gems, buff/status chips, toasts and the relay prompt. Frames are 9-sliced at 8 px and drawn 2× with hard edges; icons are 16 px and stand in the world at the floor's 20 texels per unit with a contact shadow. Buttons, chips and boxes are square, outlined and warm-toned to match. `art/source/props_hud_sheet.jpg` (cut by `tools/art/slice_sheet.py` into `atlas/props/`) remains as the source the painted kit replaced.
- **HUD:** the panel, banner and slot frames are 9-sliced with `border-image`; the gradient bar is the health bar (drains from the right, pulses under 30%). The ultimate uses the gold slot.

## Combat feel

Recoil and a camera kick on every shot; dash afterimages, a stretch on take-off and a squash on landing; a swept smear arc on melee; a ribbon beam with a white core; floor shockwaves; pooled flash lights for muzzles, impacts, explosions and kills; directional hit sparks; enemies squash when hit; kills throw debris; hitstop on heavy hits, elites and every tenth kill in a chain. Kills inside 2.6 s build a **chain** that adds up to +150% score, and the results screen shows your best chain. An aim reticle and a chevron at your feet show where you're aiming.

## Play

```bash
npm run serve        # then open http://localhost:8080
```

`index.html` is prebuilt and loads its atlases with `fetch`, so it needs a static server (not `file://`). It installs as a PWA (offline after the first visit for every agent you've played) and deploys to Vercel as-is; see `vercel.json`.

| Action      | Desktop                        | Phone                                       |
|-------------|--------------------------------|---------------------------------------------|
| Move        | WASD / arrows                  | Left stick                                  |
| Aim + fire  | Mouse, hold left button (T toggles auto-fire) | Right stick (auto-aims when released) |
| Burst       | Right mouse button             | Skill ring                                  |
| Arc · Beam · Pulse · Summon | Q · E · C · F    | Skill ring                                  |
| Ultimate    | R (or middle mouse)            | Gold button                                 |
| Dash        | Space / Shift                  | DASH                                        |
| Use relay   | E near a switch                | USE                                         |
| Pause       | Esc / P                        | Tap your portrait                           |

## The roster

**Origin cohort** — the original 14 cards (Cursor, Devin AI, MiniMax, Moonshot Kimi, Manus AI, GLM Agents, Hermes Agent, OpenClaw, Google Antigravity, Grokbot, OpenAI Dots, Claude Cowork, Gemini Spark, Meta Muse Spark). Stats come straight from the cards; each keeps its signature ultimate.

**Echo cohort** — the 14 Batch 04–06 designs. They share studios with the Origin agents but are different characters, so each has its own name, signature stat and a stat line no other agent shares (enforced by `npm test`):

| Echo | echo of | HP/ATK/SPD/DEF | Signature | Hit status |
|---|---|---|---|---|
| Dotmatrix | OpenAI Dots | 5/3/5/3 | ORBIT 6 | mark |
| Folio | Claude Cowork | 6/3/3/5 | FOCUS 6 | bind |
| Prismara | Gemini Spark | 3/6/5/2 | SPECTRUM 7 | refract |
| Musette | Meta Muse Spark | 4/4/6/2 | CHARM 6 | confuse |
| Triax | MiniMax | 3/4/7/2 | THRIFT 6 | split |
| Lunaris | Moonshot Kimi | 5/4/2/5 | RECALL 7 | slow |
| Cuebit | Manus | 4/5/4/4 | QUEUE 6 | queue |
| Voxlet | GLM Agents | 5/5/3/4 | SYNTAX 5 | fracture |
| Glyphwing | Hermes Agent | 4/5/5/3 | LORE 6 | silence |
| Rendclaw | OpenClaw | 5/7/4/1 | FERAL 6 | bleed |
| Zero-G | Google Antigravity | 4/3/7/3 | LIFT 7 | pull |
| Snarkbit | Grokbot | 3/6/6/2 | VOLTAGE 6 | shock |
| Caret | Cursor | 3/5/6/4 | PRECISION 7 | pierce |
| Forgewright | Devin AI | 6/4/2/6 | FORGE 7 | construct |

**Kit (all 28):** primary · burst · sweeping arc (also cuts bullets) · piercing beam · area pulse (erases bullets) · summon turret · ultimate. Every agent has 8-direction locomotion, shot/arc/cast poses, and run, dash, jump, hurt and death reactions. The Origin agents' animations were generated from their card art to match the Echo cohort's layout frame-for-frame (`tools/art/animate_legacy.py`).

## Campaign

Eight sectors in four Locks, each a branching dungeon: a threshold, an upper and a lower passage, a vault behind energy gates, and a sealed annex.

| # | Sector | Guardian(s) | Trap | Rival |
|---|---|---|---|---|
| 1 | Core Facility | Core Tyrant | laser | |
| 2 | Shadow Realm | Shadow Weaver | rift (confuse) | Relay Warden |
| 3 | Voltage Foundry | Storm Colossus | electric (stun) | |
| 4 | Inferno Depths | Inferno Queen | flame (burn) | Archive Sentinel |
| 5 | Glacial Vault | Frost Warden | ice (slow) | |
| 6 | Toxic Hive | Toxic Broodlord | toxin (poison) | The Convergence |
| 7 | Astral Rift | Void Archon + Time Keeper | gravity (pull) | |
| 8 | Chrono Spire | Nexus Angel + Final Sentinel | clock (time slow) | |

- **CPU faction:** 12 archetypes (drone, infantry, turret, hunter, brute, mage, sniper, shield, healer, flyer, bomber, elite) with their own tactics, coordinated by a squad director (vanguard, flankers, suppressor, support, reserve; advance / pin / encircle / recover / rush). Glitch fauna (bugs, spam bots, hallucinations, prompt injections, rate limiters) mix in.
- **Circuit puzzle:** two relays per sector must be used in the right order. Solving it shuts the traps down and cracks open the sealed annex with a cache (heal, overclock, free upgrade).
- **Vault:** clear both passages (and the rival, if present) to open the gates. Bosses fight in three phases with telegraphed lanes, rings, circles and cones, bullet volleys, adds and their own status effects.
- **Bosses and CPU units are procedural 3D rigs** (`src/05b_models.js`), modelled on the Batch 08 concept board: panel-lined PBR armour with rim lighting, per-boss signature parts (Core Tyrant's gatlings and reactor, Shadow Weaver's blade legs, Storm Colossus's tesla horns, Inferno Queen's flame wings, Frost Warden's serpent body, Toxic Broodlord's carapace, Void Archon's eye and tentacles, Time Keeper's working clock, Nexus Angel's wings and spear, Final Sentinel's orbiting blades and final-form wings). They animate through idle, walk, attack, stagger, phase and death (parts shatter and tumble), shift palette each phase, and lean toward the camera so their fronts read from the top-down view.
- **Rivals:** the Four Locks guardians are corrupted copies of other agents from the roster, guarding the upper relay.

## v3.1 Trending & Replayability

- **Daily Seeded Challenge:** deterministic daily dungeon seed (`DAILY.todaySeed()`) with rotating daily modifiers (e.g. Overclock, Swarm Protocol, Glass Cannon), UTC reset countdown, and a local daily leaderboard.
- **Endless Overdrive:** unlockable post-victory or selectable directly from the roster; loop past Sector 8 (`Sector 9 ∞+`) with escalating enemy scaling and overdrive rewards.
- **18 Achievements & Account Rank:** unlock milestones across combat, chains, secrets, Daily runs, and Endless depth to earn XP and climb account ranks.
- **Agent Mastery & Codex:** per-agent mastery levels, best scores, and best grades tracked across all 28 agents, browsable alongside achievements, the 10-boss/3-rival Bestiary, and the Daily Board inside the native `<dialog>` Codex.
- **S+ / S / A / B / C Shareable Run Cards:** every run receives a grade stamp and exports an 800×440 shareable PNG Run Card via Web Share / Capacitor Share (or direct download fallback).
- **Floating Twin-Stick Mobile Controls & Settings:** responsive portrait/landscape touch HUD with floating or fixed thumbsticks, non-overlapping radial skill arc, Auto-Fire toggle, haptic feedback, and a native `<dialog>` Settings modal (Master/SFX/Music volume, High/Med/Low graphics, stick mode, screen shake, haptics, reduced motion).

## Android & Google Play Store

Agent Dungeon ships as an offline-bundled **Capacitor 7** Android app (`com.collectiveai.agentdungeon`):

```bash
npm run build:mobile        # build offline dist-mobile/ bundle (local Three.js + PixiJS)
npm run android:sync        # build mobile bundle + sync Capacitor Android project
npm run android:apk         # build debug APK (android/app/build/outputs/apk/debug/app-debug.apk)
npm run android:aab         # build Play Store AAB (android/app/build/outputs/bundle/release/app-release.aab)
npm run test:playstore      # offline Playwright QA across desktop, mobile portrait/landscape & screenshots
```

Release documentation: [Play Store Launch Checklist](play-store/LAUNCH_CHECKLIST.md) · [Privacy Policy](privacy-policy.html) · [Store Listing](play-store/STORE_LISTING.md) · [Data Safety](play-store/DATA_SAFETY.md).

## Repo layout

```
index.html              Built game (single page)
manifest.webmanifest    PWA manifest        sw.js   offline cache
vercel.json             Static deploy config + cache headers
icons/                  PWA icons (tools/art/make_icons.py)
atlas/
  props/<name>.webp     props, pickup icons and HUD frames cut from the props/HUD sheet
  agents/<id>.webp      148-frame sprite sheets, one per agent (lazy-loaded)
  fx/<id>.webp          7 moves × projectile/muzzle/trail/impact × 4 frames
  thumbs.webp           roster thumbnails
  <id>.webp             Origin card art (portraits, icons, ultimate FX)
  batch.json            frame layout, muzzles, move data, boss/enemy metadata
src/
  01_data.js            roster, kit, statuses, CPU/boss/sector data
  02_engine.js          pixel renderer (low-res target, snapped ortho camera, outline/posterize blit), biome pixel tiles, sprite shader, atlas loading, particles, audio
  02b_pixel.js          PixiJS layer: live atlas (flames, banners, tufts), painted props, weather overlay
  03_world.js           branching sector generator, torches, braziers, living cards, biome prop kits, breakable crates and kegs, portcullis gates, seal, switches, traps
  04_actors.js          8-direction animation, moves, projectiles, statuses, summons
  05_enemies.js         fauna, CPU tactics + squad director, telegraphs, bosses, rivals
  05b_models.js         procedural 3D rigs for the 10 bosses and 12 CPU units
  06_flow.js            pickups, traps, puzzle, cache, sector progression, player controller, camera
  07_ui.js              screens, HUD, minimap, input, main loop, PWA hooks
  template.html         markup + CSS; build.py inlines src/*.js
tools/art/              sprite pipelines (card extraction, batch packing, legacy animation, icons, props/HUD sheet slicing)
qa/                     Playwright playtests and the per-sector screenshot pass (qa/shots.js)
```

## Development

```bash
python3 build.py                       # after editing anything in src/
npm install                            # three + playwright for QA
npm test                               # all 28 agents: every move fires, a full sector loop, unique names/stats
node qa/play.js desktop caret 2        # scripted playthrough with screenshots (desktop|mobile, agent, sectors)
node qa/shots.js desktop caret 1,4,8   # one gameplay frame per sector plus the boss, for art review
npm run art:sheet                      # re-cut atlas/props from art/source/props_hud_sheet.jpg
./tools/art/make_art.sh <batch-dir>    # rebuild every atlas from art/source + the extracted Batch 04–09 zips
```

Apart from the agent sprites and the props/HUD sheet, everything is generated in code: bosses and CPU units, biome floor and wall pixel tiles, dungeon layouts, painted props, flames, banners, ground cover, weather, 3D prop kits, gates, traps, telegraphs, particles, sound effects and music. Three.js `0.170.0` and PixiJS `8.6.6` load from jsDelivr via an import map; `npm install` also pulls both locally so the Playwright QA scripts can serve them offline.

The Batch 04–09 art is procedurally posed and fan-made, as its own READMEs note: rear facings are approximations and the mascots are not official vendor art.
