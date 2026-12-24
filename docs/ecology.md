# Seasons and habitats

An ecology gives a world seasons, weather, plants that flower and fruit, animals that live by the hour and migrate, and habitats the player can restore. Write it in `world.json` and the simulation runs it: the climate sets the weather, nearby care becomes a prompt, and progress is saved with the rest.

```json
"species": {
  "silver-fox": { "body": "fox", "size": 1.2, "palette": { "coat": "#9aa3b5" }, "temperament": "curious" }
},
"ecology": {
  "seasonDays": 5,
  "habitats": [
    { "id": "pool", "degraded": true, "flora": [{ "id": "bush", "species": "bramble", "fruit": "spring" }] },
    { "id": "den" },
    { "id": "stove-corner" }
  ],
  "fauna": [
    { "id": "pip", "species": "hare", "home": "pool", "migration": { "winter": "den" }, "burrow": "warren" },
    { "id": "ash", "species": "silver-fox", "home": "den" },
    { "id": "gil", "species": "gull", "home": "pool", "perches": ["cottage", "post"] },
    { "id": "tabby", "species": "cat", "home": "stove-corner" }
  ]
}
```

The same options can come from code, as `ecology` in the options of `mount`, `projectOptions` or `createSimulation`, or as an export of the module given to `--config`. Where both give a field, such as `fauna`, the one from code replaces the whole field of the world. `ecologyOf(world, options)` returns the two together.

```js
import { mount } from '@hermretro/hermatic-engine/shell'
import world from './world.json'

mount(document.querySelector('main'), world, {
  onAction(action, shell) {
    if (action.ecology === 'harvest') shell.say('A handful of berries.')
  },
})
```

- Anchor each habitat to a world entity of kind `habitat`, which draws nothing itself. The [renderer](art.md#seasons-and-wildlife) draws the snow, plants, animals and tracks, and takes your own art by species.
- When no entity prompt is in reach, the nearest care is offered as `Restore`, `Pick` or `Feed`. The used action carries `ecology` with the kind and the ID of the habitat, plant or animal, and an `ecology` event follows. Rewards are the game's to give, in `onAction`.
- `sim.ecology.sample(bounds, region)` returns the scene described below. A `climate` option of your own still overrides the weather.
- The simulation save holds the ecology's snapshot in `ecology`. A save from before the game had an ecology leaves every habitat as authored.
- `validateAuthored` checks every name in the ecology of a world. The [codes](authoring.md#animals) say what to correct. `validateEcology(world, options, path)` checks options given in code.

## Animals

An animal names a species: one of the bodies below, or an entry of the world's `species`. Any other name is drawn as a hare, unless the game brings art of its own for it.

| Body       | Up          | Temperament | Keeps to                                                 |
| ---------- | ----------- | ----------- | -------------------------------------------------------- |
| `fox`      | 04:00–22:00 | curious     | The open ground of its habitat.                          |
| `frog`     | 16:00–10:00 | shy         | The bank, and the water beside it when there is any.     |
| `owl`      | 18:00–06:00 | settled     | Its perches, and the ground now and then.                |
| `gull`     | 05:00–20:00 | settled     | Its perches, the water and the ground. It minds no rain. |
| `songbird` | 05:00–19:00 | shy         | Its perches and the ground beside the plants.            |
| `hare`     | 06:00–18:00 | shy         | The open ground of its habitat.                          |
| `deer`     | 04:00–21:00 | shy         | The open ground of its habitat.                          |
| `cat`      | 06:00–22:00 | curious     | The house, and its doorstep in dry weather.              |

A species takes whatever it leaves out from its `body`:

- `size` scales it from 0.75 to 1.5.
- `palette` colors its `coat`, `shade`, `light`, `belly` and `mark` with six-digit RGB hex.
- `hours` is `[start, end]` in whole hours, start included and end excluded. A smaller end crosses midnight. The animal is up for exactly these hours, and a bird is back on its roost as they end.
- `temperament` is `shy`, `curious` or `settled`. See [below](#near-the-player).
- `call` names the sound it makes, by default that of its body: one of the eight bodies, or `none` for silence. Any other name is silent too and reported as `unknown-call`.

An animal can also have:

- `migration`, with the habitat it moves to by season. A cat with a house stays there.
- `nocturnal`, which has it up from 18:00 to 06:00, or only outside those hours with `false`, whatever its species does.
- `perches`, the entities a bird lands on, such as a house, a tree, a fence, a rock or a mooring post. Without them it uses up to eight things within 220 pixels of its habitat. It stands on the drawn top of the thing, or on the shoulders of a wide crown, never on a chimney, and one with no top that keeps still is reported as `unfit-perch`.
- `burrow`, an entity where it sleeps out of sight and runs to for cover, such as a rock, a stump or a hollow tree. An animal on foot needs it on open ground within its habitat. A bird sleeps in it and does without it while it is up.

**A cat belongs to a home.** Anchor its habitat indoors, by the hearth for example. From there it finds the places it can walk to: beds, the warm side of a fire, a windowsill up to 44 pixels from the floor and the step outside the door. It sleeps by the fire or on something soft at night, sits out on the doorstep in the day, and stays in when rain is due before it would be back. It takes stairs and doors like people do, but nobody lets it through one with `requires` or `when`. A cat whose habitat is outdoors has no house, so it lives in the open like a fox, and validation says so with `cat-outdoors`.

Where an animal is follows from the seed, the day, the hour, the season, the weather and its habitat, so the same hour always shows the same scene. In rain an owl or a songbird stays on its perch, an animal with a burrow stays in it, and frogs come out. A bird in the air is on its way from one place to another, passes over hills and blocks, and always comes down on a perch, the water or the ground. It keeps out from under a deck that lies close over the water. Animals on foot stay on their side of a wall and out of deep water, and only a frog swims. Those that share a habitat keep apart by their size, each with a nest and a place at every plant of its own. [`analyze`](cli.md#reading-analyze) reports a habitat too small for that as `crowded-habitat`.

## Near the player

`sim.step` lets the animals within 340 pixels of the player notice them.

- A **shy** animal runs or flies from a running player who comes close: a deer at 96 pixels, a hare at 65, a frog at 40. For a bird on a perch, height counts half, so songbirds burst out of a tree as somebody runs by below. A bird that comes down picks a place clear of the people there. One that takes off sets off the shy birds of its kind beside it. It makes for its burrow, the water, another perch or open ground, and returns after eight seconds or more, once the player has moved off or stands still.
- A **curious** one comes to a player who has stood still beside it for a second and a half, sits down in front of them and goes back when they move on.
- A **settled** one goes on with its day. It and a curious one leave only when a runner is about a third as far away as that.
- An animal that has been fed never runs away. To feed a shy one, wait for it. A [route](cli.md) that ran up to a hare and fed it at once now stops where it was and lets the hare come back, here in 20 seconds. Wait much longer and it has gone on with its day:

  ```json
  [{ "input": ["right"], "ticks": 25 }, { "wait": 2400 }, { "use": "pip" }]
  ```

- A walking animal stops for a person in its way and never passes through them. A cat on a bed or a sill stays there.

None of this is saved. Loading, waiting, setting the hour or going to another region puts every animal back where the hour has it. At most 12 animals are away from their plan at a time. [`sim.disturbances`](simulation.md#disturbances) tells the renderer and the sound what they stirred up.

A custom host that steps an ecology itself calls `ecology.step({ tick, clock, player, people, disturb })` once a tick, and `ecology.calm()` after a jump in time. Without `step` the animals keep to their plans. `createEcology` takes `{ look, daySeconds, weatherAt }` as its third argument, for entities changed by states, another day length and weather other than its own.

The rest of this page describes the model and the standalone `createEcology`, which a custom host drives itself with a [compiled world](world.md) and its [simulation](simulation.md). The simulation owns the clock. Pass `ecology.climate` to `createSimulation` so weather gates and the scene agree, then sample the scene whenever you draw. Waiting, setting the hour and loading a save all work without a second update loop.

## A berry patch and a winter refuge

A habitat uses a world entity as a stationary anchor. Its radius sets the horizontal range, clipped to its supporting surface. Plants and animals follow that surface, even on slopes. An anchor can be an ordinary unlabeled prop so it has no built-in prompt. While a [state](authoring.md#states) hides the anchor, its plants and animals are gone and it offers no care. An anchor cannot be scenery with a `mount.depth` below 1.

```js
import { compileWorld } from '@hermretro/hermatic-engine/world'
import { createSimulation } from '@hermretro/hermatic-engine/simulation'
import { createEcology } from '@hermretro/hermatic-engine/ecology'

const bounds = { left: 0, top: 0, right: 640, bottom: 180 }
const map = compileWorld({
  version: 1,
  id: 'brook',
  seed: 18,
  spawn: 'start',
  regions: [{ id: 'vale', name: 'Vale', kind: 'outdoor', bounds }],
  surfaces: [
    {
      id: 'path',
      region: 'vale',
      points: [
        [0, 120],
        [320, 120],
        [640, 90],
      ],
    },
  ],
  entities: [
    { id: 'start', kind: 'spawn', surface: 'path', x: 80 },
    { id: 'pool', kind: 'habitat', surface: 'path', x: 80, radius: 48 },
    { id: 'den', kind: 'habitat', surface: 'path', x: 540, radius: 60 },
  ],
  links: [],
})
const ecology = createEcology(map, {
  seasonDays: 5,
  temperatures: { winter: -12 },
  habitats: [
    {
      id: 'pool',
      degraded: true,
      water: { y: 128, tide: 4, runoff: 2 },
      flora: [{ id: 'bush', species: 'bramble', x: 88, fruit: 'spring', regrowDays: 2 }],
    },
    { id: 'den' },
  ],
  fauna: [{ id: 'pip', species: 'hare', home: 'pool', migration: { winter: 'den' } }],
})
const sim = createSimulation(map, { climate: ecology.climate, hour: 9 })
const prompt = ecology.action(sim) // { kind: 'restore', id: 'pool' }
if (prompt) ecology.interact(sim, prompt.id)
const scene = ecology.sample(sim, bounds)
console.log(scene.flora[0].stage, scene.fauna[0].activity) // fruit alert
```

Use unique IDs across all habitats, plants and animals. Give plants and animals names that no entity has, or tools that look one up by ID find the entity (`shared-id`). Plant `x` is an absolute world coordinate inside the habitat, where its ground reaches, and defaults to the anchor. The game chooses the species names and supplies sounds, costs and rewards, and can replace the built-in art. Ecology leaves map geometry, movement and inventory alone.

## Reading a scene

Pass camera bounds in world pixels to `sample(sim, bounds, region?)`. The region defaults to the player's. The world index selects habitats by horizontal overlap, including anchors outside the view. Plants, animals and prints are then clipped to the full rectangle by their ground coordinates. Pad it for tall sprites. A far habitat needs no updates. Residents are indexed by season at creation and sampled directly from the calendar when they come into view.

- `scene.climate` gives the global conditions. Use signed `wind` (−1 to 1, positive right) for reed sway and precipitation drift. Choose indoor effects in the game.
- `scene.habitats` gives `left`, `right`, anchor position, `degraded` and optional water. The surface line rises from the authored low-water `y` by `tide × climate.tide + runoff × climate.wetness` pixels. Both amplitudes default to zero. Water freezes when `ice` reaches 0.65. Use `water.frozen` to change the artwork or gate a route.
- `scene.flora` gives a plant's `stage`. Healthy plants bloom in spring, carry leaves in summer and autumn, and go dormant in winter. A configured fruit season overrides that cycle with `fruit` or `picked`. Degraded sites have wilted plants and no animals.
- `scene.fauna` gives stable IDs, species, `body`, position, direction, activity and friendship. Animals on foot spend two game hours per trip between cover and a plant or the anchor, counted from the hour they get up. They forage at healthy plants, drink at open water and idle at unavailable resources. The activities are `rest`, `idle`, `walk`, `forage`, `drink`, `alert`, `greet`, `perch`, `sit`, `fly`, `flee`, `swim` and `approach`. `on` names the entity that holds an animal up, and `y` is then the top of it there. `leap` is true on the way up onto something or down from it. `flown` runs from 0 to 1 along the flight of a bird in the air. One that is out of sight in its burrow or behind a door is not listed. An awake animal within 24 pixels on the player's surface turns to watch or greet them. Seasonal migration selects one habitat at the season boundary, even across regions. Unspecified seasons use `home`. Check `away` to distinguish visitors.
- `scene.tracks` gives up to six recent moving footfalls per animal in snow or mud, with the animal's ID, position, direction and fading `freshness`. Prints use current ground cover and the last 36 game minutes, even across midnight. At migration, earlier prints stay at the previous habitat until they fade. They stay fixed as the animal walks. No frame history is stored.

## Interaction and saves

Call `ecology.action(sim, id?)` for a prompt and `ecology.interact(sim, id?)` once per confirmed press, before stepping the simulation. Both resolve the nearest available target on the player's current surface within 16 pixels, breaking ties by ID. Pass an ID to restrict the choice. This query reuses nearby anchors and skips forecast reconstruction, scene creation and footprints. Out-of-reach, airborne and unavailable attempts return `null`. A successful interaction returns the prompt and applies the change without advancing time.

- `restore` revives a degraded habitat permanently.
- `harvest` picks ripe fruit. It regrows after `regrowDays` calendar day boundaries (default two) if still in season.
- `feed` befriends an awake animal permanently, including after migration. One that is running, flying, swimming or up on something is out of reach.

Choose one resolver per use press. For example, give the ordinary simulation prompt priority and send ecological actions to your own reward handler.

```js
function step(input) {
  if (input.use && !sim.action()) {
    const effect = ecology.interact(sim)
    sim.step({ ...input, use: false })
    return effect
  }
  return sim.step(input)
}

const snapshot = JSON.stringify({ simulation: sim.save(), ecology: ecology.save() })
const saved = JSON.parse(snapshot)
sim.load(saved.simulation)
ecology.load(saved.ecology)
```

Use the same map and options on reload. The versioned ecology snapshot stores the world ID, seed and the last changed day per affected ID. Loading returns `{ dropped }`, the list of unknown IDs skipped when scenery or residents have been removed. Remaining progress is restored. Snapshots from before animals had species load as they are. Malformed changes, duplicate IDs, changes to known immutable entries and incompatible worlds are rejected before replacing any progress. Migrate renamed IDs in game code before loading to preserve their changes.

## Climate alone

```js
import { createClimate } from '@hermretro/hermatic-engine/ecology'

const forecast = createClimate(18, { seasonDays: 5, precipitation: { winter: 0.8 } })
const midwinter = forecast({ day: 17, hour: 12 })
```

Day zero begins spring. Each season lasts seven whole days by default. `seasonProgress` runs from zero up to one, exclusive. Temperature interpolates between seasonal means in °C with daily and wind variation. Override `temperatures` (−100 to 100) and `precipitation` (chance of a wet six-hour front, 0 to 1) by season. Wet fronts produce snow at or below freezing and rain above it.

`rainIntensity` and `snowIntensity` describe current precipitation. `wetness`, `snow` and `ice` describe accumulated ground conditions. All five range from zero to one. The model integrates the preceding 48 hours at hourly intervals, including the preceding winter at startup, then interpolates between cached hours. A 64-entry hourly cache allows alternating current conditions and forecasts. Temperature and accumulated cover are rounded to nine decimal places before threshold checks. Direct seeks have bounded cost regardless of elapsed years. Forecast queries and camera order never advance a random stream.
