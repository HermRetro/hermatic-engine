import { $, motion } from '../shared.js'
import { sunset, shiftSky } from '../scene/sunset.js'
import { currentFrame, idleUpdate } from '../character/girl.js'
import { coinX, width, flagX } from './game.js'
import { terrain } from './terrain.js'
import { effects } from './effects.js'

const scene = $('#scene')
const layer = $('#game')
const ctx = layer.getContext('2d')
const avatar = $('#avatar')
const ink = avatar.getContext('2d')
let layout, art, platforms
let time = 0,
  spark,
  frame

// Project world coordinates only when drawing. Rotation never alters a jump.
function project(game) {
  const { X, Y, W } = layout
  return game.ledges.map((ledge) => {
    const left = ledge.left === 0 ? 0 : X(ledge.left)
    const right = ledge.right === width ? W : X(ledge.right)
    return {
      left,
      w: Math.round(right - left),
      x: (left + right) / 2,
      y: Math.round(Y(ledge.y)),
      bank: left === 0 || right === W,
      flag: Math.round(X(flagX)),
      coin: ledge.coin ? Math.round(X(coinX(ledge))) : null,
    }
  })
}

function measure(variant) {
  const ratio = scene.clientWidth / scene.clientHeight
  const phone = ratio < 1
  const H = phone ? 370 : 320,
    W = Math.round(H * ratio)
  const span = Math.min(W, 615)
  const X = (x) => W / 2 + ((x - width / 2) * span) / width
  const Y = (y) => y + (phone ? 10 : 0)
  return { W, H, phone, X, Y, night: variant === 1 }
}

export function resize(game, variant) {
  if (!game.started && time > 0) idleUpdate(0, 1, false, time, false)
  layout = measure(variant)
  const { W, H, phone } = layout
  scene.classList.toggle('phone', phone)
  scene.classList.toggle('night', layout.night)
  layer.width = W
  layer.height = H
  ctx.imageSmoothingEnabled = false
  sunset({ phone, pad: 0, rise: 0, stage: { width: W, height: H } }, variant)
  platforms = project(game)
  art = terrain(layout, game.index > 0, platforms)
  avatar.width = avatar.height = 104
  const size = ((phone ? 0.42 : 0.56) * 104 * scene.clientHeight) / H
  avatar.style.width = avatar.style.height = size + 'px'
  frame = null
  spark = null
}

export function paint(game, dt, event) {
  const { X, Y, W, H, phone } = layout
  time += dt
  const fx = motion.matches ? 0 : time
  shiftSky(0, fx)
  const { hero, phase } = game
  const x = X(hero.x),
    y = Y(hero.y)
  if (event === 'coin' && !motion.matches) spark = { x, y: y - 25, at: time }
  ctx.clearRect(0, 0, W, H)
  ctx.globalAlpha = game.started && game.index > 0 && y < 125 ? 0.34 : 1
  ctx.drawImage(art.title, 0, 0)
  ctx.globalAlpha = 1
  if (game.index === 2) platforms = project(game)
  else
    platforms.forEach((p, i) => {
      if (!game.ledges[i].coin) p.coin = null
    })
  platforms.forEach((p, i) => ctx.drawImage(art.islands[i], Math.round(p.left), p.y - 10))
  effects(ctx, layout, platforms, fx, spark, spark ? time - spark.at : 0, phase === 'won' && !hero.vx, {
    x,
    y,
  })

  const moving = !hero.ground || Math.abs(hero.vx) > 1
  const walk = moving || event === 'dance' ? 1 : 0
  idleUpdate(dt, walk, event === 'dance', time, false)
  const image = currentFrame({ jump: !hero.ground, dy: hero.vy }, walk, hero.landing, time)
  if (frame !== image) {
    ink.clearRect(0, 0, 104, 104)
    ink.drawImage(image, 0, 0)
    frame = image
  }
  avatar.hidden = phase === 'fallen'
  avatar.style.left = (x / W) * 100 + '%'
  avatar.style.top = (y / H) * 100 + '%'
  avatar.style.transform = 'translate(-50%,-90.385%) scaleX(' + -hero.dir + ')'
  const messageY = game.index ? H * 0.314 : H * (phone ? 0.39 : 0.464)
  scene.classList.toggle(
    'obscured',
    Math.abs(x - W / 2) < W * 0.21 && y > messageY - 10 && y < messageY + 52,
  )
}
