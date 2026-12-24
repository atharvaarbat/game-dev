# Making an episode

What episode 1 taught us, so the next one starts further ahead. An episode is one file like `src/game/story/episode1.js`; add its places to `src/maps/story/` and its people to `src/game/cast/`.

## Order of work

1. Write the beats: what the player does, what changes, one thing to remember. Play carries the story; a scene only does what play cannot.
2. Build the place around the route. The player should have seen where a fight happens before it starts.
3. Script every part rough, then run `node --test tests/episode.test.js` for the new episode (it plays itself, checks every shot and every caption).
4. Watch it in a wide window, a narrow one, and both picture styles.

## Pictures

- No close-ups, of anything. `shot`, `on`, `pair` and `over` step back by themselves until the picture is at least `WIDE` (3.7 m) from top to bottom at its subject, and the test fails on anything closer. The player zooms with the mouse wheel, within limits, in play and in scenes.
- A small thing that matters has to be told in another way: a line, a sound, a look, someone picking it up.
- Two people talking: `pair` first. It fixes the side the camera stays on; every `over` after it keeps to that side.
- Whoever speaks can be seen, or their caption gets an arrow. The test fails if someone stands in front of them.
- One picture that holds the whole action beats three cuts. Cut on an action or a sound.
- Do not fade into play. `play()` flies from the last picture to the player's camera, so end on a picture near the hero.

## People

- `talk('toma', 'suzu')` makes them look at whoever speaks. Set `p.gaze` to anything else worth looking at: a look before a line says more than the line.
- `put(..., { does })` starts someone in the middle of an action. Never let them snap into it on screen.
- Give every line a reason. If a narrator is needed, look for someone who would say it, or a sound.

## Words

- `say` waits; `bark` does not, and is for play. Lines are cut to two rows of 38 characters.
- A sound that matters goes in `SOUNDS` in `captions.js`. Suzu's bell is used for nothing else.

## Fights

- Every attack is announced: wind-up, glint, blow. One attacker at a time.
- Harder means new behaviour or shorter openings, never more health. Split a long fight into steps with a visible change each time.
- Teach through someone in the scene ("The straps!") before the hint at the top.
- A step aside must always be possible: leave room for a run-up.

## Where to go

- `use(label, x, z)` draws the ring on the ground, the pin above it, and an arrow at the edge when it is out of view.

## Where the rules come from

Ghost of Tsushima on lethality and fair difficulty: <https://blog.playstation.com/?p=344024>. Trek to Yomi on staging: <https://blog.playstation.com/2022/05/03/the-cinematic-inspiration-behind-trek-to-yomi/>. Cutscenes into play: <https://80.lv/articles/from-pixel-scenes-to-one-shot-cameras-the-evolution-of-game-cinematics>. Subtitles: <https://www.gamedeveloper.com/audio/how-to-do-subtitles-well-basics-and-good-practices>.

## How places look

Materials, light, sky and reflections are shared by all episodes: see [Making things look real](../making-things-look-real.md).
