# Muddy Crew
Browser co-op heavy-machinery sandbox, 1-4 players. Dig, dam, divert or wall off a real flowing river before the storm reaches the town.

    npm install
    npm run play      # builds, then serves http://localhost:3070

Friends on the same network open the "same network" address the server prints and use the same crew code.
`npm test` runs the simulation, machine, storm and multiplayer checks (about a minute; the flood tests simulate minutes of water).

- `shared/` machine sizes, joints and arm kinematics used by both sides
- `server/terrain.js` ground layers and world layout, `water.js` flood solver (own thread), `world.js` machines and bodies, `room.js` storm job and networking
- `client/` Three.js renderer, code-built models, synthesised sound
- `assets-src/` asset download and tree-card scripts. Textures, skies and plants: Poly Haven, CC0
- Env: `PORT` (3070), `MAX_ROOMS` (3)

Worlds live in memory: they are lost when the server stops, or 30 minutes after the last player leaves.
