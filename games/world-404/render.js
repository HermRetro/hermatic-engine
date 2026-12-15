import { skyFor } from './nature/sky.js'
import { setTime, forecastAt } from './nature/simulation.js'
import { lighting } from './lighting/index.js'
import { pool } from './regions/lantern-hollow.js'
import { decorations } from './scenery.js'
import { underLake } from './hollow/life.js'
import { doorway, cutaway } from '../../engine/physics/doorway.js'
import { followRoom, paintInterior, trailDoors } from './interiors/render.js'
import { $, motion } from './shared.js'
import { currentFrame, idleUpdate } from './character/girl.js'
import { sunset, shiftSky } from './scene/sunset.js'
import { floorAt, sceneryLocations, coinX, coinY, spawnX, regionAt } from './atlas.js'
import { visibleCoin } from './game.js'
import { terrain } from './terrain.js'
import { effects } from './effects.js'
import { landscape } from './landscape.js'
import { air, objects } from './objects.js'
import { follow, opening } from './camera.js'

const scene = $('#scene'),
  layer = $('#game'),
  ctx = layer.getContext('2d')
const avatar = $('#avatar'),
  ink = avatar.getContext('2d')
const lakeDepths = underLake()
const crossDoor = doorway(floorAt)
const view = { x: 0, y: 239, warp: -1 }
let layout, title, background, frame, spark
let activeGame,
  submerged = false
const optics = lighting(ctx, avatar, () => {
  if (activeGame) paint(activeGame, 0, null)
})
let time = 0,
  still = 0
export function resize(game, reset = false) {
  if (reset) idleUpdate(0, 1, false, time, false)
  const ratio = scene.clientWidth / scene.clientHeight
  const phone = ratio < 1,
    H = phone ? 370 : 320
  const W = Math.max(142, Math.min(1560, Math.round(H * ratio)))
  layout = { W, H, phone, night: game.world.zones[game.region].night > 0.5 }
  scene.classList.toggle('phone', phone)
  scene.classList.toggle('night', layout.night)
  layer.width = W
  layer.height = H
  ctx.imageSmoothingEnabled = false
  sunset({ phone, pad: 0, rise: 0, stage: { width: W, height: H } }, Number(layout.night))
  background ??= landscape()
  title = terrain(layout)
  avatar.width = avatar.height = 104
  const size = ((phone ? 0.42 : 0.5) * 104 * scene.clientHeight) / H
  avatar.style.width = avatar.style.height = size + 'px'
  frame = spark = null
  view.warp = -1
}
export function paint(g, dt, event) {
  activeGame = g
  layout.night = g.world.zones[g.region].night > 0.5
  scene.classList.toggle('night', layout.night)
  const { W, H, phone } = layout
  const h = g.hero,
    reduced = motion.matches
  time += dt
  const t = reduced ? 0 : time
  const moving = Math.abs(h.vx) > 1 || !h.ground
  still = moving ? 0 : still + dt
  avatar.hidden = !!g.room && g.room.scope !== null
  const baseline = phone ? 248 : 239
  const edge = crossDoor(g, view, baseline, dt, reduced, event)
  ctx.clearRect(0, 0, W, H)
  prepareHero(h, dt, moving, event, t)
  let pos,
    clip = null
  if (g.room) {
    scene.classList.remove('at-bridge')
    followRoom(view, g, dt, layout, reduced)
    if (edge) {
      const outside = { ...g, room: null, hero: { ...h, x: h.x + edge.dx, y: h.y + edge.dy } }
      paintOutside(
        outside,
        { x: view.x + edge.dx, y: view.y + edge.dy + baseline },
        t,
        null,
        reduced,
        false,
      )
      scene.classList.remove('at-bridge')
      clip = cutaway(ctx, layout, edge, view)
    } else shiftSky(0, t, g.room.outside - opening(W), skyFor(g.world.zones[g.region], reduced))
    pos = paintInside(view, g, t, reduced, true, clip)
  } else {
    follow(view, g, dt, W, reduced)
    pos = paintOutside(g, view, t, event, reduced)
    if (edge) {
      const local = { x: view.x - edge.dx, y: view.y - baseline - edge.dy }
      const inside = { ...g, room: edge.room, hero: { ...h, x: h.x - edge.dx, y: h.y - edge.dy } }
      clip = cutaway(ctx, layout, edge, local)
      paintInside(local, inside, t, reduced, false, clip)
    }
  }
  if (edge) ctx.restore()
  if (pos) positionHero(h, pos.x, pos.y)
}
function paintInside(view, g, t, reduced, visible, clip) {
  optics.begin()
  const pos = paintInterior(ctx, view, g, layout, t)
  optics.finish(
    g,
    layout,
    Math.round(view.x),
    Math.round(view.y),
    t,
    reduced,
    visible ? pos : null,
    frame,
    clip,
  )
  return pos
}
// The development map frame shares the outdoor painter, with a free camera.
export function paintMap(g, ox, oy, W, H, settings) {
  setTime(g.world, settings)
  g.region = regionAt(ox + W / 2)
  const night = g.world.zones[g.region].night > 0.5
  if (!layout || layout.W !== W || layout.H !== H || layout.night !== night) {
    layout = { W, H, phone: false, night, map: true }
    layer.width = W
    layer.height = H
    sunset({ phone: false, pad: 0, rise: 0, stage: { width: W, height: H } }, Number(night))
    background = landscape()
  }
  ctx.clearRect(0, 0, W, H)
  paintOutside(g, { x: ox, y: oy + 239 }, 1.2, null, true, false)
}

function paintOutside(g, view, t, event, reduced, visible = true) {
  optics.begin()
  const { W, H, phone } = layout
  const h = g.hero
  const ox = Math.round(view.x),
    oy = Math.round(view.y - (phone ? 248 : 239))
  const X = (x) => Math.round(x) - ox,
    Y = (y) => Math.round(y) - oy
  const x = X(h.x),
    y = Y(h.y)
  shiftSky(0, t, ox - opening(W), skyFor(forecastAt(g.world, ox + W / 2), reduced && !layout.map))
  const offset = Math.round((opening(W) - view.x) * 1.55 + (spawnX - h.x) * 1.44)
  const atBridge = !g.trail && !h.climbing && Math.abs(offset) < W
  scene.classList.toggle('at-bridge', atBridge && Math.abs(offset) < W * 0.52)
  if (atBridge) ctx.drawImage(title, offset, 0)
  $('#message').style.left = 50 + (offset * 100) / W + '%'
  // The lake stays under the bridge as the camera descends below the horizon.
  if ((oy > 0 || layout.map) && oy < 304 && ox < 345 && ox + W > 157) {
    ctx.save()
    ctx.beginPath()
    ctx.rect(157 - ox, 239 - oy, 188, 65)
    ctx.clip()
    if (layout.map) {
      const waterY = Math.round(H * 0.72)
      ctx.drawImage($('#F canvas'), 0, waterY, W, H - waterY, 0, 239 - oy, W, 65)
    } else ctx.drawImage($('#F canvas'), 0, -oy)
    ctx.restore()
  }
  background(ctx, g, t, ox, oy, W, H)
  lakeDepths(ctx, g, t, ox, oy, W, H)
  decorations(ctx, ox, oy, W, H, t)
  trailDoors(ctx, g, t, ox, oy, W)
  const platforms = []
  for (const s of sceneryLocations(ox - 114, ox + W + 114)) {
    if (visibleCoin(g, s)) {
      const cx = X(coinX(s))
      if (cx > -14 && cx < W + 14) platforms.push({ coin: cx, y: Y(coinY(s)), flag: null })
    }
    if (
      s.shaft ||
      X(s.x) < -114 ||
      X(s.x) > W + 114 ||
      Y(s.y) < -30 ||
      Y(s.y) > H + Math.max(225, s.ladder)
    )
      continue
    const p = { source: s, x: X(s.x), left: X(s.left), w: s.right - s.left, y: Y(s.y) }
    objects(ctx, p, g, t, !reduced)
    if (s.flag) platforms.push({ flag: X(s.right - 22), y: p.y, coin: null })
  }
  if ((event === 'coin' || event === 'cart' || event === 'relic') && !reduced)
    spark = { x: h.x, y: h.y - 25, at: time }
  const burst = spark ? { x: X(spark.x), y: Y(spark.y) } : null
  effects(ctx, layout, platforms, t, burst, spark ? time - spark.at : 0, g.phase === 'won', { x, y })
  if (visible) air(ctx, t, { x, y }, reduced, still)
  optics.finish(g, layout, ox, oy, t, reduced, visible ? { x, y } : null, frame)
  return { x, y }
}
function prepareHero(h, dt, moving, event, t) {
  const walk = moving || event === 'win' ? 1 : 0
  idleUpdate(dt, walk, event === 'win', time, false)
  const image = currentFrame({ jump: !h.ground && !h.climbing, dy: h.vy }, walk, h.landing, time)
  if (frame !== image || submerged || h.swimming) {
    ink.clearRect(0, 0, 104, 104)
    ink.drawImage(image, 0, 0)
    frame = image
    submerged = !!h.swimming
    if (submerged) {
      const top = Math.max(0, Math.round(94 + (pool.top - h.y) / (layout.phone ? 0.42 : 0.5)))
      ink.save()
      ink.globalCompositeOperation = 'source-atop'
      ink.fillStyle = '#218db547'
      ink.fillRect(0, top, 104, 104 - top)
      ink.fillStyle = '#94ffe745'
      for (let y = top; y < 104; y += 14)
        ink.fillRect(42 + Math.round(20 * Math.sin(t * 2 + y)), y, 22, 2)
      ink.restore()
    }
  }
}
function positionHero(h, x, y) {
  const { W, H } = layout
  avatar.style.left = (x / W) * 100 + '%'
  avatar.style.top = (y / H) * 100 + '%'
  avatar.style.transform = 'translate(-50%,-90.385%) scaleX(' + -h.dir + ')'
}
