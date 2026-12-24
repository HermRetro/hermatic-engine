import assert from 'node:assert/strict'
import { test } from 'node:test'
import { analyze } from '../tools/cli/expedition.mjs'
import { compileWorld } from '../tools/project.mjs'
import { hall } from './support/hall.mjs'

const codes = [
  'furniture-overlap',
  'blocked-door',
  'blocked-stairs',
  'off-the-floor',
  'wall-item-without-wall',
  'room-without-light',
  'room-without-exit',
  'interior-mismatch',
  'stairs-would-fit',
  'crossed-stairs',
  'hearth-off-chimney',
  'floor-without-walls',
]
const lamp = (id, surface, x) => ({ id, surface, x, kind: 'lamp' })

// The lit hall with a few more things in it.
function lit(props = [], edit = () => {}) {
  const world = hall()
  world.entities.push(lamp('lamp-1', 'floor', 420), lamp('lamp-2', 'loft', 420), ...props)
  edit(world)
  return world
}
const findings = (world) =>
  analyze(compileWorld(world)).findings.items.filter(({ code }) => codes.includes(code))
const one = (world, code) => {
  const found = findings(world)
  assert.deepEqual(
    found.map((f) => f.code),
    [code],
    JSON.stringify(found),
  )
  return found[0]
}
const mount = (as, lift, on) => ({ hermatic: { mount: { as, lift, ...(on && { on }) } } })

// Follow the advice of a finding that names a new x.
function moved(world, { id, message }) {
  const next = structuredClone(world)
  next.entities.find((e) => e.id === id).x = Number(message.match(/to x (-?\d+)/)[1])
  return next
}

test('A window in a cellar looks out on earth', () => {
  const pane = { id: 'pane', surface: 'floor', x: 160, kind: 'window' }
  const { code, message } = one(
    lit([pane], (world) => {
      world.regions[1].room.cellar = true
    }),
    'wall-item-without-wall',
  )
  assert.equal(code, 'wall-item-without-wall')
  assert.match(message, /bare earth/)
})

test('A shelf the world gives no height hangs over what stands below it', () => {
  const props = [
    { id: 'bar', surface: 'floor', x: 160, kind: 'bar' },
    { id: 'shelf', surface: 'floor', x: 160, kind: 'shelf' },
    { id: 'pots', surface: 'floor', x: 160, kind: 'hanging-pots' },
  ]
  assert.deepEqual(findings(lit(props)), [])
})

test('Whatever stands under the plain floor of an upper storey is not buried', () => {
  const world = lit([{ id: 'barrel', surface: 'floor', x: 150, kind: 'barrel' }], (world) => {
    for (const surface of world.surfaces) delete surface.style
  })
  const { counts } = analyze(compileWorld(world))
  assert.equal(counts['buried-object'], undefined)
})

test('A lit hall with a door and stairs has nothing to report', () => {
  assert.deepEqual(findings(lit()), [])
})

const misplaced = {
  'furniture-overlap': [
    { id: 'bed', surface: 'floor', x: 120, kind: 'bed' },
    { id: 'chest', surface: 'floor', x: 138, kind: 'chest' },
  ],
  'blocked-door': [{ id: 'crate', surface: 'floor', x: 50, kind: 'crate' }],
  'blocked-stairs': [{ id: 'barrel', surface: 'floor', x: 310, kind: 'barrel' }],
  'wall-item-without-wall': [
    { id: 'picture', surface: 'floor', x: 430, kind: 'painting', data: mount('wall', 40) },
  ],
}
for (const [code, props] of Object.entries(misplaced))
  test(`${code} names a move that fixes it`, () => {
    const world = lit(props)
    const finding = one(world, code)
    assert.deepEqual(findings(moved(world, finding)), [])
  })

test('Nothing may stand in the opening that stairs come up through', () => {
  const world = lit([{ id: 'bed', surface: 'loft', x: 330, kind: 'bed' }])
  const finding = one(world, 'blocked-stairs')
  assert.match(finding.message, /in the opening of the stairs "flight"/)
  assert.deepEqual(findings(moved(world, finding)), [])
})

test('Seats under a table, a rug under a bed and a pot on a shelf are where they belong', () => {
  assert.deepEqual(
    findings(
      lit([
        { id: 'table', surface: 'floor', x: 150, kind: 'table' },
        { id: 'chair', surface: 'floor', x: 126, kind: 'chair' },
        { id: 'plant', surface: 'floor', x: 150, kind: 'plant', data: mount('stand', 0, 'table') },
        { id: 'rug', surface: 'loft', x: 100, kind: 'rug' },
        { id: 'bed', surface: 'loft', x: 100, kind: 'bed' },
        { id: 'picture', surface: 'loft', x: 100, kind: 'painting', data: mount('wall', 40) },
      ]),
    ),
    [],
  )
})

test('Furniture hung in the air is told to come down', () => {
  for (const as of ['wall', 'hang', 'stand']) {
    const world = lit([{ id: 'bed', surface: 'floor', x: 120, kind: 'bed', data: mount(as, 30) }])
    assert.match(one(world, 'off-the-floor').message, /30 px up. Take away its mount/)
    delete world.entities.at(-1).data
    assert.deepEqual(findings(world), [])
  }
})

test('A picture needs a wall behind it, as high as it hangs', () => {
  const picture = (surface, x, lift = 40) => [
    { id: 'picture', surface, x, kind: 'painting', data: mount('wall', lift) },
  ]
  assert.match(
    one(lit(picture('road', 400)), 'wall-item-without-wall').message,
    /on" of its mount to "house"/,
  )
  const high = lit(picture('floor', 120, 90))
  const lift = Number(one(high, 'wall-item-without-wall').message.match(/Set lift to (\d+)/)[1])
  assert.deepEqual(findings(lit(picture('floor', 120, lift))), [])
  const cave = lit(picture('floor', 120), (world) => {
    world.regions[1].room.material = 'cave'
    world.entities[1].kind = 'cave'
  })
  assert.match(one(cave, 'wall-item-without-wall').message, /bare rock/)
})

test('A skylight needs a roof over it', () => {
  const sky = { id: 'sky', surface: 'floor', x: 160, kind: 'skylight' }
  assert.match(one(lit([sky]), 'wall-item-without-wall').message, /no roof over it to open.*top floor/)
  assert.deepEqual(findings(lit([{ ...sky, surface: 'loft' }])), [])
})

test('A window needs a wall of its own, not a chimney', () => {
  // The masonry shows on the ground floor too, where nobody has lit a fire yet.
  for (const surface of ['loft', 'floor']) {
    const pane = { id: 'pane', surface, x: 150, kind: 'window', data: mount('wall', 30) }
    const flue = lit([pane], (world) => (world.regions[1].room.chimney = 150))
    const finding = one(flue, 'wall-item-without-wall')
    assert.match(finding.message, /opens into the chimney/)
    assert.deepEqual(findings(moved(flue, finding)), [])
  }
})

test('Nothing but the wall lies in the way of a flight', () => {
  const lantern = { id: 'light', surface: 'floor', x: 320, kind: 'lantern', data: mount('hang', 50) }
  for (const props of [[lantern], [{ id: 'light', surface: 'loft', x: 330, kind: 'lamp' }]]) {
    const finding = one(lit(props), 'blocked-stairs')
    assert.equal(finding.id, 'light')
    assert.deepEqual(findings(moved(lit(props), finding)), [])
  }
  const door = lit([], (world) => (world.entities.find(({ id }) => id === 'door').x = 310))
  assert.match(one(door, 'blocked-stairs').message, /"door" in "hall" stands in the flight/)
  // The stairs pass in front of what is on the wall.
  assert.deepEqual(findings(lit([{ id: 'pane', surface: 'floor', x: 310, kind: 'window' }])), [])
})

test('Flights keep clear of each other and stop at every floor', () => {
  const second = (from, to) =>
    lit([], (world) => {
      world.entities.push(
        { id: 'a', surface: 'floor', x: from, kind: 'marker' },
        { id: 'b', surface: 'loft', x: to, kind: 'marker' },
      )
      world.links.push({ id: 'other', from: 'a', to: 'b', bidirectional: true, via: 'stairs' })
    })
  assert.match(
    one(second(350, 270), 'crossed-stairs').message,
    /"other".* run through the stairs "flight"/,
  )
  assert.deepEqual(findings(second(120, 200)), [])

  // The next flight up starts where the first one comes out.
  const tower = (foot) =>
    lit([lamp('lamp-3', 'attic', 420)], (world) => {
      world.surfaces.push({
        ...world.surfaces[2],
        id: 'attic',
        points: [
          [0, -20],
          [440, -20],
        ],
      })
      world.entities.push(
        { id: 'a', surface: 'loft', x: foot, kind: 'marker' },
        { id: 'b', surface: 'attic', x: foot - 80, kind: 'marker' },
      )
      world.links.push({ id: 'other', from: 'a', to: 'b', bidirectional: true, via: 'stairs' })
    })
  const opening = tower(345)
  const finding = one(opening, 'crossed-stairs')
  assert.match(finding.message, /start in the opening of the stairs "flight"/)
  assert.ok(Number(finding.message.match(/to x (\d+)/)[1]) > 365)
  assert.deepEqual(findings(tower(180)), [])

  const past = tower(180)
  past.links.pop()
  past.links[1].to = 'b'
  past.entities.find(({ id }) => id === 'b').x = 120
  assert.match(one(past, 'crossed-stairs').message, /run past the floor "loft"/)
})

test('A fire away from its chimney and a floor the walls cannot follow are found', () => {
  const fire = lit([{ id: 'fire', surface: 'floor', x: 180, kind: 'hearth' }], (world) => {
    world.regions[1].room.chimney = 100
  })
  assert.match(one(fire, 'hearth-off-chimney').message, /Set the chimney of "hall" to 180/)
  fire.regions[1].room.chimney = 180
  assert.deepEqual(findings(fire), [])

  const sloped = lit([], (world) => (world.surfaces[1].points[1][1] = 184))
  assert.match(one(sloped, 'floor-without-walls').message, /Set every point of "floor" to one height/)
  // A ramp inside a room has the walls of that room around it.
  const ramp = lit([], (world) =>
    world.surfaces.push({
      id: 'ramp',
      region: 'hall',
      style: 'deck',
      points: [
        [100, 196],
        [220, 150],
      ],
    }),
  )
  assert.deepEqual(findings(ramp), [])
})

test('A dark floor and a room with no way out are found, and a plain wall keeps its own lamps', () => {
  const dark = lit([], (world) =>
    world.entities.splice(
      world.entities.findIndex((e) => e.id === 'lamp-2'),
      1,
    ),
  )
  const { message } = one(dark, 'room-without-light')
  const [, x, data] = message.match(/lantern at x (\d+) with the mount (\{.*?\})/)
  dark.entities.push({
    id: 'light',
    surface: 'loft',
    x: Number(x),
    kind: 'lantern',
    data: { hermatic: { mount: JSON.parse(data) } },
  })
  assert.deepEqual(findings(dark), [])
  const plain = hall(null)
  assert.deepEqual(findings(plain), [])
  const oneWay = lit([], (world) => delete world.links[0].bidirectional)
  assert.match(one(oneWay, 'room-without-exit').message, /Set bidirectional on the link "way"/)
})

test('A room has to fit the building it is entered through', () => {
  const front = (kind, edit) =>
    lit([], (world) => {
      world.entities.find(({ id }) => id === 'house').kind = kind
      edit?.(world)
    })
  assert.deepEqual(findings(front('house')), [])
  assert.match(one(front('tent'), 'interior-mismatch').message, /has 2 floors behind the 1 of a tent/)
  const ship = one(front('boat'), 'interior-mismatch').message
  assert.match(ship, /is made of timber, which a boat is not/)
  assert.match(ship, /is 440 px long, too much for a boat/)
  const cabin = (world) => {
    world.regions[1].room.material = 'ship'
    world.surfaces[1].points[1][0] = 200
    world.surfaces.pop()
    world.links.pop()
    const kept = ['start', 'house', 'door', 'lamp-1']
    world.entities = world.entities.filter(({ id }) => kept.includes(id))
    world.entities.at(-1).x = 150
  }
  assert.deepEqual(findings(front('boat', cabin)), [])
  const tree = (variant) =>
    findings(
      front('tree', (world) => {
        world.regions[1].room.material = 'tree'
        const states = [{ when: {}, set: { variant } }]
        if (variant) world.entities[1].data = { hermatic: { states } }
      }),
    ).map(({ message }) => message)
  assert.deepEqual([tree(), tree('hollow')], [[], []])
  assert.match(tree('poplar')[0], /a tree with no way in/)
  const long = front('house', (world) => {
    world.regions[1].bounds.right = 900
    world.surfaces[1].points[1][0] = 800
  })
  assert.match(one(long, 'interior-mismatch').message, /800 px long, too much for a house/)
  // The floor of a cellar does not show from the street.
  const cellar = front('stall', (world) => {
    world.regions[1].room.cellar = true
    world.surfaces[2].points = [
      [0, 90],
      [200, 90],
    ]
    world.entities.find(({ id }) => id === 'head').x = 190
    world.entities.find(({ id }) => id === 'lamp-2').x = 40
  })
  assert.ok(!findings(cellar).some(({ message }) => /floors behind/.test(message)))
})

test('A ladder where stairs would fit says where to put them', () => {
  const ladder = (edit) =>
    lit([], (world) => {
      world.links[1].via = 'ladder'
      world.entities.find(({ id }) => id === 'head').x = 270
      edit?.(world)
    })
  const world = ladder()
  const { message, to } = one(world, 'stairs-would-fit')
  const fixed = moved(world, { id: to, message })
  fixed.links[1].via = 'stairs'
  assert.deepEqual(findings(fixed), [])
  // The place it names is clear of the furniture.
  const crowded = ladder((world) => {
    world.entities.push({ id: 'bed', surface: 'floor', x: 200, kind: 'bed' })
  })
  const advice = one(crowded, 'stairs-would-fit').message
  for (const [, id, x] of advice.matchAll(/ove "(\w+)" in "hall" to x (\d+)/g))
    crowded.entities.find((e) => e.id === id).x = Number(x)
  crowded.links[1].via = 'stairs'
  assert.deepEqual(findings(crowded), [])
  // A ship and a floor too short for a flight keep theirs.
  assert.deepEqual(
    findings(
      ladder((world) => {
        world.regions[1].room.material = 'ship'
        world.entities[1].kind = 'entrance'
      }),
    ),
    [],
  )
  assert.deepEqual(
    findings(
      ladder((world) => {
        world.surfaces[2].points = [
          [250, 90],
          [290, 90],
        ]
        world.entities = world.entities.filter(({ id }) => id !== 'lamp-2')
      }),
    ),
    [],
  )
})
