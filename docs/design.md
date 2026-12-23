# Muddy Crew - design (2026-12-23)

**Intent.** Browser co-op (1-4) heavy-machinery sandbox. Satisfying digging plus co-op chaos.
One open valley hosts many jobs. Job 1: stop the flooding river reaching the town. Later: deliveries, roads, etc.

**Decided with the user.** Neutral mountain setting (no country theme). Full freedom: any solution counts, the
game only measures where the water goes. Real physics. Near-realistic look, real machine shapes. Web based.

**Approach.** Three.js client + Rapier (WASM) + Node authoritative server. Rejected: Cocos (diggable ground and
headless shared physics are harder), peer hosting (host lag, game ends when host leaves).

**Rules of the simulation**
- Ground: 512 x 512 m, 0.5 m cells, three layers (bedrock, firm soil, loose soil). Dug volume = carried = dumped.
- Loose soil slumps at its angle of repose; rolling over it firms it up. Firm cuts stand steep, then crumble.
- Water: local-inertial shallow water (the method used in real flood models) on the same cells as the ground.
- Fast water erodes loose soil quickly, firm soil slowly, bedrock never. Rocks and logs block water but leak.
- Machines: mass, suspension, tyre grip by surface, tipping from load and reach.

**Limits (v0.1).** No tunnels/overhangs, no breaking waves. Desktop first. Models are code-built; Blender models
and scanned/generated textures follow once the feel is approved.

**Scenario.** Crew calls the storm when ready; river rises to a peak, then falls. Score = homes kept dry.
The world is never reset by the job, so free play continues.
