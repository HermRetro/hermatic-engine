# Seasons and habitats

An ecology gives a world seasons, weather, plants that flower and fruit, animals that keep hours and migrate, and habitats the player can restore. Give its options to the game and the simulation runs it: the climate sets the weather, nearby care becomes a prompt, and progress is saved with the rest.

```js
import { mount } from '@hermretro/hermatic-engine/shell'
import world from './world.json'

mount(document.querySelector('main'), world, {
  ecology: {
    seasonDays: 5,
    habitats: [
      { id: 'pool', degraded: true, flora: [{ id: 'bush', species: 'bramble', fruit: 'spring' }] },
      { id: 'den' },
    ],
    fauna: [{ id: 'pip', species: 'hare', home: 'pool', migration: { winter: 'den' } }],
  },
  onAction(action, shell) {
    if (action.ecology === 'harvest') shell.say('A handful of berries.')
  },
})
```

- Anchor each habitat to a world entity of kind `habitat`, which draws nothing itself. The [renderer](art.md#seasons-and-wildlife) draws the snow, plants, animals and tracks, and takes your own art by species.
- When no entity prompt is in reach, the nearest care is offered as `Restore`, `Pick` or `Feed`. The used action carries `ecology` with the kind and the ID of the habitat, plant or animal, and an `ecology` event follows. Rewards are the game's to give, in `onAction`.
- `sim.ecology.sample(bounds, region)` returns the scene described below. A `climate` option of your own still overrides the weather.
- The simulation save holds the ecology's snapshot in `ecology`. A save from before the game had an ecology leaves every habitat as authored.
- Outside the shell, pass the same options as `ecology` to `projectOptions` or `createSimulation`, or export `ecology` from the module given to `--config`.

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

Use unique IDs across all habitats, plants and animals. Plant `x` is an absolute world coordinate inside the habitat and defaults to the anchor. The game chooses the species names and supplies sounds, costs and rewards, and can replace the built-in art. Ecology leaves map geometry, movement and inventory alone.

## Reading a scene

Pass camera bounds in world pixels to `sample(sim, bounds, region?)`. The region defaults to the player's. The world index selects habitats by horizontal overlap, including anchors outside the view. Plants, animals and prints are then clipped to the full rectangle by their ground coordinates. Pad it for tall sprites. A far habitat needs no updates. Residents are indexed by season at creation and sampled directly from the calendar when they come into view.

- `scene.climate` gives the global conditions. Use signed `wind` (−1 to 1, positive right) for reed sway and precipitation drift. Choose indoor effects in the game.
- `scene.habitats` gives `left`, `right`, anchor position, `degraded` and optional water. The surface line rises from the authored low-water `y` by `tide × climate.tide + runoff × climate.wetness` pixels. Both amplitudes default to zero. Water freezes when `ice` reaches 0.65. Use `water.frozen` to change the artwork or gate a route.
- `scene.flora` gives a plant's `stage`. Healthy plants bloom in spring, carry leaves in summer and autumn, and go dormant in winter. A configured fruit season overrides that cycle with `fruit` or `picked`. Degraded sites have wilted plants and no animals.
- `scene.fauna` gives stable IDs, species, position, direction, activity and friendship. Animals spend two game hours per trip between cover and a plant or the anchor. They forage at healthy plants, drink at open water and idle at unavailable resources. Day animals rest from 18:00 to 06:00. Set `nocturnal: true` to reverse the schedule. An awake animal within 24 pixels on the player's surface turns to watch or greet them. Seasonal migration selects one habitat at the season boundary, even across regions. Unspecified seasons use `home`. Check `away` to distinguish visitors.
- `scene.tracks` gives up to six recent moving footfalls per animal in snow or mud, with the animal's ID, position, direction and fading `freshness`. Prints use current ground cover and the last 36 game minutes, even across midnight. At migration, earlier prints stay at the previous habitat until they fade. They stay fixed as the animal walks. No frame history is stored.

## Interaction and saves

Call `ecology.action(sim, id?)` for a prompt and `ecology.interact(sim, id?)` once per confirmed press, before stepping the simulation. Both resolve the nearest available target on the player's current surface within 16 pixels, breaking ties by ID. Pass an ID to restrict the choice. This query reuses nearby anchors and skips forecast reconstruction, scene creation and footprints. Out-of-reach, airborne and unavailable attempts return `null`. A successful interaction returns the prompt and applies the change without advancing time.

- `restore` revives a degraded habitat permanently.
- `harvest` picks ripe fruit. It regrows after `regrowDays` calendar day boundaries (default two) if still in season.
- `feed` befriends an awake animal permanently, including after migration.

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

Use the same map and options on reload. The versioned ecology snapshot stores the world ID, seed and the last changed day per affected ID. Loading returns `{ dropped }`, the list of unknown IDs skipped when scenery or residents have been removed. Remaining progress is restored. Malformed changes, duplicate IDs, changes to known immutable entries and incompatible worlds are rejected before replacing any progress. Migrate renamed IDs in game code before loading to preserve their changes.

## Climate alone

```js
import { createClimate } from '@hermretro/hermatic-engine/ecology'

const forecast = createClimate(18, { seasonDays: 5, precipitation: { winter: 0.8 } })
const midwinter = forecast({ day: 17, hour: 12 })
```

Day zero begins spring. Each season lasts seven whole days by default. `seasonProgress` runs from zero up to one, exclusive. Temperature interpolates between seasonal means in °C with daily and wind variation. Override `temperatures` (−100 to 100) and `precipitation` (chance of a wet six-hour front, 0 to 1) by season. Wet fronts produce snow at or below freezing and rain above it.

`rainIntensity` and `snowIntensity` describe current precipitation. `wetness`, `snow` and `ice` describe accumulated ground conditions. All five range from zero to one. The model integrates the preceding 48 hours at hourly intervals, including the preceding winter at startup, then interpolates between cached hours. A 64-entry hourly cache allows alternating current conditions and forecasts. Temperature and accumulated cover are rounded to nine decimal places before threshold checks. Direct seeks have bounded cost regardless of elapsed years. Forecast queries and camera order never advance a random stream.
