# Muddy Crew
Browser co-op heavy-machinery sandbox, 1-4 players. Dig, dam, divert or wall off a real flowing river before the storm reaches the town.

    npm install
    npm run play      # builds, then serves http://localhost:3070

Friends on the same network open the "same network" address the server prints and use the same crew code.
`npm test` runs the simulation, machine, storm, townspeople and multiplayer checks (about a minute; the flood tests simulate minutes of water).

## Controls
WASD only drives. Every arm joint is its own lever with its own two keys, shown on screen; hold Alt to click the levers.

| Lever | Keys |
|---|---|
| Turn arm, angle dozer blade | Left / Right (or Q / E) |
| Lift arm, blade, truck bed, compactor vibration | Up / Down |
| Reach out / pull in, ripper | I / K |
| Bucket or claw | J scoop or close, L empty or open |
| Twist claw | U / O |

Hold right mouse and move it: the arm follows the hand, wheel reaches out and in. Space digs automatically (excavator, backhoe) or brakes. V turns the backhoe seat. All keys can be changed in the Yard menu (Tab). Controller: hold the left trigger and both sticks work the arm.

- `shared/` machine sizes, joints and arm kinematics used by both sides
- `server/terrain.js` ground layers and world layout, `water.js` flood solver (own thread), `world.js` machines and bodies, `room.js` storm job and networking (each player only gets terrain, water and moving things near them), `npcs.js` townspeople, `jobs.js` their jobs
- `client/` Three.js renderer: `controls.js` levers and keys, `people.js` characters, `town.js` buildings and props, `models.js` machines, `flora.js` plants, `audio.js` synthesised sound
- `assets-src/` asset download and tree-card scripts; `crew.py` builds the characters: `blender -b -P assets-src/crew.py -- client/public/models/crew.glb lineup.png`. Textures, skies and plants: Poly Haven, CC0
- Env: `PORT` (3070), `MAX_ROOMS` (3)

Worlds live in memory: they are lost when the server stops, or 30 minutes after the last player leaves.
