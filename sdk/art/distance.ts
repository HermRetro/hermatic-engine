import { depthOf, holderOf } from '../world/traits.ts'
import type { PlacedEntity } from '../world/types.ts'
import { chimneys, shining } from './buildings.ts'
import type { ArtCache, Canvas } from './cache.ts'
import { inksOf } from './kinds.ts'
import { landmark, smoke } from './landmarks.ts'
import type { Light } from './light.ts'
import { mountOf } from './mounts.ts'
import type { Foliage, Palette } from './palette.ts'
import { noise, Pixels } from './pixels.ts'
import type { PixelSprite } from '../authoring/build.ts'
import type { Layer, Shade } from './scenery.ts'
import type { Setting } from './setting.ts'
import { hex, mix, nightShade, rgb } from './sky.ts'

/** Parallax of the near shore in every backdrop. Scenery further off passes behind it. */
export const shoreline = 0.46

/** Paints full-size art smaller, in the colors of the distance it stands at. */
class Distant extends Pixels {
  private scale: number
  private tint: (color: string) => string
  private from: { x: number; y: number }

  /** Shrink toward the foot of `from`, drawn at (x, y). */
  constructor(
    ctx: Pixels['ctx'],
    x: number,
    y: number,
    from: PlacedEntity,
    scale: number,
    tint: (color: string) => string,
  ) {
    super(ctx, -x, -y)
    this.from = { x: Math.round(from.x), y: Math.round(from.y) }
    this.scale = scale
    this.tint = tint
  }

  override rect(color: string, x: number, y: number, width = 1, height = 1) {
    if (Math.round(width) < 1 || Math.round(height) < 1) return
    // Rows shrink onto each other, so a veil would blend twice where they meet.
    if (color.length > 7) return
    const { scale } = this
    const dx = Math.round(x) - this.from.x
    const dy = Math.round(y) - this.from.y
    const left = Math.round(dx * scale)
    const top = Math.round(dy * scale)
    const right = Math.max(left + 1, Math.round((dx + Math.round(width)) * scale))
    const bottom = Math.max(top + 1, Math.round((dy + Math.round(height)) * scale))
    super.rect(this.tint(color), left, top, right - left, bottom - top)
  }
}

export interface Prospect {
  p: Pixels
  cache: ArtCache
  setting: Setting
  shades: Record<Layer, Shade>
  /** The palette before the hour changes it, with the leaves of the season, and with its grass and snow. */
  palette: Palette
  leaves: Foliage
  clothed: Foliage
  foam: string
  /** Ambient seconds, for smoke. */
  time: number
  /** The y of the painted horizon. */
  horizon: number
  cx: number
  seed: number
  /** Open water lies behind, so distant land rises from it as islets. */
  open: boolean
  /** Trees grow on the slopes. */
  wooded: boolean
  picture: (entity: PlacedEntity) => PixelSprite | undefined
  glows: (entity: PlacedEntity) => Light[]
}

interface Spot {
  x: number
  y: number
  scale: number
}

/** Where scenery stands on screen. Its ground moves with it at the same parallax. */
function spotOf(view: Prospect, entity: PlacedEntity, holder?: PlacedEntity): Spot {
  const { p, cx, horizon, open, wooded, setting } = view
  const { width } = p.ctx.canvas
  const depth = depthOf(entity)
  const scale = 0.25 + 0.75 * depth
  const lift = mountOf(entity)?.lift ?? 0
  if (holder) {
    const { x, y } = spotOf(view, holder)
    const dx = Math.round(entity.x) - Math.round(holder.x)
    const up = mountOf(entity)!.as === 'stand' ? setting.shape(holder).top(dx) : lift
    return { x: x + Math.round(dx * scale), y: y - Math.round(up * scale), scale }
  }
  const x = Math.round((width / 2) * (1 - depth) + entity.x * depth) - Math.round(cx * depth)
  // Scenery behind a wooded shore needs higher ground to be seen over the trees.
  const rise = 12 + 10 * depth + lift * scale + (!open && wooded && depth < shoreline ? 34 : 0)
  return { x, y: shoreOf(horizon, depth) - Math.round(rise), scale }
}

const shoreOf = (horizon: number, depth: number) => horizon + 6 + Math.round(46 * depth)

function painter(view: Prospect, entity: PlacedEntity, shade: Shade) {
  const depth = depthOf(entity)
  const { near, shore } = view.shades
  const land =
    depth <= shoreline
      ? mix(rgb(near.c.shadow), rgb(shore.c.shore), Math.max(0, (depth - 0.2) / (shoreline - 0.2)))
      : mix(rgb(shore.c.shore), rgb(shore.c.deep), (depth - shoreline) * 0.9)
  const haze = 0.5 * (1 - depth)
  const tint = (color: string) => {
    // Lit glass keeps its color at any hour. Everything else fades into the air and the night.
    const full = rgb(color)
    const faded = shining.has(color)
      ? mix(full, land, haze * 0.25)
      : mix(shade.night ? nightShade(full, shade.night) : full, land, haze)
    return hex(faded)
  }
  return { land: hex(land), tint }
}

// The rise the scenery stands on: an islet in open water, or a spur of the hills that runs out of view.
function knoll(
  p: Pixels,
  view: Prospect,
  { half, reach, base, scale }: { half: number; reach: number; base: number; scale: number },
  land: string,
) {
  const { open, wooded, seed, shades } = view
  const { height } = view.p.ctx.canvas
  const rim = hex(mix(rgb(land), rgb(shades.near.c.ridge), 0.45))
  const top = (dx: number) => {
    const u = Math.abs(dx) - half - 3
    if (u <= 0) return 0
    if (open) return Math.round(base * (u / (reach - half - 6)) ** 1.4 + noise(dx >> 2, seed + 40))
    // A long uneven ridge, one side steeper than the other.
    const lean = dx < 0 ? 0.8 : 1.15
    const roll = Math.min(1, u / 30) * (4 * Math.sin(dx / 19 + seed) + 2 * Math.sin(dx / 7))
    return Math.max(
      0,
      Math.round(lean * (u * 0.16 + (u * u) / 300) + roll + noise(dx >> 2, seed + 40) * 2),
    )
  }
  for (let dx = -reach; dx <= reach; dx++) {
    const y = top(dx)
    if (open && y >= base) continue
    p.rect(land, dx, y, 1, open ? base - y : height)
    if (dx < half * 0.4) p.rect(rim, dx, y)
    if (!wooded || Math.abs(dx) < half + 6 || dx % 5 || noise(dx, seed + 41) < 0.35) continue
    const tall = Math.round((7 + noise(dx, seed + 42) * 17) * scale)
    for (let j = 0; j < tall; j += 2) {
      const w = Math.floor((j + 2) / 6)
      p.rect(land, dx - w, y - tall + j, 2 * w + 1, 3)
    }
  }
  if (open) {
    p.rect(view.foam, -reach + 2, base, 2 * reach - 3)
    p.rect(view.foam, -reach * 0.6, base + 3, reach * 0.8)
  }
}

/** Paint one piece of scenery and return its lights, all in screen pixels. */
export function drawDistant(view: Prospect, entity: PlacedEntity, holder?: PlacedEntity): Light[] {
  const { p, cache, setting, palette, seed, open } = view
  const depth = depthOf(entity)
  const spot = spotOf(view, entity, holder)
  const { x, y, scale } = spot
  const shade = view.shades[depth < shoreline ? 'near' : 'shore']
  const base = shoreOf(view.horizon, depth) - y
  const [left, right] = setting.shape(entity).span
  const half = Math.ceil(Math.max(-left, right) * scale)
  const room = p.ctx.canvas.height - y
  const flank = holder
    ? 4
    : open
      ? 40
      : Math.ceil(150 * (Math.sqrt(0.0256 + (room + 6) / 60) - 0.16)) + 6
  const reach = half + flank
  const above = Math.ceil(196 * scale)
  if (x + reach < 0 || x - reach > p.ctx.canvas.width) return []
  const { land, tint } = painter(view, entity, shade)
  const paint = (ctx: Pixels['ctx'], ox: number, oy: number) => {
    if (!holder) knoll(new Pixels(ctx, -ox, -oy), view, { half, reach, base, scale }, land)
    const brush = new Distant(ctx, ox, oy, entity, scale, tint)
    const art = view.picture(entity)
    if (art) {
      const rows = art.frames[0]
      brush.sprite(
        rows,
        inksOf(art, palette),
        Math.round(entity.x) - Math.floor(rows[0].length / 2),
        Math.round(entity.y) - rows.length,
        entity.dir === -1,
      )
    } else
      landmark(
        brush,
        entity.kind === 'tree' ? view.leaves : view.clothed,
        entity,
        0,
        false,
        seed,
        undefined,
        null,
        setting.variant(entity),
      )
  }
  const { lit, variant } = entity.state ?? {}
  const id = [
    'far',
    view.leaves.grass,
    entity.id,
    variant,
    lit,
    shade.tone,
    view.shades.shore.tone,
  ].join('/')
  const height = above + (holder ? 8 : open ? base + 8 : room)
  const tile = cache.tile(p, id, 2 * reach + 1, height, (canvas: Canvas) =>
    paint(canvas.getContext('2d') as Pixels['ctx'], reach, above),
  )
  if (tile) p.ctx.drawImage(tile, x - reach, y - above)
  else paint(p.ctx, x, y)
  const flue =
    lit === false || view.picture(entity) ? undefined : chimneys[setting.variant(entity) ?? entity.kind]
  if (flue) smoke(new Pixels(p.ctx, -x, -y), 0, 0, view.time, flue, { scale, color: tint('#fff4ca') })
  return view.glows(entity).map((light) => ({
    ...light,
    x: x + (light.x - entity.x) * scale,
    y: y + (light.y - entity.y) * scale,
    radius: light.radius * scale,
  }))
}

/** Back to front, with anything held painted after what holds it. */
export function inDepth(entities: PlacedEntity[]) {
  return entities.sort(
    (a, b) => depthOf(a) - depthOf(b) || Number(!!holderOf(a)) - Number(!!holderOf(b)),
  )
}
