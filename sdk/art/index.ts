import { passageLayer, type Passage } from './transition.ts'
export type { TransitionStyle, TransitionFrame, Passage } from './transition.ts'
import type { Action, Simulation } from '../simulation/index.ts'
import { drift, foliage, grass, litterAt, sunbeam, swayAt, windOf, type Scene } from './ambient.ts'
import type { Animal, EcologyFrame, Plant } from '../ecology/types.ts'
import type { Body, Bounds, Climbing, CompiledWorld, PlacedEntity, Region } from '../world/index.ts'
import type { HeroArt } from '../authoring/build.ts'
import { seedOf } from '../simulation/environment.ts'
import { snowLine } from '../simulation/conditions.ts'
import { defaultRadius, heightAt } from '../world/spatial.ts'
import { speciesOf } from '../world/species.ts'
import { doorsFrom, endsFlight, flightsOf, walked } from '../world/flights.ts'
import { furnishing, isHearth, offers, type Use } from '../world/furniture.ts'
import { authored, depthOf, holderOf, indoors, poolsIn, spans, statesOf } from '../world/traits.ts'
import { ArtCache, Overlay, type Canvas } from './cache.ts'
import { figure, hero, heroOutline } from './actors.ts'
import { stallFront, stallTop } from './buildings.ts'
import { drawDistant, inDepth, shoreline, type Prospect } from './distance.ts'
import { critter, prints, shine, shrub, snowcap, traces } from './ecology.ts'
import { Gallery, heroOf } from './kinds.ts'
import { car, climbsIn, drawClimbs, footOn, type Climb } from './flights.ts'
import { hands, hasDial } from './furniture.ts'
import { glows } from './glows.ts'
import { landmark, landmarkKinds, marker, promptAt, smoke } from './landmarks.ts'
import { mountOf } from './mounts.ts'
import { outline } from './outline.ts'
import { bearingOf, lanternLimit, People, type Bearing, type Surroundings } from './people.ts'
import { bubbleFor, drawBubble } from './bubble.ts'
import { household, householdAround, type Household } from './occupancy.ts'
import { Undercroft } from './pillars.ts'
import { earthUnder, planOf, rangeOf } from './plans.ts'
import { Setting } from './setting.ts'
import { beside, chasmMist, pool, tidalWater } from './water.ts'
import { Lamplight, lightLimit, lightRadius, reachOf, type Earth, type Light } from './light.ts'
import { overrides, paletteFor, type Palette } from './palette.ts'
import { noise, Pixels } from './pixels.ts'
import { Horizon, undergrowth, vista, waters, type Backdrop } from './scenery.ts'
import { Outlook } from './outlook.ts'
import { Room } from './rooms.ts'
import { Shell } from './shells.ts'
import { airOf, Heavens, hex, hourPalette } from './sky.ts'
import { terrain } from './terrain.ts'
import type { Placement } from './placement.ts'
import { daylight, glaze, isWindow, paneOf, skylight } from './windows.ts'
import { groundFor, type Indoors } from './support.ts'

export * from './footing.ts'
export * from './placement.ts'
export { groundFor, footprint, bearings, inspectSupport, type Indoors } from './support.ts'

export { rangeOf } from './plans.ts'
export * from './looks.ts'
export { hero, villager, wildlife } from './actors.ts'
export { ambientBudget, type AmbientKind } from './ambient.ts'
export { creature, creaturePoses, type Creature, type CreaturePose } from './creatures.ts'
export { landmark, landmarkKinds, landmarkVariants, marker } from './landmarks.ts'
export { createAudio, type Cue, type CueOptions } from './audio.ts'
export { palettes, type Palette } from './palette.ts'
export { lanternLimit } from './people.ts'
export { lamplight, candle, crystal, lightLimit, lightRadius, type Light } from './light.ts'
export { skyColors } from './sky.ts'
export { backdrops, type Backdrop } from './scenery.ts'
export { interiors, type Interior } from './rooms.ts'
export { noise, frameAt, Pixels, type Sprite } from './pixels.ts'

export type Quality = 'low' | 'high'
export interface View {
  x: number
  y: number
  region?: string
}
export interface ArtFrame {
  pixels: Pixels
  sim: Simulation
  region: Region
  camera: Readonly<Required<View>>
  palette: Palette
  quality: Quality
  /** Ambient seconds. Held at zero for reduced motion. */
  time: number
  /** The wind everything leans in, from -1 to 1. Positive blows right. */
  wind: number
  /** The season, ground cover, plants, animals and tracks in view, when the game has an ecology. */
  ecology?: EcologyFrame
  /** Add a light in world pixels. It cuts through the night and glows in its color. */
  light(light: Light): void
}
export interface CameraFrame {
  sim: Simulation
  region: Region
  target: Readonly<Required<View>>
  previous: Readonly<Required<View>> | null
  elapsedTicks: number
}
type Artist = ((frame: ArtFrame, entity: PlacedEntity, placement?: Placement | null) => void) & {
  footingFrames?: readonly (readonly string[])[]
}

export interface RendererOptions {
  quality?: Quality
  reducedMotion?: boolean
  seed?: number
  palette?: Partial<Palette>
  markers?: boolean
  passage?: (action: Readonly<Action>, sim: Simulation) => Passage | undefined
  /** Override automatic tracking. Explicit setView positions take priority. */
  camera?: (frame: CameraFrame) => Pick<View, 'x' | 'y'>
  artists?: Record<string, Artist>
  /** Override a single actor by ID before looking up its kind. */
  entityArtists?: Record<string, Artist>
  /** Add a single actor's lights with `frame.light`, replacing its default glow. */
  entityLights?: Record<string, Artist>
  /** Draw the plants of an ecology by species, in place of the built-in shrub. */
  flora?: Record<string, (frame: ArtFrame, plant: Plant) => void>
  /** Draw the animals of an ecology by species, in place of the built-in creature. */
  fauna?: Record<string, (frame: ArtFrame, animal: Animal) => void>
  hero?: (frame: ArtFrame) => void
  background?: (frame: ArtFrame) => void
  foreground?: (frame: ArtFrame) => void
}

function clamp(n: number, min = 0, max = 1) {
  return Math.max(min, Math.min(max, n))
}

/** Lands whose ground looks the same in every season. */
const hardy: ReadonlySet<string | undefined> = new Set(['desert', 'alpine'])
/** Trees that shed no leaves. */
const bare: ReadonlySet<string | undefined> = new Set(['pine', 'snag'])
const lanternKinds: ReadonlySet<string> = new Set(['lamp', 'lantern'])

// A lift is where its rider is, or waits at the floor nearest the player.
function landingOf({ id, foot, head }: Climb, people: PlacedEntity[], player: Simulation['player']) {
  const rider = [player, ...people].find(({ climb }) => climb?.link === id)
  if (rider) return rider.y
  return Math.abs(player.y - head.y) < Math.abs(player.y - foot.y) ? head.y : foot.y
}

// The player carries a little moonlight, so she stands out from the ground at any hour.
const carried = (x: number, y: number): Light => ({
  x,
  y: y - 13,
  radius: 26,
  power: 0.75,
  glow: 0,
  flicker: 0,
})

function checkView(view: Pick<View, 'x' | 'y'>) {
  if (!(Math.abs(view.x) <= 2e9 && Math.abs(view.y) <= 2e9))
    throw new RangeError('Camera coordinates must be within two billion pixels of the origin')
}

function weather(p: Pixels, time: number, seed: number, high: boolean) {
  const { width, height } = p.ctx.canvas
  p.rect('#22345350', 0, 0, width, height)
  for (let i = 0; i < (high ? 115 : 32); i++) {
    const x = width - ((noise(i, seed) * width + time * 54) % width)
    const y = (noise(i, seed + 42) * height + time * (i % 2 ? 248 : 196)) % height
    p.rect('#c7faff80', x, y, 1, 3)
    p.rect('#c7faff80', x - 1, y + 3, 1, 3)
  }
}

/** Artist hooks get world coordinates. They cannot leak canvas state into another layer. */
function isolated(p: Pixels, paint: () => void) {
  p.ctx.save()
  try {
    paint()
  } finally {
    p.ctx.restore()
  }
}

// The widest art in the distance, and the slope it stands on.
const prospectRoom = 480
// The furthest a light can reach from its source.
const furthest = reachOf({ x: 0, y: 0, radius: lightRadius })

export function createRenderer(canvas: Canvas, options: RendererOptions = {}) {
  const context = canvas.getContext('2d', { alpha: false })
  if (!context) throw Error('Canvas 2D is unavailable')
  const p = new Pixels(context)
  const cache = new ArtCache()
  const transition = passageLayer(canvas)
  function travel(sim: Simulation, action: Action) {
    if (free || reduced || action.locked || !action.to || !options.passage) return
    transition.clear()
    const source = sim.map.entities.get(action.id)
    const effect = options.passage(action, sim)
    if (!source || !effect || camera.region !== source.region) return
    transition.start(action, effect, sim.tick, source.x - camera.x, source.y - camera.y - 16)
  }
  const artists = new Map(Object.entries(options.artists ?? {}))
  const entityArtists = new Map(Object.entries(options.entityArtists ?? {}))
  const entityLights = new Map(Object.entries(options.entityLights ?? {}))
  let quality = options.quality ?? 'high'
  let reduced = !!options.reducedMotion
  let free: View | null = null
  let camera: Required<View> = { x: 0, y: 0, region: '' }
  // The draw before this one. `shown` counts ticks up to the pose it presented.
  let last: { tick: number; shown: number; x: number; y: number } | undefined
  let cachedMap: CompiledWorld | undefined
  let cachedSize = ''
  let palette: Palette
  let chosen: Partial<Palette>
  let eased = { x: 0, y: 0 }
  // What a world and region hold still, worked out again when either changes.
  let gallery: Gallery
  let person: HeroArt | undefined
  let setting: Setting
  let undercroft: Undercroft
  // The water found below each place someone fishes from, until the tide turns.
  const depths = new Map<string, number | undefined>()
  let tideline = 0
  let walls: Room | undefined
  let shell: Shell | undefined
  let outlook: Outlook | undefined
  let earth: Earth[] = []
  const paintOf = (actor: PlacedEntity) => entityArtists.get(actor.id) ?? artists.get(actor.kind)
  const lamplight = new Lamplight(cache)
  const heavens = new Heavens()
  const horizon = new Horizon()
  const stage = new Overlay()
  const spotlit = new Overlay()
  const people = new People(cache)

  function clearScenery() {
    last = undefined
    cachedMap = undefined
    cache.clear()
    lamplight.clear()
    heavens.clear()
    horizon.clear()
    stage.clear()
    spotlit.clear()
    people.clear()
    depths.clear()
  }
  // Ease toward the target at World 4-04's rates, keeping the hero on screen.
  function ease(
    target: Pick<View, 'x' | 'y'>,
    hero: Simulation['player'],
    { left, top, right, bottom }: Bounds,
    snap: boolean,
    elapsedTicks: number,
  ) {
    if (snap) eased = { x: target.x, y: target.y }
    else {
      const { width, height } = canvas
      const blend = (rate: number) => 1 - Math.exp((-elapsedTicks / 120) * rate)
      const x = eased.x + (target.x - eased.x) * blend(10)
      const y = eased.y + (target.y - eased.y) * blend(11)
      eased = {
        x: clamp(clamp(x, hero.x - width + 26, hero.x - 26), left, right - width),
        y: clamp(clamp(y, hero.y - height + 26, hero.y - 46), top, bottom - height),
      }
    }
    return eased
  }
  /** Draw one frame. A player that interpolates passes how much of the latest tick its pose shows. */
  function draw(sim: Simulation, alpha = 1) {
    const { player, map } = sim
    const { width, height } = canvas
    if (!width || !height) return transition.clear()
    if (cachedMap !== map || (last && last.tick > sim.tick)) transition.clear()
    if (transition.departing(sim.tick)) return isolated(p, () => transition.draw(p, sim.tick, 0, 0))
    const id = free?.region ?? player.region
    const region = map.regions.get(id)
    if (!region) throw Error('Unknown camera region ' + id)
    const { bottom } = region.bounds
    const seed = options.seed ?? map.world.seed
    const size = width + '/' + height
    if (cachedMap !== map || id !== camera.region || size !== cachedSize) {
      if (cachedMap !== map) {
        gallery = new Gallery(map.world)
        person = heroOf(map.world)
      }
      clearScenery()
      cachedMap = map
      cachedSize = size
      chosen = overrides(canvas, options.palette)
      palette = { ...paletteFor(region.theme), ...chosen }
      setting = new Setting(map, palette, seed, (actor) => {
        const paint = paintOf(actor)
        return paint ? (paint.footingFrames ?? null) : gallery.picture(actor)?.frames
      })
      undercroft = new Undercroft(map, region)
      walls = shell = outlook = undefined
      const plan = planOf(map, region)
      if (region.kind === 'interior') outlook = new Outlook(map, region, seedOf(seed, region.id), chosen)
      if (plan)
        shell = new Shell(
          plan,
          seedOf(seed, region.id),
          setting.fronted(id, true),
          region.room?.wallpaper,
        )
      else if (outlook)
        walls = new Room(region, seed, setting.fronted(id, indoors(region) === 'cave'), outlook)
      earth = earthUnder(map, region, plan)
    }
    const range = rangeOf(map, region, { width, height })
    const { left, top, right } = range
    // Look ahead of the hero's motion as World 4-04 does.
    const lead = reduced ? 0 : player.vx * 0.15
    const follow = Math.min(player.lastFloor, player.y + height * 0.45)
    const target = {
      x: clamp(player.x - width / 2 + lead, left, right - width),
      y: clamp(follow - height * 0.73, top, range.bottom - height),
      region: id,
    }
    const previous = !last || sim.tick < last.tick ? null : camera
    const shown = sim.tick + alpha
    const elapsedTicks = previous ? Math.max(0, shown - last!.shown) : 0
    // A door, a respawn or a load moves the player further than running or falling can.
    const moved = previous && Math.hypot(player.x - last!.x, player.y - last!.y) > 16 + 8 * elapsedTicks
    const view =
      free ??
      options.camera?.({ target, sim, region, previous, elapsedTicks }) ??
      ease(target, player, range, !previous || moved || reduced || elapsedTicks > 30, elapsedTicks)
    checkView(view)
    const x = Math.round(view.x)
    const y = Math.round(view.y)
    const high = quality === 'high'
    const interior = indoors(region)
    cache.begin(
      width,
      height,
      high,
      interior ? 1 : 0,
      !interior || !!shell,
      previous ? x - previous.x : 0,
    )
    camera = { x, y, region: id }
    last = free ? undefined : { tick: sim.tick, shown, x: player.x, y: player.y }
    const time = reduced ? 0 : sim.tick / 120
    const life = sim.ecology?.sample(
      { left: x - 24, top: y - 24, right: x + width + 24, bottom: y + height + 24 },
      id,
    )
    const { environment } = sim
    const { darkness, tide } = environment
    const wet = environment.weather === 'rain' ? clamp(environment.rainIntensity) : 0
    const storm = Math.max(wet, life?.climate.snowIntensity ?? 0)
    // Round a building lies the land its door leads to.
    const land = shell ? outlook!.palette : palette
    const air = airOf(land, environment, storm, chosen)
    const tint = hourPalette(land, air)
    // The night falls on the land and everyone on it. The sky and the open water
    // behind keep their own colors, so after dark the land gets a layer to itself.
    const layer = shell || (!interior && darkness) ? stage.begin(canvas) : null
    const front = layer ? new Pixels(layer) : p
    // How much of the light the night takes from the land, or from a room.
    const gloom = interior ? (shell ? 0.1 : 0.2) + 0.3 * darkness : darkness * 0.68
    const world = new Pixels(front.ctx, x, y)
    const over = new Pixels(p.ctx, x, y)
    const lights: Light[] = []
    // A light that is not a number anywhere fails these comparisons too.
    const reaches = (light: Light) => {
      const reach = reachOf(light)
      return (
        reach > 0 &&
        light.x + reach > x &&
        light.x - reach < x + width &&
        light.y + reach > y &&
        light.y - reach < y + height
      )
    }
    const wind = windOf(life?.climate, wet)
    const frame: ArtFrame = {
      pixels: world,
      sim,
      region,
      camera,
      palette,
      quality,
      time,
      wind,
      ecology: life,
      light(light) {
        light = { ...light, radius: Math.min(lightRadius, light.radius) }
        if (lights.length < lightLimit && reaches(light)) lights.push(light)
      },
    }
    if (id === player.region) frame.light(carried(player.x, player.y))
    // What the hooks for lights, the hero and the foreground paint keeps its own colors after dark.
    // They run with everyone else, so that their lights count, and go on over the night.
    const hooked = options.hero || options.foreground || entityLights.size
    const bright = gloom && hooked ? spotlit.begin(canvas) : null
    const pure = bright ? new Pixels(bright, x, y) : world
    const overNight: ArtFrame = { ...frame, pixels: pure }
    const backdrop = (region.backdrop ?? 'lake') as Backdrop
    const water = waters[backdrop]
    // The tide, or mist where a region is dry, fills any drop to the foot of the region.
    const brink = bottom - y - (water === 'none' ? 62 : 35 + Math.round(tide * 24))
    const seen = { left: x, top: y, right: x + width, bottom: y + height }
    const pools = poolsIn(map, id, seen)
    const flood = (p: Pixels, c: Palette, from = x, to = x + width) => {
      for (const { left, right } of beside(pools, { left: from, right: to }, brink + y))
        (water === 'none' ? chasmMist : tidalWater)(p, brink, time, c, {
          left: left - x,
          right: right - x,
        })
    }
    const leaves = foliage(palette, life?.climate)
    // Sand, and grass that grows under snow, look the same all year.
    const sward = hardy.has(region.theme) ? palette : leaves
    const { bare: withered, snowed } = leaves
    const clothed = { ...sward, bare: withered, snowed }
    const scene: Scene = {
      map,
      region,
      view: seen,
      environment,
      climate: life?.climate,
      time,
      seed,
      high,
      pools,
      lamps: [],
      windows: [],
      crowns: [],
      mouths: [],
      disturbances: sim.disturbances,
      passer: id === player.region && !reduced ? player : undefined,
    }
    // Whatever wets the land lies under the night with it, so it keeps the day's colors.
    const daylit = air.night ? hourPalette(palette, { ...air, night: 0 }) : tint
    // A house shows from outside whether anyone is up in it.
    const homes = new Map<string, Household | undefined>()
    const known = (key: string, find: () => Household | undefined) => {
      if (!homes.has(key)) homes.set(key, find())
      return homes.get(key)
    }
    // The people of a building put out its lanterns when the last of them goes to bed.
    const around = () => known('', () => householdAround(sim, id))
    // A lantern that burns by hours of its own, or by a job, keeps to them.
    const settled = (actor: PlacedEntity) =>
      actor.state?.lit !== undefined || statesOf(actor)?.some(({ set }) => set.lit !== undefined)
    const homeOf = (actor: PlacedEntity) => {
      if (interior ? !lanternKinds.has(actor.kind) : !doorsFrom(map, actor.id).length) return
      if (interior) return settled(actor) ? undefined : around()
      if (actor.state?.lit === undefined) return known(actor.id, () => household(sim, actor))
    }
    // Nobody burns a lamp in the open while the sun is up.
    const byDay = (actor: PlacedEntity) =>
      !interior && !darkness && lanternKinds.has(actor.kind) && !settled(actor)
    const crownOf = (actor: PlacedEntity) => {
      const { span, height } = setting.shape(actor)
      return { x: Math.round(actor.x), span, height, ground: groundFor(map, actor) }
    }
    const seenFrom = (actor: PlacedEntity) => {
      const lit = homeOf(actor)?.lit ?? (byDay(actor) ? false : undefined)
      return lit === undefined ? actor : { ...actor, state: { ...actor.state, lit } }
    }
    const shining = (actor: PlacedEntity, plan: Placement | null | undefined) =>
      entityLights.has(actor.id) || paintOf(actor) || gallery.picture(actor)
        ? []
        : glows(seenFrom(actor), plan, interior, setting.variant(actor))
    // Art on a tall mount shows long after the ground it belongs to has left the view.
    const overscan = setting.overscan(id)
    const actors = sim
      .actors({ left: x - 70, top: y - 15, right: x + width + 70, bottom: y + height + overscan }, id)
      .filter(
        (actor) => actor.y - setting.headroom(actor) - (actor.radius ?? defaultRadius) <= y + height,
      )
    const visible = new Map(actors.map((actor) => [actor.id, actor]))
    const present = (id: string) => visible.get(id) ?? map.entities.get(id)
    const action = id === player.region ? sim.action() : null
    const ticks = reduced ? 0 : sim.tick
    const figureOut = (p: Pixels) => {
      if (person) figure(p, palette, person, sim, ticks, !!action && !action.locked)
      else hero(p, sim, ticks)
    }
    // The water a line would reach from a height, with no land or wall in the way. Over the side of
    // a deck it hangs in front.
    const waterBelow = (at: number, above: number, aside: boolean) => {
      if (tideline !== brink + y) {
        tideline = brink + y
        depths.clear()
      }
      const key = at + '/' + above + '/' + aside
      if (!depths.has(key)) depths.set(key, sound(at, above, aside))
      return depths.get(key)
    }
    const sound = (at: number, above: number, aside: boolean) => {
      const column = { left: at, right: at, top: above, bottom }
      let level = interior || water === 'none' ? Infinity : brink + y
      for (const { bounds } of poolsIn(map, id, column))
        if (bounds.top > above) level = Math.min(level, Math.round(bounds.top))
      if (level >= bottom) return
      const solid =
        map.surfacesIn(id, column).some((surface) => {
          const height = heightAt(surface, at)
          return height > above && height < level && !(aside && spans(surface))
        }) ||
        map.volumesIn(id, column).some(({ kind, bounds }) => kind === 'solid' && bounds.top < level)
      return solid ? undefined : level
    }
    const own = (actor: PlacedEntity) => !paintOf(actor) && !gallery.picture(actor)
    const isPerson = (actor: PlacedEntity) => actor.kind === 'npc' && own(actor) && !mountOf(actor)
    // How high the seat, mattress or counter of an entity is above its base.
    const restOf = (entity: PlacedEntity, at: number) =>
      gallery.rest(entity) ??
      (entity.kind === 'stall' && own(entity)
        ? stallTop
        : setting.shape(entity).top(Math.round(at - entity.x)))
    const places = sim.stations(
      { left: x - 70, top: y - 40, right: x + width + 70, bottom: y + height + overscan },
      id,
    )
    const covers = (other: PlacedEntity, at: number) => {
      const [from, to] = setting.shape(other).span
      return at >= other.x + from && at <= other.x + to
    }
    // The treads of a flight carry whoever is on it, and rungs carry one foot at a time.
    const onFlight = (around: Surroundings, { link, at }: Climbing): Surroundings => {
      const flight = flightsOf(map).get(link)!
      const { via, lower, upper } = flight
      const run = upper.x - lower.x
      if (via === 'lift') return { ...around, ground: () => Math.round(footOn(flight, at)) }
      if (!walked(via) || !run)
        return { ...around, climbing: true, ground: () => Math.round(footOn(flight, at)) }
      return {
        ...around,
        ground: (x) => footOn(flight, Math.max(0, Math.min(1, (x - lower.x) / run))),
      }
    }
    // Whoever serves walks to their place behind the counter, in at its nearer end and up a step.
    const alongCounter = ({ id: owner, x: ax, y: ay }: PlacedEntity) => {
      const spot = places.find(({ id, activity, y }) => id === owner && activity === 'serve' && y === ay)
      const behind =
        spot &&
        map
          .entitiesIn(id, { left: ax - 60, top: ay - 24, right: ax + 60, bottom: ay + 24 })
          .find((other) => offers(other, 'serve') && covers(other, spot.x) && covers(other, ax))
      if (!behind) return
      const { span } = setting.shape(behind)
      const inside = Math.min(ax - behind.x - span[0], behind.x + span[1] - ax)
      return {
        behind,
        raised: Math.round(Math.min(1, inside / 16) * Math.max(0, restOf(behind, spot.x) - 9)),
      }
    }
    // What stands around a person, wherever the view ends.
    const surroundings = (actor: PlacedEntity): Surroundings & { behind?: PlacedEntity } => {
      const { activity, x: ax, y: ay, seat } = actor
      const surface = map.surfaces.get(actor.surface)
      const around: Surroundings = {
        ground: groundFor(map, actor),
        floored: !!interior || !!(surface && spans(surface)),
        talking: sim.speaker === actor.id,
        water: waterBelow,
      }
      if (actor.climb) return onFlight(around, actor.climb)
      if (actor.walking) return { ...around, ...alongCounter(actor) }
      if (!activity || activity === 'stand') return around
      const beside = map
        .entitiesIn(id, { left: ax - 60, top: ay - 24, right: ax + 60, bottom: ay + 24 })
        .map((other) => visible.get(other.id) ?? other)
        .filter(
          (other) =>
            other.kind !== 'npc' &&
            !mountOf(other) &&
            depthOf(other) === 1 &&
            Math.abs(other.y - ay) <= 12,
        )
      const under = (use: Use) => beside.find((other) => offers(other, use) && covers(other, ax))
      const hearth = beside.find((other) => isHearth(other) && Math.abs(other.x - ax) <= 26)
      const lying = activity === 'sleep'
      const holder = (seat && visible.get(seat.on)) ?? under(lying ? 'sleep' : 'sit')
      const behind = activity === 'serve' ? under('serve') : undefined
      return {
        ...around,
        perch:
          (holder && (seat && own(holder) ? seat.y : restOf(holder, lying ? holder.x : ax))) ||
          undefined,
        bed: lying && holder ? { x: Math.round(holder.x), dir: holder.dir ?? 1 } : undefined,
        counter: behind && levelOf(behind) - restOf(behind, ax),
        behind,
        hearth: hearth?.x,
        hob: hearth && furnishing(hearth.kind)?.art === 'stove',
        clear: (from, to) =>
          !beside.some((other) => {
            const { span, height } = setting.shape(other)
            return (
              other !== hearth &&
              height <= 48 &&
              other.x + span[0] <= Math.max(from, to) &&
              other.x + span[1] >= Math.min(from, to)
            )
          }),
        // Two kinds of work at one spot stand to either side of it.
        turned:
          places
            .filter((other) => other.surface === actor.surface && Math.abs(other.x - ax) < 24)
            .findIndex((other) => other.id === actor.id && other.activity === activity) %
            2 ===
          1,
      }
    }
    const levelOf = (actor: PlacedEntity) => setting.place(actor, present)?.level ?? Math.round(actor.y)
    const seenAt = new Map<string, { bearing: Bearing; around: ReturnType<typeof surroundings> }>()
    const seeing = (actor: PlacedEntity) => {
      let known = seenAt.get(actor.id)
      if (!known) {
        const around = surroundings(actor)
        seenAt.set(actor.id, (known = { bearing: bearingOf(actor, around, ticks), around }))
      }
      return known
    }
    const bearing = (actor: PlacedEntity) => seeing(actor).bearing
    p.ctx.imageSmoothingEnabled = front.ctx.imageSmoothingEnabled = false
    const showLand = (kind: Backdrop, forest: boolean, level: number, beyond?: () => void) =>
      vista(
        {
          p,
          heavens,
          air,
          seed,
          tint,
          strips: cache,
          shades: horizon.shades(land, air.night, leaves.snowed),
          cx: x,
          horizon: level,
          time,
          high,
          beyond,
        },
        kind,
        forest,
      )
    const fallingWeather = (rain: number) => {
      if (rain) {
        p.ctx.globalAlpha = rain
        weather(p, time, seed, high)
        p.ctx.globalAlpha = 1
      }
      drift(over, cache, tint, scene, 'snow')
    }
    // The open eyes of animals, which a light can catch once the dark has fallen on them.
    const eyed: [Body, ReturnType<typeof critter>][] = []
    const glass = { p: world, cache, heavens, horizon, environment, storm }
    if (shell) {
      const { ground } = shell.plan
      const { waterline } = shell
      const seaward = waterline !== undefined && waters[outlook!.backdrop] !== 'open'
      // The land keeps its place on the ground, but never sinks out of a view from a high window.
      const level = Math.round(clamp((waterline ?? ground) - y - 26, height * 0.3, height * 0.9))
      showLand(seaward ? 'ocean' : outlook!.backdrop, outlook!.land?.theme === 'forest', level)
      isolated(p, () => fallingWeather(wet))
      if (waterline !== undefined) tidalWater(p, waterline - y, time, tint)
      const { flue } = shell
      const smoking = sim.actors(region.bounds, id).some((e) => isHearth(e) && e.state?.lit !== false)
      if (flue && smoking) smoke(world, flue.x, flue.y, time, [0, 4])
      shell.paint(front, cache, x, y, { palette: land, night: darkness })
      shell.stir(front, palette, x, x + width, time)
      for (const seam of shell.lights(x - furthest, x + width + furthest)) frame.light(seam)
    } else if (walls) {
      const room = walls
      const ground = (at: number) => undercroft.floor(at, room.floor - 60)
      const lit = around()?.lit ?? true
      room.paint(p, cache, palette, x, y, ground, lit)
      room.windows(glass, x, x + width)
      room.stir(world, palette, x, x + width, ground, time)
      if (lit || interior === 'cave')
        for (const lamp of room.lamps(x, x + width, ground)) frame.light(lamp)
      scene.windows.push(...room.panes(x, x + width))
    } else {
      const shades = horizon.shades(palette, air.night, leaves.snowed)
      const level = Math.round(height * 0.56 - (water === 'open' ? (tide - 0.5) * 12 : 0))
      const prospect: Prospect = {
        p,
        cache,
        setting,
        shades,
        palette,
        leaves,
        clothed,
        foam: tint.foam,
        time,
        horizon: level,
        cx: x,
        seed,
        open: water === 'open',
        wooded: backdrop !== 'dunes' && backdrop !== 'ocean',
        picture: (actor) => authored(actor)?.sprite ?? gallery.picture(actor),
        glows: (actor) => {
          const { x, y, state } = actor
          const light = authored(actor)?.light
          if (!light) return shining(actor, null)
          return state?.lit === false ? [] : [{ ...light, x, y: y - (light.height ?? 0) }]
        },
      }
      const scenery = inDepth(
        sim.scenery({ ...seen, left: x - prospectRoom, right: x + width + prospectRoom }, id),
      )
      const far = new Map(scenery.map((actor) => [actor.id, actor]))
      const prospects = (near: boolean) => {
        for (const actor of scenery)
          if (depthOf(actor) >= shoreline === near) {
            const lamps = drawDistant(prospect, actor, far.get(holderOf(actor) ?? ''))
            lamplight.glow(p, lamps, darkness, time, high)
          }
      }
      showLand(backdrop, region.theme === 'forest', level, () => prospects(false))
      prospects(true)
      flood(p, tint)
    }
    if (options.background) isolated(front, () => options.background!(frame))
    drift(world, cache, palette, scene, 'mist')
    terrain(front, cache, map, region, undercroft, sward, seed, x, y, high, sward === palette)
    // Posts that go down past the waterline stand in the water, not before it.
    if (!interior)
      for (const { x: middle, half, top: from, bottom: foot } of undercroft.within(
        x,
        x + width,
        y + height,
      ).pillars)
        if (foot >= bottom && from - y < brink)
          flood(front, daylit, middle - half - 1, middle + half + 2)
    const glazed = (actor: PlacedEntity) => !!interior && isWindow(actor.kind) && own(actor)
    const flat = (actor: PlacedEntity) =>
      !!interior && own(actor) && (actor.kind === 'rug' || mountOf(actor)?.as === 'wall')
    // The flight itself shows where it starts and ends.
    const hiddenEnd = ({ id, kind }: PlacedEntity) =>
      endsFlight(map, id) &&
      (kind === 'door' || kind === 'entrance' || !(landmarkKinds as readonly string[]).includes(kind))
    for (const actor of actors)
      if (glazed(actor) && actor.state?.hidden !== true) {
        const [at, level] = [Math.round(actor.x), setting.place(actor, present)!.level]
        // Under the ground there is nothing for a hole in the wall to open on.
        const open = !!shell && !!layer && level <= shell.plan.ground
        const roof =
          open && actor.kind === 'skylight' ? shell!.roofAt(at, Math.round(actor.y)) : undefined
        isolated(front, () => {
          if (roof) skylight(world, at, roof, air.night)
          else glaze({ ...glass, outlook: outlook!, open, time }, actor.kind, at, level)
        })
        frame.light(daylight(actor.kind, at, level, environment, storm))
        if (open || !shell) scene.windows.push(paneOf(actor.kind, at, level, Math.round(actor.y)))
      }
    isolated(front, () => {
      if (life) {
        if (!interior && life.climate.snow > snowLine)
          snowcap(world, map, id, seen, life.climate.snow, seed)
        prints(world, life.tracks)
      }
      traces(world, sim.disturbances, sim.tick, reduced, (x, y) => litterAt(scene, sward, x, y))
      grass(world, cache, sward, scene)
      if (life) {
        for (const plant of life.flora) {
          const paint = options.flora?.[plant.species]
          if (paint) isolated(front, () => paint(frame, plant))
          else shrub(world, palette, plant, leaves.snowed)
        }
      }
      // Whatever an entity holds is drawn right after it.
      const held = new Map<string, PlacedEntity[]>()
      for (const actor of actors) {
        const id = holderOf(actor)
        if (id === undefined || !visible.has(id)) continue
        const others = held.get(id)
        if (others) others.push(actor)
        else held.set(id, [actor])
      }
      const roam = (animal: Parameters<typeof critter>[2]) => {
        const kin = speciesOf(map.world, animal.species)
        const ground = animal.on === undefined ? groundFor(map, animal) : () => animal.y
        const eyes = critter(world, cache, animal, kin, ticks, ground)
        eyed.push([kin.body, eyes])
        const { dir } = animal
        if (!interior)
          scene.mouths.push(...eyes.slice(0, 1).map(([x, y]) => ({ x: x + dir * 4, y: y + 2, dir })))
      }
      const show = (actor: PlacedEntity) => {
        const paint = paintOf(actor)
        const plan = setting.place(actor, present)
        if (paint) isolated(front, () => paint(frame, actor, plan))
        else if (actor.kind === 'wildlife' && own(actor) && !mountOf(actor)) {
          const { species } = actor.data ?? {}
          roam({
            ...actor,
            dir: actor.dir ?? 1,
            species: typeof species === 'string' ? species : 'hare',
            activity: actor.walking ? 'walk' : 'idle',
          })
        } else if (gallery.picture(actor)) gallery.draw(world, cache, palette, actor, ticks, plan)
        else if (!hiddenEnd(actor)) {
          const home = homeOf(actor)
          const crowned = actor.kind === 'tree' && !bare.has(setting.variant(actor))
          if (crowned) scene.crowns.push(crownOf(actor))
          landmark(
            world,
            actor.kind === 'tree' ? leaves : clothed,
            seenFrom(actor),
            time,
            interior,
            seed,
            cache,
            plan,
            setting.variant(actor),
            home?.smoke,
            high ? swayAt(actor.x, time, wind) : 0,
          )
          const { kind } = actor
          if (hasDial(kind))
            hands(world, Math.round(actor.x), levelOf(actor), kind, environment.hour, time)
        }
        held.get(actor.id)?.forEach(show)
      }
      const placed = actors.filter(
        (actor) => !visible.has(holderOf(actor) ?? '') && !isPerson(actor) && !glazed(actor),
      )
      const climbs = climbsIn(map, id)
      // What hangs on the wall and what lies on the floor come behind whatever stands in the room.
      for (const actor of placed) if (flat(actor)) show(actor)
      if (interior) drawClimbs(world, palette, cache, climbs, seen)
      for (const actor of placed) if (!flat(actor)) show(actor)
      for (const climb of climbs)
        if (climb.via === 'lift') car(world, climb, landingOf(climb, actors, player))
      // The things people work at stay where they are while everyone is somewhere else.
      for (const { id: owner, activity, ...spot } of places) {
        const actor = present(owner)
        if (!actor || !isPerson(actor)) continue
        if (!actor.walking && actor.activity === activity && actor.x === spot.x && actor.region === id)
          continue
        const away = { ...actor, ...spot, activity, walking: false, greeting: false, working: false }
        const around = surroundings(away)
        people.leave(world, palette, bearingOf(away, around, 0), around)
      }
      // People pass in front of whatever stands along the way, unless they serve behind it.
      for (const actor of actors)
        if (isPerson(actor)) {
          const { bearing, around } = seeing(actor)
          people.draw(world, palette, bearing, around, time)
          if (actor.activity !== 'sleep')
            scene.mouths.push({
              x: bearing.x + bearing.dir * 5,
              y: people.crown(bearing) + 9,
              dir: bearing.dir,
            })
          const { behind } = around
          if (behind && own(behind)) {
            if (behind.kind === 'stall') stallFront(world, Math.round(behind.x), levelOf(behind))
            else if (actor.walking) show(behind)
          }
          held.get(actor.id)?.forEach(show)
        }
      const lanterns: Light[] = []
      // A light shows before its source does, so look further out for lights than for art.
      for (const actor of sim.actors(
        {
          left: x - furthest,
          top: y - furthest,
          right: x + width + furthest,
          bottom: y + height + furthest + overscan,
        },
        id,
      )) {
        if (isPerson(actor) && !entityLights.has(actor.id)) {
          const lantern = people.lantern(bearing(actor))
          // Lanterns on the move have a budget of their own, so no crowd can put out a street.
          if (
            lantern &&
            actor.state?.lit !== false &&
            lanterns.length < lanternLimit &&
            reaches(lantern)
          )
            lanterns.push(lantern)
          continue
        }
        const plan = setting.place(actor, present)
        const glow = entityLights.get(actor.id)
        if (glow) isolated(pure, () => glow(overNight, actor, plan))
        else
          for (const light of shining(actor, plan)) {
            frame.light(light)
            if (!interior && lanternKinds.has(actor.kind)) scene.lamps.push(light)
          }
      }
      for (const animal of life?.fauna ?? []) {
        const paint = options.fauna?.[animal.species]
        if (paint) {
          isolated(front, () => paint(frame, animal))
          continue
        }
        roam(animal)
      }
      if (id === player.region) {
        if (options.hero) isolated(pure, () => options.hero!(overNight))
        else figureOut(world)
        if (!player.water)
          scene.mouths.unshift({ x: player.x + player.dir * 6, y: player.y - 14, dir: player.dir })
      }
      for (const pane of scene.windows)
        if (high) sunbeam(world, pane, environment.hour, (1 - 2 * darkness) * (1 - storm))
      drift(world, cache, tint, scene, 'dust', 'leaves', 'moths', 'pollen', 'breath')
      for (const volume of pools) {
        pool(world, map, volume, seen, time, daylit)
        if (bright)
          isolated(pure, () => {
            // The water covers no more of this layer than the hero in it.
            bright.globalCompositeOperation = 'source-atop'
            pool(pure, map, volume, seen, time, daylit)
          })
      }
      drift(world, cache, tint, scene, 'fish', 'rings')
      if (high && !interior && y + height >= bottom - 36) {
        cache.paint(
          front,
          'plants/' + sward.grass,
          Math.round(x * 1.25),
          bottom - y - 40,
          40,
          (b, l, r) => undergrowth(b, sward, l, r, seed),
        )
      }
      if (options.foreground) isolated(pure, () => options.foreground!(overNight))
      // Dusk and dawn wash the land in the color low in the sky.
      if (!interior && darkness > 0 && darkness < 1) {
        const { ctx } = front
        ctx.globalCompositeOperation = 'source-atop'
        ctx.globalAlpha = Math.sin(Math.PI * darkness) * 0.12
        front.rect(hex(air.colors[6]), 0, 0, width, height)
        ctx.globalAlpha = 1
        ctx.globalCompositeOperation = 'source-over'
      }
      lights.push(...lanterns)
      // Everything drawn so far, the hero included, waits in the dark for a light.
      lamplight.shade(world, lights, gloom, earth)
    })
    isolated(p, () => {
      if (layer) p.ctx.drawImage(layer.canvas, 0, 0)
      lamplight.glow(over, lights, interior ? 0.7 + 0.3 * darkness : darkness, time, high, earth)
      if (bright) p.ctx.drawImage(bright.canvas, 0, 0)
      drift(over, cache, tint, scene, 'fireflies')
      if (darkness > 0.4) for (const [body, eyes] of eyed) shine(over, body, eyes, lights)
      if (!interior) fallingWeather(wet)
      // The line around the hero stays bright, so the dark never swallows her.
      const line = person?.outline ?? heroOutline
      if (id === player.region && !options.hero && line)
        outline(
          over,
          line,
          Math.round(player.x),
          Math.round(player.y),
          player.ground !== null,
          figureOut,
        )
      // A mounted entity is still used from the ground below it, and the mark clears a head and its hat.
      const standing = (actor: PlacedEntity) => {
        if (isPerson(actor)) return Math.min(actor.y, people.crown(bearing(actor)) + 17)
        const plan = setting.place(actor, present)
        return plan?.mount ? undefined : plan?.level
      }
      const target = action && visible.get(action.id)
      // An ecology prompt points at the plant, animal or habitat it would tend.
      const tended =
        action?.ecology && life
          ? [...life.flora, ...life.fauna, ...life.habitats].find((item) => item.id === action.id)
          : undefined
      const prompted = target
        ? { x: target.x, y: standing(target) ?? target.y }
        : tended && { x: tended.x, y: tended.y + 14 }
      const said = sim.bark(seen, id)
      const speaker = said && visible.get(said.id)
      const bubble =
        speaker &&
        speaker.id !== action?.id &&
        bubbleFor(
          said.text,
          Math.round(speaker.x) - x,
          (isPerson(speaker) ? people.crown(bearing(speaker)) : Math.round(speaker.y) - 24) - y,
          p.ctx.canvas,
          prompted && options.markers !== false ? promptAt(prompted.x - x, prompted.y - y) : undefined,
          id === player.region
            ? {
                left: player.x - x - 9,
                right: player.x - x + 9,
                top: player.y - y - 32,
                bottom: player.y - y,
              }
            : undefined,
        )
      for (const actor of options.markers === false ? [] : actors) {
        // A line of speech takes the place of the mark over a head.
        if (bubble && actor === speaker) continue
        const near = action?.id === actor.id
        if (
          near ||
          (actor.label && !endsFlight(map, actor.id)) ||
          actor.grants?.length ||
          actor.kind === 'pickup' ||
          actor.kind === 'checkpoint' ||
          doorsFrom(map, actor.id).length
        )
          marker(over, actor, near, near && !!action?.locked, time, standing(actor))
      }
      if (tended && options.markers !== false) marker(over, tended, true, false, time, tended.y + 14)
      if (bubble) drawBubble(p, cache, bubble)
    })
    if (options.passage) isolated(p, () => transition.draw(p, sim.tick, player.x - x, player.y - y - 16))
  }

  function invalidate() {
    transition.clear()
    clearScenery()
  }
  return {
    travel,
    cancelTravel: transition.clear,
    draw,
    stats: () => cache.stats(),
    get camera(): Readonly<Required<View>> {
      return camera
    },
    setView(view: View | null) {
      if (view) checkView(view)
      transition.clear()
      free = view && { ...view }
    },
    worldToScreen(x: number, y: number) {
      return { x: x - camera.x, y: y - camera.y }
    },
    screenToWorld(x: number, y: number) {
      return { x: x + camera.x, y: y + camera.y }
    },
    setQuality(value: Quality) {
      if (quality !== value) cache.clearEffects()
      quality = value
    },
    setReducedMotion(value: boolean) {
      if (value) transition.clear()
      reduced = value
    },
    invalidate,
    dispose: invalidate,
  }
}
