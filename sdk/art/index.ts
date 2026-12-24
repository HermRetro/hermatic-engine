import { passageLayer, type Passage } from './transition.ts'
export type { TransitionStyle, TransitionFrame, Passage } from './transition.ts'
import type { Action, Simulation } from '../simulation/index.ts'
import type { Animal, EcologyFrame, Plant } from '../ecology/types.ts'
import type { Bounds, CompiledWorld, PlacedEntity, Region } from '../world/index.ts'
import type { HeroArt } from '../authoring/build.ts'
import { snowLine } from '../simulation/conditions.ts'
import { defaultRadius } from '../world/spatial.ts'
import { authored, depthOf, holderOf, indoors, poolsIn } from '../world/traits.ts'
import { ArtCache, Overlay, type Canvas } from './cache.ts'
import { figure, hero, heroOutline } from './actors.ts'
import { panes as openings } from './buildings.ts'
import { drawDistant, inDepth, shoreline, type Prospect } from './distance.ts'
import { critter, prints, shrub, snowcap, snowfall } from './ecology.ts'
import { Gallery, heroOf } from './kinds.ts'
import { landmark, marker, variantOf } from './landmarks.ts'
import { outline } from './outline.ts'
import { Undercroft } from './pillars.ts'
import { Setting } from './setting.ts'
import { beside, chasmMist, pool, tidalWater } from './water.ts'
import { candle, crystal, Lamplight, lightLimit, lightRadius, reachOf, type Light } from './light.ts'
import { overrides, paletteFor, type Palette } from './palette.ts'
import { noise, Pixels } from './pixels.ts'
import { Horizon, undergrowth, vista, waters, type Backdrop } from './scenery.ts'
import { Room } from './rooms.ts'
import { airOf, Heavens, hex, hourPalette } from './sky.ts'
import { terrain } from './terrain.ts'
import type { Placement } from './placement.ts'
import type { Indoors } from './support.ts'

export * from './footing.ts'
export * from './placement.ts'
export { groundFor, footprint, bearings, inspectSupport, type Indoors } from './support.ts'

export { hero, villager, wildlife } from './actors.ts'
export { landmark, landmarkKinds, landmarkVariants, marker } from './landmarks.ts'
export { createAudio, type Cue, type CueOptions } from './audio.ts'
export { palettes, type Palette } from './palette.ts'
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
  /** Draw the animals of an ecology by species, in place of the built-in hare. */
  fauna?: Record<string, (frame: ArtFrame, animal: Animal) => void>
  hero?: (frame: ArtFrame) => void
  background?: (frame: ArtFrame) => void
  foreground?: (frame: ArtFrame) => void
}

function clamp(n: number, min = 0, max = 1) {
  return Math.max(min, Math.min(max, n))
}

// The lights a built-in kind gives off, standing on its base.
function glows(
  entity: PlacedEntity,
  plan: Placement | null | undefined,
  interior: Indoors,
  seed: number,
): Light[] {
  const { kind, x, state } = entity
  if (state?.lit === false) return []
  const base = plan?.level ?? entity.y
  switch (kind) {
    case 'lamp':
      // Off its post, a lamp is only its lantern.
      return [{ x, y: base - (plan?.mount && plan.mount.as !== 'stand' ? 7 : 41), radius: 52 }]
    case 'lantern':
      return [{ x, y: base - 7, radius: 46 }]
    case 'tower':
    case 'beacon':
      return [{ x, y: base - 108, radius: 76, color: candle, power: 1.2 }]
    case 'house':
    case 'door':
    case 'tavern':
      // Indoors a house is a plain door.
      if (interior && kind !== 'tavern') return []
      return openings[variantOf(entity, interior, seed) ?? kind].map(([dx, up, radius]) => ({
        x: x + dx,
        y: base - up,
        radius,
        power: 0.65,
      }))
    case 'pickup':
      if (state?.variant === 'coin') return []
      return [{ x, y: base - 11, radius: 22, color: crystal, power: 0.55, flicker: 0.5 }]
    case 'campfire':
      return [{ x, y: base - 10, radius: 70, power: 1.26, flicker: 2, embers: 6 }]
    default:
      return []
  }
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
  let walls: Room | undefined
  const paintOf = (actor: PlacedEntity) => entityArtists.get(actor.id) ?? artists.get(actor.kind)
  const lamplight = new Lamplight(cache)
  const heavens = new Heavens()
  const horizon = new Horizon()
  const stage = new Overlay()

  function clearScenery() {
    last = undefined
    cachedMap = undefined
    cache.clear()
    lamplight.clear()
    heavens.clear()
    horizon.clear()
    stage.clear()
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
    const { left, top, right, bottom } = region.bounds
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
      walls =
        region.kind === 'interior' ? new Room(map, region, seed, setting.fronted(id), chosen) : undefined
    }
    // Look ahead of the hero's motion as World 4-04 does.
    const lead = reduced ? 0 : player.vx * 0.15
    const follow = Math.min(player.lastFloor, player.y + height * 0.45)
    const target = {
      x: clamp(player.x - width / 2 + lead, left, right - width),
      y: clamp(follow - height * 0.73, top, bottom - height),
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
      ease(
        target,
        player,
        region.bounds,
        !previous || moved || reduced || elapsedTicks > 30,
        elapsedTicks,
      )
    checkView(view)
    const x = Math.round(view.x)
    const y = Math.round(view.y)
    const high = quality === 'high'
    const interior = indoors(region)
    cache.begin(width, height, high, !!interior, previous ? x - previous.x : 0)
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
    const rain = interior ? 0 : wet
    const storm = Math.max(wet, life?.climate.snowIntensity ?? 0)
    const air = airOf(palette, environment, storm, chosen)
    const tint = hourPalette(palette, air)
    // The night falls on the land and everyone on it. The sky and the open water
    // behind keep their own colors, so after dark the land gets a layer to itself.
    const layer = interior || !darkness ? null : stage.begin(canvas)
    const front = layer ? new Pixels(layer) : p
    const world = new Pixels(front.ctx, x, y)
    const over = new Pixels(p.ctx, x, y)
    const lights: Light[] = []
    const frame: ArtFrame = {
      pixels: world,
      sim,
      region,
      camera,
      palette,
      quality,
      time,
      ecology: life,
      light(light) {
        light = { ...light, radius: Math.min(lightRadius, light.radius) }
        const reach = reachOf(light)
        // A light that is not a number anywhere fails these comparisons too.
        if (
          lights.length < lightLimit &&
          reach > 0 &&
          light.x + reach > x &&
          light.x - reach < x + width &&
          light.y + reach > y &&
          light.y - reach < y + height
        )
          lights.push(light)
      },
    }
    if (id === player.region) frame.light(carried(player.x, player.y))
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
    // Whatever wets the land lies under the night with it, so it keeps the day's colors.
    const daylit = air.night ? hourPalette(palette, { ...air, night: 0 }) : tint
    const shining = (actor: PlacedEntity, plan: Placement | null | undefined) =>
      entityLights.has(actor.id) || paintOf(actor) || gallery.picture(actor)
        ? []
        : glows(actor, plan, interior, seed)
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
    p.ctx.imageSmoothingEnabled = front.ctx.imageSmoothingEnabled = false
    if (interior) {
      const ground = (at: number) => undercroft.floor(at, walls!.floor - 60)
      walls!.paint(p, cache, palette, x, y, ground)
      const glass = { p: world, cache, heavens, horizon, environment, storm }
      walls!.windows(glass, x, x + width)
      for (const lamp of walls!.lamps(x, x + width, ground)) frame.light(lamp)
    } else {
      const shades = horizon.shades(palette, air.night)
      const level = Math.round(height * 0.56 - (water === 'open' ? (tide - 0.5) * 12 : 0))
      const prospect: Prospect = {
        p,
        cache,
        setting,
        shades,
        palette,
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
      vista(
        {
          p,
          heavens,
          air,
          seed,
          tint,
          strips: cache,
          shades,
          cx: x,
          horizon: level,
          time,
          high,
          beyond: () => prospects(false),
        },
        backdrop,
        region.theme === 'forest',
      )
      prospects(true)
      flood(p, tint)
    }
    if (options.background) isolated(front, () => options.background!(frame))
    terrain(front, cache, map, region, undercroft, palette, seed, x, y, high)
    // Posts that go down past the waterline stand in the water, not before it.
    if (!interior)
      for (const { x: middle, half, top: from, bottom: foot } of undercroft.within(
        x,
        x + width,
        y + height,
      ).pillars)
        if (foot >= bottom && from - y < brink)
          flood(front, daylit, middle - half - 1, middle + half + 2)
    isolated(front, () => {
      if (life) {
        if (!interior && life.climate.snow > snowLine)
          snowcap(world, map, id, seen, life.climate.snow, seed)
        prints(world, life.tracks)
        for (const plant of life.flora) {
          const paint = options.flora?.[plant.species]
          if (paint) isolated(front, () => paint(frame, plant))
          else shrub(world, palette, plant)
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
      const show = (actor: PlacedEntity) => {
        const paint = paintOf(actor)
        const plan = setting.place(actor, present)
        if (paint) isolated(front, () => paint(frame, actor, plan))
        else if (gallery.picture(actor)) gallery.draw(world, cache, palette, actor, ticks, plan)
        else landmark(world, palette, actor, time, interior, seed, cache, plan)
        held.get(actor.id)?.forEach(show)
      }
      for (const actor of actors) if (!visible.has(holderOf(actor) ?? '')) show(actor)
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
        const plan = setting.place(actor, present)
        const glow = entityLights.get(actor.id)
        if (glow) isolated(front, () => glow(frame, actor, plan))
        else for (const light of shining(actor, plan)) frame.light(light)
      }
      for (const animal of life?.fauna ?? []) {
        const paint = options.fauna?.[animal.species]
        if (paint) isolated(front, () => paint(frame, animal))
        else critter(world, animal, time)
      }
      if (id === player.region) {
        if (options.hero) isolated(front, () => options.hero!(frame))
        else figureOut(world)
      }
      for (const volume of pools) pool(world, map, volume, seen, time, daylit)
      if (high && !interior && y + height >= bottom - 36) {
        cache.paint(front, 'plants', Math.round(x * 1.25), bottom - y - 40, 40, (b, l, r) =>
          undergrowth(b, palette, l, r, seed),
        )
      }
      if (options.foreground) isolated(front, () => options.foreground!(frame))
      // Dusk and dawn wash the land in the color low in the sky.
      if (!interior && darkness > 0 && darkness < 1) {
        const { ctx } = front
        ctx.globalCompositeOperation = 'source-atop'
        ctx.globalAlpha = Math.sin(Math.PI * darkness) * 0.12
        front.rect(hex(air.colors[6]), 0, 0, width, height)
        ctx.globalAlpha = 1
        ctx.globalCompositeOperation = 'source-over'
      }
      // Everything drawn so far, the hero included, waits in the dark for a light.
      lamplight.shade(world, lights, interior ? 0.2 + 0.3 * darkness : darkness * 0.68)
    })
    isolated(p, () => {
      if (layer) p.ctx.drawImage(layer.canvas, 0, 0)
      lamplight.glow(over, lights, interior ? 0.7 + 0.3 * darkness : darkness, time, high)
      if (rain) {
        p.ctx.globalAlpha = rain
        weather(p, time, seed, high)
        p.ctx.globalAlpha = 1
      }
      if (life && !interior && life.climate.snowIntensity > 0) snowfall(p, life, time, seed, high)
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
      if (options.markers === false) return
      // A mounted entity is still used from the ground below it.
      const standing = (actor: PlacedEntity) => {
        const plan = setting.place(actor, present)
        return plan?.mount ? undefined : plan?.level
      }
      for (const actor of actors) {
        const near = action?.id === actor.id
        if (
          near ||
          actor.label ||
          actor.grants?.length ||
          actor.kind === 'pickup' ||
          actor.kind === 'checkpoint' ||
          map.connections(actor.id).length
        )
          marker(over, actor, near, near && !!action?.locked, time, standing(actor))
      }
      // An ecology prompt points at the plant, animal or habitat it would tend.
      if (action?.ecology && life) {
        const { id } = action
        const target = [...life.flora, ...life.fauna, ...life.habitats].find((item) => item.id === id)
        if (target) marker(over, target, true, false, time, target.y + 14)
      }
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
