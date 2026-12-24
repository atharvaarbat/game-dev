# Making things look real

All maps and episodes share one set of surfaces, lights and skies. A new object gets them by picking a material.
Judge the result in **Plain 3D** (map menu, or V), never through a filter.

## Building an object
- Pick the material by what the thing is made of: `mb.paint(MAT.WOOD, color)`. The photo adds the variation;
  the color only says how pale or dark, and which hue. Real colors are dull: pure hues look like plastic.
- `box`, `bar` and `beam` lay wood grain along their longest side by themselves. For other shapes: `mb.along(direction, fn)`.
- Pots, bells and lamps: `mb.turned(profile)` rounds the outline. `mb.hooped(profile)` is a paper lantern.
- Leaves made by hand: `mb.card(LEAF.maple, corners, normal)`, one twig per card. Only willows and bamboo still are.
- Two faces in one plane flicker as soon as their grain differs. `tests/flicker.test.js` finds them.

## Making it solid
- `k.solid` draws a box and makes it solid. For everything else add the solid shape yourself: `k.block` (box), `k.post` (round),
  `k.rail(from, to, y0, y1, thick)` (along a line). Cover what is seen, decorations too: shelves, rails, sacks, shafts.
- Tops up to 36 cm above his feet are stepped onto. Things lower than his head, such as awnings, need a solid shape as well.
- `tests/solid.test.js` sends a walker all round every object and says where he can get into it. Plants, soil, water and cloth
  that sways are soft on purpose.
- People in scenes follow their routes blindly: `tests/episode.test.js` checks that no route leads through a thing or a person.

## Many of one thing
- Hundreds of copies go through `world.scatters` (`src/maps/cover.js`): model it a few times, list the places, and
  `Renderer.scatter` draws them as instances, plainer from afar and not at all when out of view. Stones, sticks and
  fallen leaves work this way.
- Branches, roots and ropes: `mb.sweep(points, radii)`, one skin without elbows. Boxes of wood and stone get worn edges by themselves.
- Fire: `mb.paint(MAT.FIRE, color)` then `mb.flame(width, height)`.

## Trees, bushes and grass
- They are scanned models from Poly Haven. A map only lists places: `src/maps/vegetation.js` decides which plant grows where, and
  objects add their own with `k.plant`. `look.hills` picks the trees on the hills, or `false` for none. `look.plants` tints them all.
- Each has three versions: full, plain, and a picture on two crossed cards. `KINDS` in `src/engine/plants.js` says how far each
  reaches and how much it sways. Shorter reaches are the first thing to try when a map is slow.
- Wind moves the plants. Feet do not: bending grass underfoot was tried and taken out again.
- From one distance to the next a plant dissolves into its lighter model grain by grain. It never shrinks or grows, which looked like trees flipping.
- To add one: download it as glTF at 1k, add it to `tools/bake-plants.mjs`, run its job and then `merge`, name it in
  `vegetation.js`, and credit it in `plants/CREDITS.md`. `tests/plants.test.js` checks weight, trunks and places.
- In a vertex shader, read shadow maps with `texture()`, never `textureLod()`: Direct3D refuses it, and the browser then turns
  off the page's graphics altogether.
- `tests/episode.test.js` also checks that no plant hides what a shot is about.

## Setting up a map
- `look.photo`: 'day', 'dusk' or 'rain'. The photographed sky takes on the color of `look.sky` and turns so that its sun
  stands where `look.dir` says the light comes from. Rain brings its own clouds.
- `look.exposure`: brighter or darker development. Change this before touching the lamps.
- `look.bloom` (0.16) is how strong the glow round bright things is, `look.bloomFrom` (1.0) how bright a thing must be to glow.
- Rivers flow along the order of their points. `still: true` makes a lake.
- Wet ground, puddles and their reflections follow the weather. Lamps placed near puddles give the best pictures.

## Where it lives
| File | What |
|---|---|
| `src/engine/surfaces.js` | How every material looks, and the light from the sky |
| `src/engine/scene.js` | Light: sun, lamps, shadows, highlights, air |
| `src/engine/finish.js` | Contact shade, reflections, film-like development |
| `src/engine/bloom.js` | The glow round lamps, fire and the sun |
| `src/engine/water.js` | Ponds and rivers: bent light, depth, mirror, foam, rain rings |
| `src/engine/plants.js` | Drawing plants |
| `src/engine/lamp-tiles.js` | Which lamps are in the picture (all of them, up to 32), and which part of it each one lights |
| `src/maps/vegetation.js` | What grows where |
| `src/engine/textures.js` | List of photos and skies |
| `tools/bake-textures.py` | Turns a downloaded photo into a texture |

To add a photo: put it in the table of the bake script, run it, add its name to `PHOTOS`, use `P_NAME` in `surfaces.js`,
and credit it in `textures/CREDITS.md`.

## What it costs
Measured in Plain 3D on a laptop, camera down in the grass: 30 to 37 ms a frame at 1600x1000, 21 to 25 ms at the lower
sharpness the game falls back to by itself, and 15 to 21 ms in a window of 580x960 (10 to 16 ms in the painted style).
In the deepest grass, plants are about 10 ms of the large picture. A blade's lamp light and shadow are worked out at its
corners, not at every pixel. A depth pass before the plants was tried and did not pay.
Texture lookups on the ground are the biggest part: `spread()` and `earth()` skip every photo that would not show.
