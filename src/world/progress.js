import { cartridges, ledges } from './atlas.js'
import { newGame } from './game.js'

// Only campfire discoveries belong here. Every visit starts on the shore.
const key = 'hermretro.world404.camp.v1'

export function saveProgress(g, storage) {
  try {
    storage ??= window.localStorage
    storage.setItem(
      key,
      JSON.stringify({
        coins: [...g.coins],
        carts: [...g.carts],
        fires: [...g.fires],
        seen: [...g.seen],
        bells: g.bells,
        restored: g.restored,
        secret: g.secret,
      }),
    )
    return true
  } catch {
    // Checkpoints still work for this visit if storage is blocked or full.
    return false
  }
}

export function loadProgress(storage) {
  const g = newGame()
  try {
    storage ??= window.localStorage
    const data = JSON.parse(storage.getItem(key))
    if (!data) return g
    const ids = (list, valid) => list.filter((id) => Number.isInteger(id) && valid(id))
    const coins = ids(data.coins, (id) => ledges[id]?.coin)
    const carts = ids(data.carts, (id) => cartridges[id])
    const fires = ids(data.fires, (id) => ledges[id]?.camp)
    const seen = ids(data.seen, (id) => ledges[id])
    g.coins = new Set(coins)
    g.carts = new Set(carts)
    g.fires = new Set([...g.fires, ...fires])
    g.seen = new Set([...g.seen, ...seen])
    g.bells = data.bells & 3
    g.restored = data.restored === true && g.carts.size >= 3
    g.secret = g.restored && data.secret === true
  } catch {
    // Ignore unreadable or malformed saves.
  }
  return g
}

export function clearProgress(storage) {
  try {
    storage ??= window.localStorage
    storage.removeItem(key)
  } catch {
    // New game also works in memory when storage is unavailable.
  }
}
