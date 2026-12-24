# Deterministic side-scroller simulation

Use the same compiled map and simulation in a Node test, CLI playthrough or browser. The simulation has no drawing, input device, storage or wall-clock dependencies.

```js
import { compileWorld } from '@hermretro/hermatic-engine/world'
import { createSimulation, HZ } from '@hermretro/hermatic-engine/simulation'

const sim = createSimulation(compileWorld(world), {
  hour: 8,
  daySeconds: 240,
  movement: { speed: 196, jumpSpeed: 350, gravity: 960, coyoteTime: 0.08 },
  onEvent(event) {
    if (event.type === 'region') console.log(event.from, event.to, event.tick)
  },
})
for (let tick = 0; tick < HZ; tick++) {
  sim.step({ right: true, jump: tick === 10, held: tick >= 10 && tick < 50 })
}
const prompt = sim.action()
if (prompt && !prompt.locked) sim.step({ use: true })
```

## Walking and jumping

Each call to `step(input)` advances exactly 1/120 second. Send `left`, `right`, `down` and `held` continuously, and `jump` and `use` once per press. Use `step({})` for an idle tick. The player's x and y are the center of the feet, positive y runs down, and `dir` is -1 or 1. `ground` is a surface ID or null in flight.

Use increasing x coordinates and join paths at identical endpoints. Surfaces support the feet and allow jumps through from below. At default settings a full held jump rises about 62 pixels and travels about 140 pixels from a running start on level terrain. Test the actual route when tuning movement. Each region clamps horizontal travel to its bounds. Falling below the bottom returns the player to spawn, the latest link destination or the latest activated `checkpoint`, retaining inventory and progress.

The jump buffer lasts 115 ms. `movement.coyoteTime` allows jumping for 80 ms after walking off an edge by default. Set it to zero to require contact. Set `movement.maxSlope` to limit the rise per horizontal pixel of a grounded stride. A value of 1 allows a 45-degree incline. Leave it unset to follow all slopes. Surfaces are one-way contours. Lifts and crates are available through the lower-level physics modules for custom games.

A `solid` [volume](world.md) is a block. It stops the body from the sides, ends a jump at its underside and carries the player on top, where `ground` is the volume ID. The body is 12 pixels wide and 34 tall, so leave at least 36 pixels of headroom under a lintel. Interactions need a surface, so the action prompt stays quiet on a block.

A `water` volume is a pool. The player starts swimming once the feet are more than 5 pixels under its top, and `player.water` holds the volume ID. A resting swimmer floats with the feet `movement.floatDepth` pixels under the surface, 9 by default. Hold `down` to dive at 112 pixels per second and `held` or `jump` to rise. Swimming is about half as fast as walking. A jump within 23 pixels of the surface leaps out high enough to clear a bank level with the water. Surfaces and blocks inside a pool still carry the player, so a bed can be walked along. Static route analysis reads surfaces and links only. Check a route through water or over blocks with a playtest or `game_explore`.

`onEvent` receives `jump`, `land`, `splash`, `respawn` and `region` transitions after the tick completes, plus `hour` for explicit `setHour` calls, `story` with each `command` a [story](story.md) accepts and `ecology` with the `kind` and `id` of each act of care. Region changes include `from` and `to`. Keep callbacks observational so recorded inputs remain reproducible.

## Climbing

A link with a [`via`](world.md#stairs-ladders-and-lifts) between two floors of one region is climbed in place. Hold `up` within reach of its foot or `down` within reach of its head. The player walks the last few pixels to the first step, then climbs until the input ends. On stairs and steps `left` and `right` climb as well, but neither starts a climb. Release to stop, reverse to turn back, and `jump` to leave. A lift carries on until it arrives or is sent back.

While climbing, `player.climb` is `{ link, at }`, with `at` running from 0 at the lower end to 1 at the upper, and `player.ground` is null. `flightsOf(map)` in the world package gives each climb by its link ID, and `pointOn(flight, climb)` where that is. Stairs take 0.7 of the walking pace, a ladder 0.4, and a rope, a vine or a lift 0.35. Hours can pass on the stairs. The only prompt there is that of a person on the same flight or at either end of it. An open conversation holds the player where they are, and a lift with them. Afterwards `up` or `down` sets it off again.

- `sim.climbs()` returns where `up` and `down` lead from here, at most one each: `{ id, from, to, via, input, label, locked, reason }`. A shell shows its hints from this. On a flight both ways are open.
- `sim.climbTo(entityId)` returns the input for the next tick on the way to the entity at the other end, or null once the player stands there or when no open flight leads there from here. A tool needs nothing else to climb.

```js
for (let input; (input = sim.climbTo('landing'));) sim.step(input)
```

## Interactions

An entity offers an action if it has a label, grants, an outgoing link that is not climbed, a behavior, a [rest](authoring.md#a-place-to-rest), or kind `pickup` or `checkpoint`. The player must stand on its surface or one joined directly at an endpoint within its horizontal radius, inclusive, default 16 pixels. Unlocked actions win, then smaller distance, then lexicographically smaller ID. The displayed prompt and `step({ use: true })` share a resolver. Both return an `Action` or null. Inspect `locked` and `reason` before playing success effects. A locked attempt advances time without applying any rewards or travel.

- Every flag in `requires` must be present in `sim.flags`. Conditions apply to the source of a link. The first outgoing destination in world order is the default. A bidirectional link also allows travel back.
- Successful `grants` add flags. A pickup adds the same keys to `sim.inventory`, defaulting to its ID when no grants are listed. Only collected pickups disappear, and those with outgoing routes remain visible. Built-in one-shot rewards and the active checkpoint stop prompting. Custom behaviors and links can continue offering new actions.
- `when` accepts `day` (06:00 through just before 18:00), `night`, `rain` or `low-tide` (tide at most 0.25). Each day has one seeded rain interval of two to eight hours. `rainIntensity` ramps from 0 toward 1 and back at the edges of the interval. Tide rises from 0 at midnight and noon to 1 at 06:00 and 18:00. `environment.darkness` eases from 0 to 1 between 17:00 and 19:00 and back between 05:00 and 07:00, for art and sound that should not switch at six. `sim.setHour(h)` accepts hours in [0, 24), preserves the day and tick, and rounds to a simulation step.
- `sim.stations(bounds, region)` lists the places where a [schedule](story.md#people-with-a-day) has people at work, whether or not they are there, each with the person's `id`, `activity`, `surface`, `x` and `y`. The renderer keeps their tools standing there.
- Use `sim.actors(bounds, region)` for visible entities including their interaction radius. The region defaults to the player's. Give `npc` or `wildlife` a numeric `data.roam` to patrol up to that many pixels either side of the anchor, capped at 128, clipped to the surface and kept from walls and deep water. `data.species` gives `wildlife` a [species](ecology.md#animals), by default `hare`. Patrols walk at a fixed speed, report `dir` as -1 or 1, and pause at the ends. They use world seed, ID and tick, so offscreen activity needs no per-tick updates. Author link endpoints on stationary entities.
- An entity with [states](authoring.md#states) arrives from `sim.actors` with the one that holds now as `entity.state`, and with its `label` already applied. Prompts and behaviors see the same entity. A hidden entity is left out. Each state is one stable object per stationary entity, so a renderer can cache by it. So is a pickup once it is taken, and whatever was mounted on it. Scenery with a `mount.depth` below 1 is never among the actors. `sim.scenery(bounds, region)` returns what its parallax keeps in view.
- A person [bound to a story character](story.md#people-with-a-day) appears in `sim.actors` of whichever region their day has taken them to. Their entity carries the current `surface`, `x`, `y` and `dir`, with `activity`, `walking` while on the way, `working` during a stop at one of their [jobs](story.md#people-with-a-day) and `greeting` when turned to the player. Someone who stops on the way has no `activity` until they walk on, unless it is `carry`. On a flight they carry the same `climb` as the player, on the same path at the same share of their pace. At a piece of [furniture](world.md#furniture) they have a `seat` of `{ on, use, y }`: the entity, how they use it, and the height of the seat, the mattress or the counter. They are absent for the third of a second it takes to pass through a door. `roam` does nothing for them.
- `sim.bark(bounds, region)` returns `{ id, text }` for the one person in view who is saying something in passing, or null. `sim.speaker` is the ID of the entity whose prompt opened the current conversation, or null.
- `meets(condition, context)` is the rule behind states, `when`, dialogue lines and story conditions. Use it in a behavior with `{ flags, items: inventory, ...environment }`. A key the context leaves out does not hold.

The `ecology` of a world, with any passed in the options over it, runs [seasons and habitats](ecology.md) inside the simulation. Its climate sets the weather, which can then also be `snow`, and its care is offered when no entity prompt is in reach. Pass a `story` definition to run [quests and conversations](story.md#connect-a-game) inside the simulation. A behavior can return `story` with a command to run when its action succeeds. While a conversation is open the player stands still, no prompt is offered, and `choose` and `leave` are the only inputs that act.

### Disturbances

`sim.disturbances` lists what the player and the animals have just stirred up in the player's region, oldest first: `{ kind, id?, x, y, tick, dir? }`. Art and sound read it. Nothing needs to clear it.

| `kind`   | When                                                              | Lasts       | At most |
| -------- | ----------------------------------------------------------------- | ----------- | ------- |
| `flush`  | The animal `id` took off from the player, toward `dir`.           | 3 seconds   | 8       |
| `print`  | The player's foot sank into snow or wet ground outdoors.          | 15 seconds  | 24      |
| `ripple` | A swimmer or a splash broke the water, or something landed on it. | 1.5 seconds | 8       |

The oldest of a kind makes way for a new one. The table is empty after a load, a wait, `setHour` or a change of region. It follows from the inputs alone, and it is left out of the save and of the digest of a replay. So are the animals away from their plan, which decide who is in reach to be fed. A replay from the start repeats them, and one that continues from a save starts with everyone back in place.

To advance the calendar during a rest, send `sim.step({ waitHours: 6 })`. Pass 0 through 24 hours. The input advances one ordinary physics tick plus the requested calendar duration. It can be replayed with other inputs. Actions on that tick still use the prompt from before the wait. An action with `rest`, such as a bed offers, passes that many hours when it is used. For a custom climate supply a pure function returning any subset of `weather`, `rainIntensity`, `night` and `tide`. Custom weather names are available to behavior and art hooks. A climate that returns the same `night` at every hour, for a land of endless night or day, holds `darkness` at 1 or 0. One that follows the hour leaves it easing.

```js
const sim = createSimulation(map, {
  climate: ({ day }) => (day % 7 === 0 ? { weather: 'snow', tide: 0 } : {}),
})
```

## Game-specific behavior

Register pure functions keyed by entity kind in `behaviors` or by entity ID in `entityBehaviors`. The ID wins. The resolver may run several times per tick. Return null to hide the action or a description of its effects. `reason` locks it. Authored conditions still apply, and `to` can only select an outgoing connection. `items` add both inventory entries and flags. Keep game code in the consuming project.

```js
const sim = createSimulation(map, {
  behaviors: {
    keeper({ entity, inventory, environment }) {
      if (inventory.has('pass')) return null
      return {
        label: entity.label ?? 'Ask for a pass',
        reason: environment.night ? 'Return in daylight' : undefined,
        items: ['pass'],
      }
    },
  },
})
```

## Persistence

Store `JSON.stringify(sim.save())` with the game's own storage API. Pass the parsed value to `sim.load(data)`. Reload with the same compiled world, movement, behaviors and day length. The versioned snapshot includes the world ID and seed, tick, clock, exact player state with any climb, checkpoint, flags, inventory and the progress of the story and the ecology. Entity states are worked out again from these. An optional `actors` field, `{ paused: { [entityId]: ticks }, speaker?: id }`, records how long each roaming villager has stood still to talk and who is speaking. The villager whose prompt opened a conversation stands still until it ends, then resumes its patrol from where it stopped. Older saves load without it, and without `player.climb`. A player whose stairs a map revision removed or moved to another region drops to the floor below. Where story people are follows from the clock, the story and the seed, so it is not saved. Only someone kept from their plan, by a greeting, a conversation or a change in the story, has an entry in `actors.strays` until they catch up. Terrain and movement stamps let the loader recover from an edited surface or volume or a retuned speed, jump or gravity that invalidates the saved body. The player returns to the saved checkpoint and keeps the clock, inventory and flags. A save that names a checkpoint the map no longer has continues from the world spawn. A malformed or incompatible save throws before modifying live state. Provide `migrateSave(data)` in the simulation options to translate a project’s older format before validation, for example to carry a renamed checkpoint or flag forward. A world ID and seed identify a save family, so change the ID or migrate saves if a map revision breaks compatibility.
