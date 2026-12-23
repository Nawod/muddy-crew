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

## v0.2 (2026-12-23)
- User feedback: arms were not controllable enough. Levers are now data (`client/controls.js`): one joint, one key pair; looking around never moves a machine.
- Characters are deliberately funny, not realistic: bean bodies, big hats and noses, rubber-hose limbs. They tumble when hit and get up.
- New machines: backhoe loader, log grabber, compactor; the dozer got blade angle and a ripper.
- 14 townspeople walk, chat, dodge machines and run for the hill in a storm. Five hand out jobs, paid in sandbags. Job progress is measured from the world, so any method counts.
- Optimising: full-detail ground only within 215 m, moving things within 170 m; the client draws only what is in view, far trees become cards, resolution follows the frame rate.

## v0.3 (2026-12-23)
- User feedback: keys were too far apart. Everything in normal play is now on the mouse or next to W A S D.
- Ten hand-tool slots, impacts that dent, smash and knock over, blasting, riding along on machines.
- Rooms of up to 8: host options, open games without a code, joining late, kick, reconnect to the same spot. Voice goes browser to browser; the server only introduces them.
- Phones: own controls, simpler ground shading, half-size textures, shorter view distance.
- Network: only ground that changed visibly is sent, and players who fall behind skip updates instead of building up delay.
- Townspeople tell a wall from a slope and walk around what blocks them; the refuge has a real path up (the old climb was about 60 degrees, so some never arrived).

## v0.4 (2026-12-23)
- User feedback: work must show real progress. Four tree species and three kinds of stone, each with its own hardness; time to cut follows species and trunk width (axe: about 2 s for a thin birch, 28 s for a big oak).
- Cuts are real: the server stores height, direction, depth and tool of each cut, the client removes that wedge from the trunk. The tree falls away from the deepest cut. Stumps stay until dug, levered or pulled out.
- Trees are solid. Force times height is compared with what the roots and the remaining trunk can hold, so a machine must reach high, notch first, or be heavy. The same rule serves arms, blades, ropes and blasting.
- Rope (people), chain and winch cable differ in strength; the rope snaps where the chain holds. One person cannot pull a pine down, five can.
- Digging by hand has stages: firm ground is loosened first, then lifted, then thrown. Solid rock comes off in layers (pickaxe, rock breaker, new rock hammer machine, blasting), and the rubble can be scooped, so a whole hill can go.
- New tools: crosscut saw (much faster with two), pry bar, rope, chain.

## v0.5 (2026-12-23)
- User feedback: the phone version lagged and looked blurry; aim mark, placing with a preview, sandbag dams, building with nails and cement, machines that get stuck and can be towed.
- Aiming: the client sends its view ray, the server alone decides what is aimed at and sends back one small answer per player. The ghost is that answer, so what you see is what you get. Pieces line up with their neighbours; if the nearest place is taken the next free one is offered.
- Building: a nail or mortar link joins two bodies and is judged by the load on it. Nails hold at once, cement gains strength as it sets. At most 320 supplied pieces per world.
- Water leaks through each kind of thing by its own amount: sandbags barely, crates a lot, cemented joints not at all.
- Mud: wet loose soil lets wheels sink; past a point they only spin. Towing, digging or planks get the machine out.
- Speed: the phone's processor was the slow part, not its graphics chip. Machine paint is one shared material (colour, roughness and dirt on the vertices), loose props are drawn per kind, hidden things are not updated. The old quality control lowered sharpness even when that did not help; it now checks, and draws fewer things instead.
- Phone picture: smoothed edges, full-size ground textures, sharper starting size; the ground shader only looks up the kinds of ground that show.

## v0.6 (2026-12-23)
- User request: zombie nights as another job, ammunition that runs out and can be shared, a new host when the host leaves, and saved games that live on a player's computer.
- Zombie nights: five nights. The dead come at midnight (0.85 of the day) until dawn, about three minutes, from 1 to 4 sides that are announced in the morning. Townspeople gather at the square at dusk. Bitten crew have 25 s to use a cure, townspeople 12 s; then they turn and can only bite. Lost when the whole crew or the whole town has turned. A cure works on anyone who has turned, friend or neighbour.
- Defences are not a special system. One flow map around the town (`server/flow.js`) treats built things as slow, not solid: the dead use a gap if there is one, otherwise they work on the cheapest spot. Under about a metre they climb. Every link adds to how much a piece can take, so cemented blocks last longest.
- Weapons (`shared/weapons.js`, `server/arms.js`): the server alone decides hits. Two big guns at most, a limited store in green boxes, topped up each morning. Shots and blasts do not hurt friends for good.
- Saving (`server/save.js`): the server packs the game into one small gzip file and sends it to the host's browser (IndexedDB) every 45 s and at each night change. Nothing stays on the server. The file comes back from a stranger's computer, so every number is checked and every list has a limit. Player tokens are stored as hashes.
- Host leaves: the next player in line becomes host, in the lobby and in play, and gets the save from then on. The previous host keeps an older copy they can delete.
- An event may never overwrite the message type: the fire of a firebomb was sent with its seconds in `t` and never shown.
- Fixed: a dam that was removed went on holding water; a machine smashing something could close the room.

## v0.6.1 (2026-12-23)
- Fixed: a fire was sent wrongly to somebody joining while it burned; the reload bar stuck after changing weapon; the night never ended after a lost game; "Start over" remembered bites of players who were away.
- Stopping the server gives every host a last save. Starting it twice says so plainly.
- Balance: the host sets how many zombies come; dawn puts a cure in the store for everyone who turned; a one-minute warning before midnight; after the last throwable the hands go to a loaded gun.
- Camera: stops at shops, the chapel, barns and the well, and at trees and built things once they have hidden the player for a moment. People standing in the lens are not drawn.
- `scripts/chaos.mjs` plays whole rooms at random (all messages, zombies, saves, leaving and rejoining).
