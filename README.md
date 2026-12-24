# First Light

A duck hunting game for the browser and the phone. No build step, no dependencies.

## Run it

```bash
node server.js
```

Open http://localhost:8080. On a phone on the same wifi, open `http://<this computer's IP>:8080`, then Share > Add to Home Screen.

The solo story also works from any static file host. Rooms ("Hunt with friends") need `server.js` running somewhere your friends can reach.

## Controls

| | Phone (landscape) | Computer |
|---|---|---|
| Aim | Drag anywhere, or tap to put the bead there | Mouse |
| Shoot | FIRE | Click |
| Hail / feed / whistle | Buttons | Q / W / E |
| Jerk string | JERK | Space |
| Reload early | Tap the shells | R |
| Pick up birds (no dog) | PICK UP | F |

## Where things live

- `js/data.js`: species, points, limits, regions, spots, unlocks, challenges. All tuning is here.
- `js/sim.js`: the hunt itself. No drawing; takes inputs and returns plain views, so the host's browser can run it for a room.
- `js/render.js`: canvas drawing. `js/audio.js`: synthesized sound. `js/save.js`: progress in localStorage.
- `js/main.js`: screens, controls, game loop, room lobby. `js/net.js` + `server.js`: room relay.

Add `?unlockall` to the address to try all the gear without saving.

## Design calls made so far

- Story starts in Texas. Louisiana, Arkansas, Kansas and North Dakota open at 5, 12, 20 and 30 birds. Canada and Mexico need the dog and the boat.
- Points: greenhead 100, hen mallard 50, pintail drake 90, canvasback 80, wood duck 50, teal/gadwall/wigeon 15 to 20, coots and little divers 1, leg band +250.
- Six ducks a hunt. Species limits (4 mallards with 2 hens, 1 pintail, 2 canvasbacks, 3 wood ducks) cost 100 if you go over.
- Co-op: unlocks stay with each player, and the blind uses the best gear anyone brought.
- Calling help is on: the FEED button glows when the birds are showing tail feathers.

Still open: mentor character, final location list, how much aim assist.

## Look

A look pass in `js/render.js`, all plain canvas 2D with textures built once at startup:
grain and water-surface noise, soft contact shadows, mirrored reflections of the far bank,
decoys and sitting birds, a glitter path under the sun, rim light and backlit wings on birds,
dawn mist, additive bloom on the sun and muzzle flash, and a warm grade with a vignette.
The grade, vignette and grain are in `post()`; delete that call to compare before and after.
