# Episode 1, "The Man Who Buries Names": design

Approved by the user on 2026-12-23. The story itself is in `docs/story/the-eighth-name.md`; this says how it becomes playable.

**Intent.** A cinematic, episodic samurai game. Episode 1 is the first playable chapter, and it sets up what the other nine reuse.

**Goals**
- The whole episode is playable from the first shovel stroke to Mumei's mask, using the story's own lines.
- Scenes are short scripts (camera, lines, actions), so later episodes only need new scripts, people and places.

**Non-goals.** Voice acting, save slots, other episodes, changes to the existing maps.

**It has failed if** the player gets stuck with no way forward, a cutscene cannot be skipped, or a lost fight means replaying anything but that fight.

## The seven parts

1. **Graves.** Night, rain. Dig a grave, pour sake on seven unmarked stones, drink at the eighth. Title.
2. **Shed.** Toma sleeps. Suzu takes the money, then the tags. Wood knocks on wood.
3. **Chase.** Roofs, market, moored boats, river steps. Too far behind: back to the last checkpoint. The bell rings when he catches her.
4. **Square.** The crier reads the Edict. Suzu reads the tags. Daihachi closes the street.
5. **Three men.** Sheath only. Then the tags land in the mud, the music stops, and he draws.
6. **Daihachi.** His armour turns the blade. Bait the charge, dodge, cut a strap while he recovers. Three straps.
7. **Dawn.** Wash seven tags, say seven names. The road. The paper room.

## Decisions

- One new map (river town) and one small one (paper room). They are reached through the story, not listed as maps.
- New people made in code: three thugs, the crier, townsfolk, the Regent's messenger.
- Text dialogue only. Lines move on by themselves; a key moves them on sooner. Holding Enter skips a cutscene.
- Losing a fight restarts that fight without its cutscene. Progress is remembered per part in the browser.
- Without a map in the address the game opens on the title screen: begin, continue, or explore the maps.
- In the story, E is "interact"; the map editor is off.
- Existing people, moves, sounds and map objects are reused wherever they fit.

## Approaches considered

- **Whole episode in rough form, then polish** (picked): pacing and the risky parts, chase and boss, are proven early.
- Scene by scene at final quality: the final look shows sooner, but the riskiest parts come last.

## Left to the builder

Numbers for speed, damage and timing; map layout; camera shots; how people look within the style of the cast.
