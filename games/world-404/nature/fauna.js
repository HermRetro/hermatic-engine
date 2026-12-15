import { ink, cream, peach } from '../brush.js'
import { floorAt, regionAt } from '../atlas.js'
import { emit } from '../lighting/lights.js'
import { gold } from '../../../engine/rendering/batch.js'

const S = Math.sin
// Animals face left in local coordinates. Flip around their feet so motion
// does not change the position of the shadow or move a burrow.
export function critter(b, kind, t, mode = 'rest', moving = false) {
  const { d, disk, line } = b
  const leg = moving ? Math.round(2 * S(t * 18)) : 0
  if (kind === 'fox') {
    const coat = '#dc7745',
      shade = '#9e4750'
    line(shade, 6, -6, 16, -8 + leg, 5)
    line(coat, 6, -8, 16, -10 + leg, 4)
    line(cream, 16, -10 + leg, 20, -11 + leg, 3)
    for (const i of [-6, 5]) {
      line(ink, i, -6, i + leg, -2, 2)
      line(shade, i + 2, -6, i + 2 - leg, -2, 2)
    }
    disk(coat, 0, -8, 10, 4)
    d(cream, -7, -7, 9, 2)
    for (const x of [-13, -7]) {
      d(ink, x, -18, 3, 6)
      d(coat, x, -16, 4, 5)
    }
    disk(coat, -9, -11, 6, 5)
    d(cream, -16, -10, 10, 3)
    d(ink, -17, -11, 3, 2)
    d(ink, -13, -13, 2, 2)
  } else if (kind === 'rabbit') {
    disk('#997a7f', 1, -4, 6, 4)
    disk('#d8ac96', 0, -5, 5, 3)
    disk(cream, 7, -5, 2)
    d('#e5b497', -7, -10, 7, 7)
    for (const x of [-7, -3]) {
      line('#ebc9af', x, -9, x + 1 + leg, -15, 2)
      d('#ec8f87', x + 1, -13, 1, 3)
    }
    d(ink, -6, -9, 2, 2)
    d(peach, -6, -2, 3, 2)
  } else if (kind === 'frog') {
    disk('#559575', 0, -3, 6, 3)
    d('#95c572', -6, -6, 8, 4)
    d('#f7df99', -6, -2, 8, 2)
    d(cream, -5, -8, 4, 4)
    d(ink, -5, -7, 2, 2)
    d('#406d6b', 3, -3, 4, 3)
  } else if (kind === 'owl') {
    const flap = mode === 'hunt' || mode === 'scatter'
    for (const i of [-1, 1]) {
      if (flap) line('#866075', i * 3, -8, i * 14, -8 + S(t * 12) * 8, 4)
      d(peach, i * 3 - 1, -2, 3, 2)
      d('#b78265', i * 5 - 1, -17, 3, 5)
    }
    disk('#ab745b', 0, -8, 7, 7)
    disk('#eed09a', 0, -6, 4, 4)
    for (const i of [-1, 1]) {
      disk('#f4dda2', 3 * i, -11, 4)
      disk(ink, 3 * i, -11, 2)
      d(cream, 3 * i, -12)
    }
    d('#ed9149', -1, -9, 3, 2)
  } else if (kind === 'bat' || kind === 'butterfly') {
    const bat = kind === 'bat'
    for (const i of [-1, 1]) {
      const flap = S(t * (bat ? 17 : 12)) * 4
      if (bat) {
        line('#604e79', 0, -5, i * 7, -7 + flap, 3)
        line('#604e79', i * 7, -7 + flap, i * 10, -4 + flap, 2)
        d('#9c82ad', i * 2, -10, 1, 4)
      } else {
        disk('#e78656', 3 * i, -6, 2, 2 + flap * 0.36)
        d('#ffdf89', 4 * i, -7, 2, 2)
      }
    }
    d(bat ? '#41345e' : ink, -1, -7, 3, 6)
    if (bat) d(peach, -1, -6, 3)
  } else if (kind === 'fireflies') {
    for (let i = 0; i < 7; i++) {
      const x = S(i * 5 + t) * 13,
        y = -6 + S(t * 1.7 + i) * 6
      disk('#ffe58735', x, y, 3)
      d(cream, x, y)
    }
  }
}

export function wildlifeArt(b, g, t, ox, oy, W, H, stag, kingfisher) {
  const { ctx, d, disk } = b
  for (const group of g.world.animals)
    for (const a of group) {
      const { kind, mode, x, home, dir, speed } = a
      if (Math.abs(x - ox - W / 2) > W / 2 + 165 || a.y < oy - 50 || a.y > oy + H + 136) continue
      if (kind === 'rabbit' || kind === 'fox') {
        const ground = floorAt(home)
        disk('#3d3045', home, ground - 3, 10, 7)
        disk('#13182d', home, ground - 2, 7, 5)
        if (Math.abs(x - home) < 7 && (mode === 'den' || mode === 'flee')) continue
      }
      if (mode === 'sleep') continue
      const cycle = t + home * 2
      const hop = kind === 'frog' || kind === 'rabbit'
      const y = a.y - (hop && speed > 1 ? Math.max(0, S(cycle * (kind === 'frog' ? 5 : 10))) * 9 : 0)
      ctx.save()
      ctx.translate(Math.round(x), Math.round(y))
      ctx.scale(-dir, 1)
      if (kind === 'stag' || kind === 'white-stag') {
        stag(b, -14, 0, cycle, mode === 'graze' ? 400 : 0, speed, kind === 'white-stag')
      } else if (kind === 'bird') kingfisher(b, 0, 0, cycle, { x: 500 }, mode === 'scatter' || speed > 8)
      else critter(b, kind, cycle, mode, speed > 2)
      ctx.restore()
      if (kind === 'white-stag') emit(ctx, x, y - 21, 56, 0xb0e9ff, 0.94)
      if (kind === 'fireflies') emit(ctx, x, y, 34, gold, 0.48)
    }
  // Fish cruise beneath the bridge between jumps.
  if (ox < 340 && ox + W > 170) {
    for (let i = 0; i < 4; i++) {
      const p = t * 0.61 + i * 1.57,
        x = 250 + 65 * S(p),
        y = 284 + S(i + t) * 8
      const dir = Math.sign(Math.cos(p))
      disk(i % 2 ? '#716085' : '#527292', x, y, 5, 2)
      d('#9c8698', x - 6 * dir, y - 2, 2, 4)
      d('#dba288', x + dir * 3, y)
    }
  }
  for (let x = Math.floor(ox / 70) * 70; x < ox + W + 60; x += 70) {
    const c = g.world.zones[regionAt(x)]
    if (c.event !== 'swarm') continue
    for (let i = 0; i < 23; i++) {
      const u = x + S(i * 11 + t * 0.46) * 43,
        v = floorAt(x) - 43 + S(i * 8 + t) * 29
      disk('#ffe89325', u, v, 3)
      d(cream, u, v)
    }
  }
}
