import { $, motion } from '../shared.js'
import { clamp, lerp } from '../math.js'
import { currentFrame, idleUpdate } from '../character/girl.js'
import { ledges, regions, start } from './atlas.js'
import { terrain } from './terrain.js'
import { effects } from './effects.js'
import { landscape } from './landscape.js'
import { air, objects } from './objects.js'
import { follow } from './camera.js'

const scene = $('#scene'),
  layer = $('#game'),
  ctx = layer.getContext('2d')
const avatar = $('#avatar'),
  ink = avatar.getContext('2d')
const sky = $('#F canvas')
const view = { x: 220, y: 238, moved: false, warp: -1 }
let layout, art, background, frame, spark, theme
let time = 0,
  still = 0

export function resize(game, variant, reset = false) {
  if (reset) {
    Object.assign(view, { x: 220, y: 238, moved: game.checkpoint !== start, warp: -1 })
    idleUpdate(0, 1, false, time, false)
  }
  theme = variant
  const ratio = scene.clientWidth / scene.clientHeight
  const phone = ratio < 1
  const H = phone ? 370 : 320,
    W = Math.max(1, Math.round(H * ratio))
  const scale = Math.min(W, 615) / 440
  const sizeInfo = { W, H, phone, scale, night: variant === 1 }
  layout = sizeInfo
  scene.classList.toggle('phone', phone)
  layer.width = W
  layer.height = H
  ctx.imageSmoothingEnabled = false
  background = landscape(layout, sky.getContext('2d'))
  art = terrain(
    layout,
    ledges.map((p) => ({
      w: Math.max(1, Math.round((p.right - p.left) * scale)),
      bank: p.solid,
      region: p.region,
      accent: regions[p.region].accent,
    })),
  )
  avatar.width = avatar.height = 104
  const size = ((phone ? 0.42 : 0.56) * 104 * scene.clientHeight) / H
  avatar.style.width = avatar.style.height = size + 'px'
  frame = spark = null
}

export function paint(g, dt, event) {
  const { W, H, phone, scale } = layout
  const h = g.hero
  const reduced = motion.matches
  time += dt
  const t = reduced ? 0 : time
  follow(view, g, dt, W / scale, reduced)
  const moving = Math.abs(h.vx) > 1 || (!h.ground && !h.climbing) || (h.climbing && h.vy < 0)
  still = moving ? 0 : still + dt
  const origin = H * (phone ? 0.53 : 0.57)
  const baseline = lerp(phone ? 248 : 238, origin, clamp(Math.abs(view.x - 220) / 210, 0, 1))
  const X = (x) => Math.round(W / 2 + (x - view.x) * scale)
  const Y = (y) => Math.round(baseline + y - view.y)
  const x = X(h.x),
    y = Y(h.y)
  const night = theme === 1 || (theme === null && view.x > 4550)
  layout.night = night
  scene.classList.toggle('night', night)
  background({ x: view.x - 220, y: view.y }, t, theme, g.secret, g.restored)
  ctx.clearRect(0, 0, W, H)
  const offset = Math.round((220 - view.x) * scale * 0.83)
  const titleY = Y(238) - (phone ? 248 : 238)
  if (Math.abs(offset) < W) {
    ctx.globalAlpha = Math.abs(x - W / 2 - offset) < W * 0.25 && y < H * 0.5 ? 0.3 : 1
    ctx.drawImage(art.title, offset, titleY)
    ctx.globalAlpha = 1
  }
  const platforms = []
  for (const s of g.ledges) {
    const left = X(s.left),
      top = Y(s.y),
      w = art.islands[s.id].width
    if (left + w < -44 || left > W + 44 || top < -40 || top > H + Math.max(135, s.ladder)) continue
    const p = {
      source: s,
      x: X(s.x),
      left,
      w,
      y: top,
      coin: s.coin && !g.coins.has(s.id) ? X(s.x) : null,
      flag: s.flag ? X(s.right - 16) : null,
    }
    platforms.push(p)
    objects(ctx, p, g, t, !reduced)
  }
  for (const p of platforms) {
    const s = p.source
    if (s.hidden) ctx.globalAlpha = clamp((154 - Math.abs(h.x - s.x)) / 75, 0.06, 1)
    ctx.drawImage(art.islands[s.id], p.left, p.y - 10)
    ctx.globalAlpha = 1
  }
  if ((event === 'coin' || event === 'cart') && !reduced) spark = { x: h.x, y: h.y - 25, at: time }
  const burst = spark ? { x: X(spark.x), y: Y(spark.y) } : null
  effects(ctx, layout, platforms, t, burst, spark ? time - spark.at : 0, g.phase === 'won', { x, y })
  air(ctx, layout, t, { x, y }, g.region === 0, reduced, still)
  const walk = moving || event === 'win' ? 1 : 0
  idleUpdate(dt, walk, event === 'win', time, false)
  const image = currentFrame({ jump: !h.ground && !h.climbing, dy: h.vy }, walk, h.landing, time)
  if (frame !== image) {
    ink.clearRect(0, 0, 104, 104)
    ink.drawImage(image, 0, 0)
    frame = image
  }
  avatar.hidden = g.phase === 'fallen'
  avatar.style.left = (x / W) * 100 + '%'
  avatar.style.top = (y / H) * 100 + '%'
  avatar.style.transform = 'translate(-50%,-90.385%) scaleX(' + -h.dir + ')'
}
