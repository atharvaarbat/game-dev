# ASCII Ronin

A 3D browser game drawn entirely with ASCII characters. No engine, no libraries, no build step.

    npm start     # http://localhost:5173
    npm test      # math, glyphs, culling, physics

The game opens on **The Eighth Name**, a samurai story in ten episodes. Episode 1 is playable; the open maps are one button away.

## Controls

| Key | Action |
| --- | --- |
| E | In the story: do what the prompt says. Space, Enter or a click hurries a line along |
| Hold Enter | Skip a cutscene |
| WASD / arrows | Move (screen-relative) |
| Shift | Run |
| Space | Jump |
| Click / J | Cut (aims at the cursor, or straight ahead in the view from behind). Repeat for a chain of three. Different when running, falling or with the sword sheathed |
| K | Hold to gather strength, let go for a full circle |
| T / G | Thrust / kick |
| Right button / L | Hold to guard. The first moment of it parries |
| Q | Dodge, in the direction you are moving or straight back |
| X | Draw or sheathe the sword |
| 1 - 9 | Bow, sit, pray, lie down, drink, name tags, pick up, talk, hat. Walking ends them |
| Mouse | Look around in the view from behind. Click to capture the mouse, Esc to free it |
| C | Switch between the high view and the view behind the hero |
| F | Switch the picture style: ASCII, painted or plain 3D (also in the map menu) |
| M | Choose a map, or generate a random one |
| E | Outside the story, edit the map: click to place, right-click to remove, Q to turn |
| R | Start or stop the rain or snow |
| N | Sound on or off (volume is in the map menu) |
| V | Plain 3D on and off |
| [ and ] | Glyph size |
| H | Hide the controls hint |

## How a frame is made

1. **Shadow maps**: three for the sun or moon, one inside the other, the smallest sharp enough for fingers, with edges
   that soften with distance; plus cube maps for the four lanterns that matter most to the hero. The static level is
   cached; moving objects are added each frame.
2. **3D scene** (`scene.js`): moon, every lamp in the picture (up to 32), glow in damp air, light through cloth and leaves. Outputs
   linear light, normals, material id and depth, in perspective. `surfaces.js` gives every material its photo texture,
   bumps, roughness and shine, over layouts that follow the shape (tile courses, stone joints, puddles). `finish.js`
   then darkens corners and contacts, adds what water and wet ground mirror, and develops the light into a picture.
   See [Making things look real](docs/making-things-look-real.md). **Plain 3D** shows this picture as it is.
3. **Cells**: each character cell reads 4x6 samples and folds them into 2x3 zones. The glyph
   whose ink best matches those zones, in density and in layout, wins. Sobel over depth and
   normals swaps silhouettes for `| / - \`. This runs twice: a large grid for the world and a
   smaller one for the hero and effects.
4. **Composite**: every screen pixel looks up its glyph and ink color.
   At night glyphs glow on black. In daylight black gaps would be holes in the picture, so the cell is
   filled with the scene's own color and glyphs become texture on it (`paper` in `LOOKS`).

The **painted** style (`src/engine/paint.js`) replaces steps 3 and 4. It turns the same 3D image into
chunky pixels: a Kuwahara filter lays down flat dabs, sunlight is gathered into shafts through the shadow
map, shadows lean to teal and light to warm yellow, and colors are rounded to a small palette that is
dithered only where two steps meet.

**Sunbeams** (`src/engine/beams.js`): a map can list gaps in its canopy (`look.beams`). Each one lights a
patch of ground and shows the slanted column of light above it. A map can also give the painted style
its exact colors (`look.paint`). Forest Mountain uses both, with colors measured from
`references/Forest Mountain.png`.

Glyph density and shape are measured from the actual font at startup. Each material has its own character
set in `src/engine/materials.js`. The glyph grid scrolls with the ground, so characters stick to
the world instead of shimmering when the camera moves.

## Maps

A map is plain data. The format is described at the top of `src/maps/format.js`; this is a complete one:

```js
export default {
  id: 'clearing', name: 'Quiet Clearing', seed: 3, look: 'dawn',
  bounds: { x0: -20, x1: 20, z0: -20, z1: 20 }, start: { x: 0, z: 6 },
  paths: [{ points: [[-20, 5], [0, 6], [20, 4]], width: 2.4 }],
  objects: [{ type: 'house', x: 0, z: 0 }, { type: 'lantern', x: 4, z: 3 }],
  scatter: [{ type: 'tree', count: 20, area: 'edge', kind: ['maple', 'oak'], h: [5, 7] }],
  exits: [{ x: 18, z: 4, turn: 90, to: 'village' }],
};
```

- **Add a map:** put a file in `src/maps/library/` and list it in `src/maps/index.js`.
- **Add an object type:** add an entry to `src/maps/catalog.js`. It then works in maps, scatter rules and the editor.
- **Small ground detail** (fallen leaves, pebbles, wildflowers, ferns, mushrooms) is added to every map by
  `src/maps/litter.js`. `BLOOMS` there sets which flowers go with which look.
- **Shared building pieces** such as rafters, brackets, railings, barrels and boulders are in `src/maps/parts.js`.
- **Add a random theme:** add a recipe to `THEMES` in `src/maps/generate.js`. The same theme and number
  always give the same map, and layouts with an unreachable gate are thrown away.
- **Link straight to a map:** `http://localhost:5173/#village` or `#random-winter-4`.

Maps saved in the editor stay in that browser. "Copy data" gives JSON to paste into a library file.

## Sound

All sounds are real recordings under CC0, except the fight music (`loop-music`), whose licence still has to be confirmed; `sounds/CREDITS.md` lists every source and author.

The game announces what happens (`fx.cue('step', { pos })`) and `src/game/soundscape.js` decides what
that sounds like: which recording, how loud, how deep, from which side. `CUES` in that file is the place
to change or add one. `MOODS` sets the background per map look; a map can override it with
`look: { base: 'night', sound: { crickets: 0 } }`. To add a recording, put `name-1.ogg` in `sounds/` and
list it in `src/game/sounds.js`.

## Characters

`http://localhost:5173/characters.html` shows the whole cast up close: pick someone, turn, zoom, play every move they know, and switch picture style. `#chiyo` at the end links straight to one of them.

- `src/game/figure.js`: shared parts for people. `face({ jaw, nose, scar, ... })` makes a face from a few numbers; also hair, hands, sandals, swords.
- `src/game/samurai.js`: the hero, Akiyama Toma, built from those parts. `src/game/garments.js` is his moving cloth.
- `src/game/moves.js`: every movement as a list of key poses. To add one, add an entry to `MOVES`; the top of the file explains the format.
- `src/game/player.js` picks the move, blends it with walking and solves arms and legs. `player.hit({ from, hard, fatal })` is for enemies: it answers `dodged`, `parried`, `blocked` or `hurt`.
- `src/game/cast/`: everyone else, one file each. `cast/index.js` lists them and explains what a figure is made of. To add someone, write a file and list it there.
- `src/game/wardrobe.js`: clothes, hair and armour that several people wear, with colors passed in.
- The story they belong to is in `docs/story/the-eighth-name.md`.

## The story

`#episode-1` is the title screen, and `#episode-1/boar` starts at a part (`graves`, `shed`, `chase`, `boats`, `square`, `three`, `boar`, `dawn`, `paper`). Progress is kept in the browser.

- `src/game/story/episode1.js`: the episode, as nine short scripts. `setup` puts everyone in place; `run` yields what it waits for. The next episode is another file like it.
- `director.js` runs the scripts, and handles skipping and starting a lost fight again. The rules for writing one are at its top.
- `stage.js`: what a script can use: people, small things, camera shots, dialogue, light, fights.
- `captions.js` cuts speech into readable captions and lists the sounds that are written out. Captions can be turned down in the map menu.
- `docs/story/making-an-episode.md` is the checklist for the next episode.
- `actor.js` walks people along routes. `combat.js` holds health and what enemies do; the numbers for difficulty are at its top.
- `moves.js`: movements only scenes need. `screen.js`: words on screen.
- Its places are in `src/maps/story/`, the townsfolk and hired men in `src/game/cast/townsfolk.js`.
- `tests/episode.test.js` plays the whole episode without a browser, once watching and once skipping.

## Layout

- `src/engine/`: math, meshes, renderer, shaders, glyphs, physics. Knows nothing about the game.
- `src/maps/`: map format, object catalog, terrain, builder, random generator, hand-made maps.
- `plants/`: scanned trees, bushes and grass, see `plants/CREDITS.md`.
- `src/game/`: level loading, editor, map menu, willows, player, props, hangings, weather, camera, effects, main loop.

Good places to tweak: camera constants in `camera.js`, light and colors per mood in `LOOKS`
(`maps/format.js`), movement speeds in `player.js`.
