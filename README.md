# Muddy Crew
Browser co-op heavy-machinery sandbox, 1-8 players, voice and chat, desktop and phone. Dig, dam, divert or wall off a real flowing river before the storm reaches the town.

    npm install
    npm run play      # builds, then serves http://localhost:3070

Host a game, then share the code, the link or the QR code. Games set to open are listed on the first screen and need no code. Anyone can join after the game has started.
Friends on the same network use the addresses the server prints. Microphones only work on `localhost` or https, so voice needs the https address; its home-made certificate shows a browser warning the first time.
Playing over the internet needs a host that people can reach, and `STUN` set for voice.
Stop the server with Ctrl+C: every host gets a last save first.
`npm run chaos` lets a random crew loose on whole games for 50 seconds and reports anything that breaks.
`npm test` runs the simulation, machine, tool, storm, townspeople and multiplayer checks (a bit over a minute; the flood tests simulate minutes of water).

## Jobs
The host picks one in the waiting room: free work, storm season, or zombie nights (build by day, hold the town from midnight to dawn, five nights). In zombie nights G swaps tools and weapons, right click aims, R reloads, Y hands over ammunition, F opens the weapon store.

## Saved games
The game saves itself in the host's browser, not on the server. Continue it from the start page on the same computer; friends join with the new code and get their things back. The save is deleted when the zombie nights are won or lost. Clearing the browser's data deletes it too.

## Controls
One hand on the mouse, the other around W A S D. W A S D only drives; every joint has its own two inputs, shown on screen.

| In a machine | Input |
|---|---|
| Turn arm, angle dozer blade | Q / E |
| Lift arm, blade, truck bed | R up / C down |
| Extend arm, ripper | Mouse wheel (or X / Z) |
| Bucket or claw | Left click scoops or closes, right click empties or opens |
| Twist claw | 3 / 4 |
| Bucket follows the mouse | Hold Shift |
| Dig automatically, or brake | Space |
| Turn the backhoe seat | V |

On foot, carrying or building: the see-through copy shows where the thing will land (green fits, red does not). Left click places, the wheel turns it, R tips it over, right click throws, G puts it down, and holding Shift while standing still places freely. R near a pallet opens building supplies: sandbag, plank, post, beam, plywood, steel sheet, concrete block, crate, barrel. Z fills sandbags from the ground, N is hammer and nails, C is cement. The pry bar takes things apart again.

On foot: left click uses the tool, wheel or 1 to 0 and - = [ ] changes it, right click throws dirt or pulls a rope, F gets in, rides along or talks, X hooks a cable, V emotes. Everywhere: B microphone, Enter chat, M map, Tab yard menu. Keys can be changed in Settings. Phones get two sticks and buttons (`?touch` forces them).

- `shared/` machine sizes, joints and arm kinematics used by both sides; `nature.js` holds the strength of every tree and stone (tune cutting times there)
- `server/terrain.js` ground layers and world layout, `water.js` flood solver (own thread), `world.js` machines and bodies, `room.js` storm job and networking (each player only gets terrain, water and moving things near them), `woods.js` trees, cutting, ropes and chains, `build.js` aiming, placing, nails and cement, `npcs.js` townspeople, `jobs.js` their jobs
- `client/` Three.js renderer: `controls.js` levers and keys, `people.js` characters, `town.js` buildings and props, `models.js` machines, `flora.js` plants, `audio.js` synthesised sound, `aim.js` the crosshair, placing ghost and cut marks
  `lobby.js` rooms, `voice.js` browser-to-browser audio, `tools.js` hand tools, `bark.js` cuts, stumps and logs, `touch.js` phone controls, `guide.js` training, `settings.js` quality levels, `progress.js` levels and badges
- `assets-src/` asset download and tree-card scripts; `crew.py` builds the characters: `blender -b -P assets-src/crew.py -- client/public/models/crew.glb lineup.png`. Textures, skies and plants: Poly Haven, CC0
- Env: `PORT` (3070), `MAX_ROOMS` (3), `HTTPS_PORT` (PORT + 373), `HTTPS=0` turns the secure address off, `STUN` (empty)

Worlds live in memory: they are lost when the server stops, or 30 minutes after the last player leaves.
