# Hermatic CLI

Use the `hermatic` executable installed by npm in a game or run `node tools/cli/main.mjs` from the engine checkout after building. Use `--help` to enumerate commands. Reports use JSON on stdout, failures use stderr and a nonzero exit code.

From a generated game, `npx hermatic inspect` lists regions, the starting entity and counts. Use `npx hermatic inspect tower` for destinations and dependencies, or `npx hermatic query island --x 150 --y 200 --radius 200` for the area around the player.

## Game library

Run `npm run library -- help` in the engine checkout. The [library guide](library.md) covers game creation, registration, running checks across games, managing pins, sharing art and previewing releases.

## A working loop for agents

1. Run `node tools/cli/main.mjs create ../first-light` from the engine checkout. In the new project, run `npm install` once. For copies made without local state, run `node tools/cli/main.mjs link ../first-light` from the engine, then `npm ci` in the game.
2. Run `npx hermatic validate --strict`. Resolve each diagnostic by its JSON path. Omit `--strict` to permit warnings. Try a candidate map with `--world draft.json`. A `story.json` beside the world is checked with it. Add `--config game.mjs` for a game that keeps its story, ecology or art hooks in code. With a story a door may then require a story flag or item, and paths into the story start with `story:` and into the ecology with `ecology:`. An entity offering an undefined story command (`unknown-story-command`) is an error, because the game would refuse to start. The day of every person on the map is walked through as well: [people with a day](story.md#people-with-a-day) lists what it can find. Other warnings cover a character with a schedule and nobody on the map to walk it (`unshown-schedule`), a `roam` on a kind that does not walk or that is not a number from 0 up (`ignored-roam`) or over 128 pixels (`capped-roam`), and a kind that would draw as a gem in a ring of stones (`unknown-kind`), a state that waits for a repair, a season or a weather the game never has (`missing-repair`, `missing-season`, `unknown-weather`), a person of the story who is a thing (`still-actor`) and a job that lights what has no light (`unlit-kind`). Kinds with an artist, an entity artist, a sprite or an entry in the world's `art` count as drawn. `--strict` counts `unknown-kind` and these five only with `--config`, since the game's own code can settle them.
3. Use `npx hermatic explore signal` to search for a replayable route through the locked tower. Search tries up to 256 walking choices and 180,000 simulated ticks. It considers pickups, doors and authored interactions. A failed search is inconclusive, especially for jumps and time gates.
4. Put the returned steps in a JSON array. Add checks for a blocked entrance, a reward and a reload. Run `npx hermatic playtest route.json`. A failure includes a zero-based index, state, visible prompt and offending command.
5. Run `npx hermatic capture dusk.png --route route.json --hour 19 --phone` or `npx hermatic capture shore.png --region island --x 0 --y 0 --panorama`. Captures use an offline browser and require a new filename. The game viewport is 480 × 270, phone 280 × 270 and panorama 1920 × 270. A free camera uses the top left corner, and negative coordinates work as `--x -480` or `--x -.5`. `--region inn --whole` shows all of a region up to 1920 × 1080, such as a house with every floor and its roof. Add `--hours 6,12,18,22` for one labelled grid of the same view at each hour, or `--frames 8 --every 60` for a labelled sheet of 8 frames 60 ticks apart that shows motion. `--every` goes with `--frames`, not `--hours`. The report lists each cell's label, tick and hour. Up to 12 hours or 24 frames fit in a strip.
6. Run `npx hermatic benchmark --seconds 60` for CPU physics and `npx hermatic profile --low` for 180 browser frames with two simulation ticks and a canvas readback per frame. Add `--route route.json` to start profiling after a journey. Compare cold time, median, p95 and cache bytes on the same device. Headless timings do not measure display latency.
7. Run `npx hermatic day` to read [where everyone is](#following-people) through the day, and capture a strip of hours with `--follow` for each of them.
8. Run `npx hermatic analyze` and act on what floats, sinks or hangs from nothing, and on hours when nobody is about. Then look at close captures of the places it named.
9. Run `npx hermatic inspect` for the [animals of the world](#following-animals) and `npx hermatic forecast` for its weather, then capture an hour when they are about and one when it rains.
10. Run `npm run edit` for human adjustments, `npm test` to check the route, then `npm run build` to replace the local web export. The export reports raw and estimated gzip sizes. Use `npx hermatic export portable` for one HTML file, `npx hermatic export pwa` for an installable website or `npx hermatic export webview` for relative assets. No command publishes a game.

## Route format

```json
[
  { "walk": "tower" },
  { "locked": "tower" },
  { "walk": "key" },
  { "use": "key" },
  { "has": "lens" },
  { "walk": "tower" },
  { "use": "tower" },
  { "at": "loft" },
  { "walk": "signal" },
  { "use": "signal" },
  { "reload": true },
  { "has": "lit" }
]
```

Each step has one command. Walk moves on foot to an entity and checks its floor. It takes the stairs, ladders and lifts of the region on the way when the entity is on another floor. `{"climb":"landing"}` goes to the near end of one flight and climbs it to the end you name. Both also start from a flight that an earlier step left the player on. A person [with a day](story.md#people-with-a-day) is met wherever they are in this region at that moment, on the way somewhere or not. If they are elsewhere the step fails and says where. Use requires the named prompt to be available. Locked tries it and expects refusal. After a use opens a [conversation](story.md), `{"choose":"help"}` picks a reply by its choice ID and `{"leave":true}` ends it. At checks a region, has checks a discovery, and reload round-trips a JSON save. Use `{"hour":20}` to set time or `{"wait":120}` for one simulated second. Use `{"rest":3}` to fast-forward the world clock by three hours in one physics tick. One step rests for up to 24 hours. For direct controls use `{"input":["right","jump","held"],"ticks":36}`. Available buttons are left, right, jump, held, up, down and use. Holding up or down climbs a [link with a `via`](world.md#stairs-ladders-and-lifts) between two floors of a region. Jump and use fire on the first tick only. Limits are 4,096 commands and one hour of simulation at 120 Hz.

A route that needs a person should not wait for an hour when a condition will do. Give the schedule an entry that holds while the quest needs them, such as `{ "when": { "quests": { "fleet": "tell" } }, "location": "nets" }`, and the route works at any time.

A game keeps its [story](story.md) in `story.json` beside `world.json`. Every command that runs or checks the game reads it, and `--story draft.json` tries another. For a trusted browser-compatible JavaScript module exporting `simulation` and `art` hooks and optional `story` and `ecology` definitions, pass `--config game.mjs` to simulate, playtest, day, capture, profile and editor commands. Its `story` takes the place of `story.json`, and `--story` that of both. `edit --story draft.json` opens Studio with it. Import the same hooks in the game's own entry point. Web export builds that entry directly, so it takes no `--story`. See [authored data](authoring.md) for creative changes that work without JavaScript.

The [expedition commands](expedition.md) analyze and journey check map structure and simulate playable routes. Use [export native](native.md) after building the engine's Rust player, with --fast for the player that compiles its scripts. Browser exports can take --wasm for the optional Rust traversal module.

## Following people

`npx hermatic day` follows every person of the story through one day and says where they are, what they do and which way they walk. Name one to see only them, and list hours with `--hours 8,17.5`. Add `--route route.json` to see the day after a route, with the quests and flags it leaves behind.

```sh
npx hermatic day maren --hours 8,17.3
npx hermatic capture maren.png --hours 6,9,12,15,18,21 --follow maren
```

```json
{
  "day": 0,
  "people": [
    {
      "id": "maren",
      "name": "Maren",
      "actor": "maren",
      "at": [
        { "hour": 8, "place": "nets", "doing": "mend", "region": "spit", "surface": "dunes", "x": 262 },
        {
          "hour": 17.3,
          "walking": { "from": "hearth", "to": "net-loft-corner", "via": ["boards", "dunes"] },
          "region": "spit",
          "surface": "dunes",
          "x": 425
        }
      ],
      "day": [
        {
          "from": 0,
          "to": 5,
          "place": "bed",
          "doing": "sleep",
          "region": "parlor",
          "surface": "boards",
          "x": 310
        }
      ]
    }
  ]
}
```

- `at` holds one entry for each hour asked for. `day` is the whole day from midnight, stay by stay and walk by walk, to within five minutes of the clock.
- `via` lists the surfaces a walk crosses in order. `outOfSight` marks a moment in a doorway.
- `--follow` keeps a person in the middle of every picture of a strip, in whichever region they are, and puts the place on its label. It takes a character or an entity ID, works for a single capture too, and does not go with a free camera.

## Following animals

`npx hermatic inspect` lists under `wildlife` every animal of the [ecology](ecology.md), and `inspect` with a region, a habitat or the animal itself lists only that part. `query` does so for the habitats within its square.

```sh
npx hermatic inspect hind
npx hermatic capture hind.png --hours 5,9,14,19 --follow hind
npx hermatic capture flush.png --hour 9 --startle hind
```

```json
{
  "animal": {
    "id": "hind",
    "species": "deer",
    "body": "deer",
    "temperament": "shy",
    "call": "deer",
    "home": "oak-glade",
    "year": [
      {
        "season": "spring",
        "habitat": "oak-glade",
        "regions": ["grove"],
        "seen": [[0, 24]],
        "up": [[4, 20]],
        "doing": ["forage", "idle", "walk"]
      }
    ]
  }
}
```

- `year` has one entry for each season. `seen` holds the hours it can be in view, as `[start, end)` ranges that may cross midnight, and `up` those it is awake. `regions` lists every region it shows itself in, such as a house and the step outside for a cat. The survey looks at three days of each season without a player to disturb anything.
- `--follow` takes the ID of an animal as well as a person. The label adds what it is doing. While it hides in its burrow the view holds, and the label says it is out of sight.
- `--startle` runs at an animal and backs off again. The sheet starts with a calm frame, then shows a burst from the moment it flees and two frames of its return. It takes 12 frames 12 ticks apart unless `--frames` (5–24) and `--every` say otherwise, and works with `--hour` and `--route`. If the animal is asleep, hidden or out of reach at that moment, the sheet starts at the next half hour when it can be startled, and `hour` of each cell tells which. Nothing is written for one that takes no fright all day.

## Weather ahead

`npx hermatic forecast` lists every spell of rain and snow over the next seven days, exactly as the game will have them, and when each comes `next`. Start later with `--day 21`, look further with `--days 14`, up to 60, and add `--hours 6,18` for the temperature, wind, wetness and snow cover at those hours of each day.

```json
{
  "days": [
    {
      "day": 0,
      "season": "spring",
      "temperature": [5, 13],
      "spells": [{ "weather": "rain", "from": 18, "to": 24, "strength": 0.66 }]
    }
  ],
  "next": { "rain": { "day": 0, "hour": 18 }, "snow": { "day": 22, "hour": 0 } }
}
```

`temperature` gives the cold and the warm end of the day in °C. A game without an ecology has no seasons, so it lists only the spells. Pass `--config` for a game with a climate of its own. To see a shower, use its hours with `capture --hour` after a route that waits for the day.

## Reading analyze

`npx hermatic analyze` judges what a player would see. Every finding below has a `message` that names the object, where it is and the smallest change that fixes it. They are hints. None of them fails `validate --strict`. An entity with `states` is judged in every look it can take, and so is whatever holds its mount.

| Finding                  | What it means                                                                                                                                                                                                                                                                 |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `floating-object`        | The base hangs past the end of its surface, or a [mount](authoring.md) has nothing to hold it: a wall lantern with no wall behind it, a chain with no beam, branch or roof above it, a lift with nothing underneath. The renderer then draws a post of its own.               |
| `floating-deck`          | A `deck` or `stone` surface joins no bank, block or side of its region, directly or through the decks it meets, and has nothing within 160 px below it for a post to stand on. Water holds nothing up, but its bed does.                                                      |
| `floating-solid`         | A solid volume has nothing under it, over it or beside it that could hold it. A pillar or a chain reaches 160 px.                                                                                                                                                             |
| `steep-footing`          | The ground rises or falls more than 16 px across the base, so part of the object sinks or hangs. `cut` is the rise and `fill` the drop.                                                                                                                                       |
| `buried-object`          | The object stands inside the earth of a ground surface above it, or inside a solid volume.                                                                                                                                                                                    |
| `unreturning-link`       | The door you arrive at leads back somewhere other than where you came from.                                                                                                                                                                                                   |
| `same-side-link`         | A link between outdoor regions leaves by one edge and arrives at the same edge.                                                                                                                                                                                               |
| `crowded-doorways`       | Two linked doors stand so close that their prompts compete.                                                                                                                                                                                                                   |
| `empty-hour`             | An outdoor region with two or more houses, taverns or stalls has nobody to meet for more than half of the hours from 7:00 to 21:00. `hours` lists them. Someone who stays put counts as always there.                                                                         |
| `crowd`                  | More people come to one spot at the same hours than fit beside each other, so they stand inside one another.                                                                                                                                                                  |
| `spot-in-furniture`      | Someone stands inside a table, a crate or another waist-high piece that their activity does not use. The message names the nearest free x.                                                                                                                                    |
| `never-met`              | A person is asleep, or somewhere the player cannot reach, at every hour.                                                                                                                                                                                                      |
| `quest-hours`            | A step of a quest needs a person only at hours when they are asleep or out of reach. `quest`, `stage` and `command` name the step.                                                                                                                                            |
| `habitat-without-cover`  | Animals on foot live on open ground, with no tree, rock, building or burrow to come from or hide behind. Flowers and bushes are enough for a hare. A cat has its house and a frog its water.                                                                                  |
| `perch-out-of-reach`     | A bird is given a perch in a region where it never lives, or one more than 480 px from its habitat. It also names an owl or a songbird with no perches and nothing to land on within 220 px.                                                                                  |
| `crowded-habitat`        | The animals on foot of one season need more ground than their habitat has, so they cannot keep apart.                                                                                                                                                                         |
| `silent-region`          | Nothing lives in an outdoor region at any hour of the year.                                                                                                                                                                                                                   |
| `ladder-first`           | More than half of the links are called ladders, and there are at least two. Join places with stairs, a door, steps or a slope. A ladder belongs in a treehouse, a ship, a mine, a barn loft or a silo, and links whose IDs, labels or regions name such a place do not count. |
| `stairs-would-fit`       | A link climbed by `ladder` has the free floor for a flight of stairs at both ends. The message gives the places for the first and the top step.                                                                                                                               |
| `furniture-overlap`      | Two pieces of furniture fill the same space. Seats may stand under a table or at a counter, and anything may stand on a rug.                                                                                                                                                  |
| `blocked-door`           | Furniture stands across a doorway.                                                                                                                                                                                                                                            |
| `blocked-stairs`         | Furniture, a lamp or a door stands on a flight, or in the opening of the floor that it comes up through. What is fixed to the wall behind the stairs does not count.                                                                                                          |
| `crossed-stairs`         | A flight runs through another one, starts in the opening of another one, or passes a floor that has no opening for it.                                                                                                                                                        |
| `hearth-off-chimney`     | The nearest fire to the `chimney` of a room burns 24 px or more from it, so its smoke has no way up.                                                                                                                                                                          |
| `floor-without-walls`    | A floor of a region with a `room` is not level, so the building has no walls around it.                                                                                                                                                                                       |
| `off-the-floor`          | A piece that belongs on the floor has a mount that lifts it.                                                                                                                                                                                                                  |
| `wall-item-without-wall` | A picture, a shelf, a window or something for the ceiling has no wall behind it: it hangs out of doors, on bare rock, in a cellar, past the end of the wall or above it. A window over the chimney and a skylight with no roof over it count too.                             |
| `room-without-light`     | A floor of a region with a `room` has no lamp, lantern or fire on it. The plain wall of other interiors has lamps of its own.                                                                                                                                                 |
| `room-without-exit`      | No link leads out of an interior.                                                                                                                                                                                                                                             |
| `interior-mismatch`      | A `room` that its building could not hold: more floors than the front shows, a floor too long for it, walls of another material, such as brick inside a boat, or a room behind a tree with no way in. A cellar does not count as a floor.                                     |

## Shaping the ground

A surface of two or three points draws as a ramp. `shape` rewrites one surface as natural ground and prints the result without saving. Add `--save` to write the points to the world file.

```sh
npx hermatic shape shore --profile rolling --amplitude 12 --wavelength 200 --seed 4
npx hermatic shape shore --profile rolling --amplitude 12 --wavelength 200 --seed 4 --save
```

| Profile      | Ground                                                                             | Default amplitude and wavelength |
| ------------ | ---------------------------------------------------------------------------------- | -------------------------------- |
| `rolling`    | Soft hills and hollows of different sizes. The usual choice for meadows and woods. | 14, 220                          |
| `dune`       | A long climb to a crest, then a short slip face.                                   | 22, 260                          |
| `terrace`    | Level treads with a short riser between them, like steps cut into a hill.          | 24, 200                          |
| `cliff-edge` | A level top that breaks off to level ground below, then a climb to the next top.   | 28, 360                          |

- `--amplitude` is the height in pixels above and below the line between fixed points, from 1 to 160. `--wavelength` is the length of one rise and fall, from 32 to 4000. `--seed` picks one of many shapes and defaults to the world's seed. The same settings always give the same points.
- Both ends stay exactly where they are, so seams with neighbors hold. The ground under a building, a wide object or a linked entrance becomes a level shelf at its present height. Small things such as a rock, a sign or a fence go with the slope. Two shelves too close for a slope between them become one, at the height of a building you can enter or else of the wider thing, and `moved-ground` in `findings` names whatever that raised or sank. Where a deck or a block meets the surface, or a pool lies in it, the original ground stays. `kept` lists these stretches and what each one holds.
- Flights of steps cut into the surface stay as they are and are listed in `kept` under the surface's own ID. A `deck` or a `stone` walk is built level, so `shape` refuses it.
- Apart from those steps, no slope passes 2, or the game's own `movement.maxSlope` when you pass `--config`. `steepest` reports the result, and `findings` lists anything on the surface that would now float, sink or be buried.
- A deck is refused, because it is built level. Shape the banks at its ends.
- Shape the ground before placing small things, then capture it with `--panorama`. New points change the terrain stamp, so a save made on the old ground resumes at its checkpoint when its footing is gone.

## Furnishing a room

`furnish` fills an interior with furniture for a purpose and prints the result without saving. Add `--save` to write it to the world file.

```sh
npx hermatic furnish kitchen --purpose kitchen
npx hermatic furnish inn --purpose tavern --density full --seed 4 --save
npx hermatic furnish inn --surface attic --purpose storeroom --save
```

The purposes are `home`, `tavern`, `shop`, `workshop`, `kitchen`, `bedroom`, `study`, `storeroom`, `chapel` and `ship-cabin`. Each knows what belongs together: chairs draw up to a table under its lantern, a hearth has a rug and a seat beside it, a bed has a light within reach, a counter faces away from the door with a shelf behind it. A building with several floors is furnished as one. The purpose is for the lowest, and the floors above follow it, with bedrooms over a tavern and stores over a workshop. A cellar under them holds stores. Name one floor with `--surface` to give it a purpose of its own.

- Doors, stairs and the openings they come up through stay clear, with room to pass. So does everything you placed yourself, which also counts toward what the room needs.
- Windows, shelves and pictures need a wall to hang on, so only a region with a [`room`](world.md#rooms) gets them. A cave gets none, and the floor of a cellar gets neither windows nor pictures. The fire goes under the room's `chimney` when it has one, and a floor with a hearth gets no stove as well.
- `--density` is `sparse`, `lived-in` (the usual) or `full`. `--seed` picks one of many arrangements and defaults to the world's seed. The same settings always give the same room. `noRoomFor` lists what a floor was too short for, and `hint` says how much each takes and where the clear floor is with the rest in place.
- The result is plain entities with IDs such as `boards/chair-2`, after the surface they stand on. Another run replaces the pieces of the earlier one and nothing else. A piece stays once the game uses it: when it has a label, a grant or a link, when it holds something of yours, or when the story or the ecology names it, as the anchor of a habitat, a perch or a burrow. An ecology given in code counts with `--config`. `removed` and `kept` list both.
- `findings` lists what [`analyze`](#reading-analyze) would say about the room, or only about the floor you named with `--surface`.

Set the `room`, the floors and the stairs first, then furnish, then look at the building with [`capture --region ID --whole`](#a-working-loop-for-agents) and at each floor up close. Give each person's bed or chair to the [story](story.md#people-with-a-day) as the `spot` of a location, and they will use it.

Pass `--streaming` to `hermatic export web` for [startup and deferred file sizes](web-streaming.md) in the returned `stats`. Put scene imports behind functions to defer their downloads.
