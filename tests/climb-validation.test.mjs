import assert from 'node:assert/strict'
import { test } from 'node:test'
import { validateAuthored } from '../lib/authoring/index.js'
import { validateWorld } from '../lib/world/index.js'
import { house } from './support/house.mjs'

function check(change, via) {
  return validateWorld(house(via, change)).map(({ code, path, severity }) => [code, path, severity])
}

test('A house with a room and stairs has nothing to report', () => {
  for (const via of ['stairs', 'steps', 'ladder', 'rope', 'vine', 'door', 'lift'])
    assert.deepEqual(check(undefined, via), [])
})

test('A climb needs an upper floor over it, at a slope its kind can have', () => {
  assert.deepEqual(
    check(({ entities }) => (entities[2] = { ...entities[2], surface: 'hall' })),
    [['climb-floor', '$.links[0].via', 'error']],
  )
  assert.deepEqual(
    check(({ entities }) => (entities[2].x = 150)),
    [['climb-steep', '$.links[0].via', 'error']],
  )
  assert.deepEqual(
    check(({ entities }) => (entities[2].x = 180), 'ladder'),
    [['climb-lean', '$.links[0].via', 'error']],
  )
  assert.deepEqual(
    check(({ links }) => (links[0].via = 'elevator')),
    [['invalid-value', '$.links[0].via', 'error']],
  )
})

test('A block in the way and a second flight from the same step are worth a warning', () => {
  assert.deepEqual(
    check((world) => {
      const bounds = { left: 160, top: 140, right: 200, bottom: 160 }
      world.volumes = [{ id: 'beam', region: 'house', kind: 'solid', bounds }]
    }),
    [['climb-blocked', '$.links[0].via', 'warning']],
  )
  assert.deepEqual(
    check((world) => {
      world.entities.push({ id: 'other', surface: 'landing', x: 20, kind: 'marker' })
      world.links.push({ id: 'second', from: 'foot', to: 'other', via: 'stairs' })
    }),
    [['climb-hidden', '$.links[1].via', 'warning']],
  )
})

test('A room belongs to an interior, of a known material, with its chimney on the roof', () => {
  const room = (change) => check(({ regions }) => change(regions[0]))
  assert.deepEqual(
    room((region) => (region.kind = 'outdoor')),
    [['room-kind', '$.regions[0].room', 'error']],
  )
  assert.deepEqual(
    room((region) => (region.room.material = 'glass')),
    [['invalid-value', '$.regions[0].room.material', 'error']],
  )
  assert.deepEqual(
    room((region) => (region.room.chimney = 900)),
    [['room-chimney', '$.regions[0].room.chimney', 'error']],
  )
  // The walls follow the floors, so the edge of the region is no place for it either.
  assert.deepEqual(
    check(({ regions, surfaces }) => {
      regions[0].room.chimney = 470
      for (const { points } of surfaces) points[1][0] = 440
    }),
    [['room-chimney', '$.regions[0].room.chimney', 'error']],
  )
  assert.deepEqual(
    room((region) => (region.room.roof = 'none')),
    [['room-chimney', '$.regions[0].room.chimney', 'error']],
  )
  assert.deepEqual(
    room((region) => (region.room.windows = 2)),
    [['unknown-field', '$.regions[0].room.windows', 'error']],
  )
})

test('A wallpaper nobody sells is worth a warning that lists the others', () => {
  const papered = (wallpaper) =>
    validateAuthored(house('stairs', ({ regions }) => (regions[0].room.wallpaper = wallpaper)))
  const [found] = papered('polka')
  assert.deepEqual([found.code, found.severity], ['room-wallpaper', 'warning'])
  const known = found.message.split('one of ')[1].slice(0, -1).split(', ')
  assert.ok(known.length > 1)
  for (const name of known) assert.deepEqual(papered(name), [])
  // Stone takes no paper, however good the name.
  const [bare] = validateAuthored(
    house('stairs', ({ regions }) => (regions[0].room = { material: 'stone', wallpaper: known[0] })),
  )
  assert.match(bare.message, /walls of stone stay bare/)
})

test('A rest is a length or an hour, on something that has nothing to say', () => {
  const rest = (value, more = {}) =>
    validateAuthored(
      house('stairs', ({ entities }) => {
        entities[1].data = { hermatic: { rest: value, ...more } }
      }),
    ).map(({ code }) => code)
  assert.deepEqual(rest({ hours: 8 }), [])
  assert.deepEqual(rest({ until: 7 }), [])
  assert.deepEqual(rest({}), ['rest-length'])
  assert.deepEqual(rest({ hours: 25 }), ['rest-length'])
  assert.deepEqual(rest({ until: 24 }), ['rest-length'])
  assert.deepEqual(rest({ hours: 1 }, { dialogue: [{ label: 'Creak' }] }), ['rest-dialogue'])
})
