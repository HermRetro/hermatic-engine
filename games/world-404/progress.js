import { createMachines } from './hollow/play.js'
import { hollowKeys } from './regions/lantern-hollow.js'
import { combination, discoveryKeys } from './interiors/places.js'
import { byKey, cartridges, ledges } from './atlas.js'
import { upgradeCamp } from './legacy.js'
import { newGame } from './game.js'

// Only campfire discoveries belong here. Every visit starts on the shore.
const key = 'hermretro.world404.camp.v2'
const previousKey = 'hermretro.world404.camp.v1'
const cartIds = new Map(cartridges.map((cart, index) => [cart.id, index]))
const locationKeys = (ids) => Array.from(ids, (id) => ledges[id].key)

export function saveProgress(g, storage) {
  try {
    storage ??= window.localStorage
    storage.setItem(
      key,
      JSON.stringify({
        coins: locationKeys(g.coins),
        carts: Array.from(g.carts, (id) => cartridges[id].id),
        fires: locationKeys(g.fires),
        seen: locationKeys(g.seen),
        discoveries: [...g.discoveries],
        dials: g.dials,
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
    // Reading old saves never writes to storage. The next campfire upgrades the format.
    const current = storage.getItem(key)
    let data
    if (current == null) {
      const old = storage.getItem(previousKey)
      if (old == null) return g
      data = upgradeCamp(JSON.parse(old))
    } else data = JSON.parse(current)
    const locations = (keys) => keys.map((id) => byKey.get(id)).filter(Boolean)
    const coins = locations(data.coins)
      .filter((p) => p.coin)
      .map((p) => p.id)
    const carts = data.carts.map((id) => cartIds.get(id)).filter(Number.isInteger)
    const fires = locations(data.fires)
      .filter((p) => p.camp)
      .map((p) => p.id)
    const seen = locations(data.seen).map((p) => p.id)
    g.coins = new Set(coins)
    g.carts = new Set(carts)
    g.fires = new Set([...g.fires, ...fires])
    g.seen = new Set([...g.seen, ...seen])
    if (Array.isArray(data.discoveries)) {
      g.discoveries = new Set(
        data.discoveries.filter((key) => discoveryKeys.has(key) || hollowKeys.has(key)),
      )
      if (
        Array.isArray(data.dials) &&
        data.dials.length === combination.length &&
        data.dials.every((v) => Number.isInteger(v) && v >= 0 && v < 3)
      )
        g.dials = data.dials
      g.machines = createMachines(g.discoveries)
      if (g.discoveries.has('dials')) g.dials = [...combination]
    }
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
    storage.removeItem(previousKey)
    storage.removeItem(key)
  } catch {
    // New game also works in memory when storage is unavailable.
  }
}
