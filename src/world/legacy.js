// Frozen order used by the original campfire saves. Never derive this from the live map.
export function upgradeCamp(data) {
  const keys = Array.from({ length: 112 }, (_, i) => 'main:' + (i - 24))
  /** @type {[string, number, number, number][]} */
  const routes = [
    ['pine-crown', 8, 2, 2],
    ['root-hollow', 7, 2, 1],
    ['sunken-wharf', 9, 2, 2],
    ['bell-tower', 9, 3, 2],
    ['mirror-grotto', 9, 3, 2],
    ['crystal-deep', 9, 2, 3],
    ['sky-garden', 8, 3, 2],
    ['star-rail', 9, 3, 2],
  ]
  for (const [id, length, west, east] of routes) {
    keys.push(id + ':0')
    for (let j = 1; j <= west; j++) keys.push(id + ':shaft:0:' + j)
    for (let j = 1; j < length; j++) keys.push(id + ':' + j)
    for (let j = 1; j <= east; j++) keys.push(id + ':shaft:1:' + j)
  }
  const carts = ['evergreen', 'tide', 'ember', 'amethyst', 'starlight']
  const translate = (list, lookup) => list.filter(Number.isInteger).map((id) => lookup[id])
  return {
    ...data,
    coins: translate(data.coins, keys),
    fires: translate(data.fires, keys),
    seen: translate(data.seen, keys),
    carts: translate(data.carts, carts),
  }
}
