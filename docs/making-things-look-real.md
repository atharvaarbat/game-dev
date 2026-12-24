# Making things look real

All maps and episodes share one set of surfaces, lights and skies. A new object gets them by picking a material.
Judge the result in **Plain 3D** (map menu, or V), never through a filter.

## Building an object
- Pick the material by what the thing is made of: `mb.paint(MAT.WOOD, color)`. The photo adds the variation;
  the color only says how pale or dark, and which hue. Real colors are dull: pure hues look like plastic.
- `box`, `bar` and `beam` lay wood grain along their longest side by themselves. For other shapes: `mb.along(direction, fn)`.
- Pots, bells and lamps: `mb.turned(profile)` rounds the outline. `mb.hooped(profile)` is a paper lantern.
- Leaves: `mb.card(LEAF.maple, corners, normal)`, one twig per card. `growTree` and `growBush` do it for you.
- Two faces in one plane flicker as soon as their grain differs. `tests/flicker.test.js` finds them.

## Setting up a map
- `look.photo`: 'day', 'dusk' or 'rain'. The photographed sky takes on the color of `look.sky` and turns so that its sun
  stands where `look.dir` says the light comes from. Rain brings its own clouds.
- `look.exposure`: brighter or darker development. Change this before touching the lamps.
- Wet ground, puddles and their reflections follow the weather. Lamps placed near puddles give the best pictures.

## Where it lives
| File | What |
|---|---|
| `src/engine/surfaces.js` | How every material looks, and the light from the sky |
| `src/engine/scene.js` | Light: sun, lamps, shadows, highlights, air |
| `src/engine/finish.js` | Contact shade, reflections, film-like development |
| `src/engine/textures.js` | List of photos and skies |
| `tools/bake-textures.py` | Turns a downloaded photo into a texture |

To add a photo: put it in the table of the bake script, run it, add its name to `PHOTOS`, use `P_NAME` in `surfaces.js`,
and credit it in `textures/CREDITS.md`.

## What it costs
About 23 ms a frame at 1600x1000 on a laptop's built-in graphics, 16 ms at the lower sharpness the game falls back to.
Texture lookups on the ground are the biggest part: `spread()` and `earth()` skip every photo that would not show.
