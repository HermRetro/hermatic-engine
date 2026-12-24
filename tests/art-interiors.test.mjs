import assert from 'node:assert/strict'
import test from 'node:test'
import { climbsIn, treadsOf, wellOf } from '../lib/art/flights.js'
import { landmark, landmarkKinds, palettes } from '../lib/art/index.js'
import { hold, mountOf, Silhouette } from '../lib/art/mounts.js'
import { ceilingOf, planOf } from '../lib/art/plans.js'
import { Setting } from '../lib/art/setting.js'
import { Shell } from '../lib/art/shells.js'
import { windowKinds } from '../lib/art/windows.js'
import { furniture, turnOf } from '../lib/world/furniture.js'
import { compileWorld } from '../lib/world/index.js'
import { hall } from './support/hall.mjs'
import { chamber, homestead, inn, showroom } from './support/interiors.mjs'
import { host } from './support/raster.mjs'
import { at, bright, cut, glow, height, inside, stage, width } from './support/stage.mjs'

const street = { region: 'street', x: 0, y: 0 }

const outline = (kind) =>
  new Silhouette(100, 100, (p) =>
    landmark(p, palettes.coast, { id: 'a', kind, x: 100, y: 100 }, 0, 'cabin', 1),
  )

test('Every piece of furniture has art as wide as its place, with seats and beds at the height people take', () => {
  for (const [kind, { width, height, anchors }] of Object.entries(furniture)) {
    assert.ok(landmarkKinds.includes(kind), kind + ' has no art')
    const shape = outline(kind)
    const [left, right] = shape.span
    assert.ok(Math.abs(right - left + 1 - width) <= 5, kind + ' is ' + (right - left + 1) + ' wide')
    // Taps, a jug or a pump may stand on top of a piece.
    assert.ok(shape.height >= height - 2, kind + ' is only ' + shape.height + ' tall')
    for (const { use, x, y } of anchors)
      if (['sit', 'sleep', 'serve'].includes(use)) {
        assert.ok(shape.at(x, y), kind + ' has nothing to ' + use + ' on at ' + y)
        if (use !== 'sleep') assert.ok(!shape.at(x, y + 1), kind + ' rises over the place to ' + use)
      }
  }
})

test('Whatever hangs in a room reaches the wall or a beam, clear of the floor', () => {
  const map = compileWorld(showroom())
  const region = map.regions.get('inside')
  const plan = planOf(map, region)
  for (const entity of map.entities.values()) {
    const mount = mountOf(entity)
    const place = furniture[entity.kind]?.place ?? (windowKinds.includes(entity.kind) && 'wall')
    if (entity.region !== 'inside' || place === 'floor' || !place) continue
    assert.ok(mount, entity.kind + ' has nothing to hang from')
    const shape = outline(entity.kind)
    const { level, mount: fixing } = hold(map, entity, mount, shape)
    const roof = ceilingOf(plan, entity.x, 190)
    assert.ok(level - shape.height >= roof - 1, entity.kind + ' goes through the ceiling')
    assert.ok(level < entity.y - 10, entity.kind + ' lies on the floor')
    if (place !== 'ceiling') continue
    assert.ok(fixing.chains.length)
    for (const { x, top, bottom } of fixing.chains) {
      assert.equal(top, roof, entity.kind + ' hangs from the air')
      assert.ok(shape.at(x - entity.x, level - bottom), entity.kind + ' is not on its chain')
    }
  }
})

test('A stove pipe goes up to the ceiling', (t) => {
  host(t)
  const world = showroom(['stove'])
  const map = compileWorld(world)
  const { x } = [...map.entities.values()].find(({ kind }) => kind === 'stove')
  const roof = ceilingOf(planOf(map, map.regions.get('inside')), x, 190)
  const image = stage(world).draw(inside(0))
  const bare = stage(showroom([])).draw(inside(0))
  for (let y = roof + 1; y < 160; y++) assert.notDeepEqual(at(image, x + 11, y), at(bare, x + 11, y))
})

test('The treads of a flight overlap and meet both floors', () => {
  const map = compileWorld(homestead())
  const plan = planOf(map, map.regions.get('inside'))
  const climbs = climbsIn(map, 'inside')
  assert.equal(climbs.length, 2)
  for (const climb of climbs) {
    const treads = treadsOf(climb)
    const { foot, head } = climb
    assert.equal(treads.at(-1).y, head.y)
    assert.equal(treads.at(-1).x, head.x)
    let below = { x: foot.x, y: foot.y, half: 0 }
    for (const tread of treads) {
      assert.ok(below.y - tread.y > 0 && below.y - tread.y <= 9)
      assert.ok(Math.abs(tread.x - below.x) < tread.half)
      below = tread
    }
    // The floor above opens for it, under the top tread and nowhere else.
    const storey = plan.storeys.find(({ y }) => y === head.y)
    assert.deepEqual(storey.holes, [[...wellOf(climb)]])
    const last = treads.at(-1)
    assert.ok(
      storey.holes[0][0] >= last.x - last.half - 1 && storey.holes[0][1] <= last.x + last.half + 2,
    )
  }
})

test('A house draws a storey for each floor, with a cellar under the ground', () => {
  const map = compileWorld(homestead())
  const { storeys, ground, view } = planOf(map, map.regions.get('inside'))
  assert.deepEqual(
    storeys.map(({ y, under, crown }) => [y, under, crown]),
    [
      [304, true, false],
      [200, false, false],
      [96, false, true],
    ],
  )
  for (const [i, storey] of storeys.slice(0, -1).entries()) assert.ok(storey.top > storeys[i + 1].y)
  assert.ok(ground > 200 && ground < 304)
  assert.ok(view.left < 0 && view.right > 440 && view.bottom > 304)
})

test('A window shows the hour and the weather outside', (t) => {
  host(t)
  // The glass of the window at 80, seen from -40.
  const pane = [109, 136, 131, 164]
  const world = chamber('timber')
  const dry = (hour) => {
    const scene = stage(world, { hour })
    return { image: scene.draw(inside()), weather: scene.sim.environment.weather }
  }
  const views = [10, 18, 23].map((hour) => cut(dry(hour).image, pane).toString('hex'))
  assert.equal(new Set(views).size, views.length)
  const wet = [...Array(24).keys()].filter((hour) => dry(hour).weather === 'rain')
  assert.ok(wet.length)
  const rainy = stage(world, { hour: wet[0] })
  const soaked = cut(rainy.draw(inside()), pane)
  for (let i = 0; i < 40; i++) rainy.sim.step({})
  assert.ok(!cut(rainy.draw(inside()), pane).equals(soaked), 'No rain falls past the glass')
})

test('Rain falls behind the glass of every window, and nowhere on the wall', (t) => {
  host(t)
  const world = chamber('timber')
  const looks = [0, 1].map((rainIntensity) =>
    stage(world, {
      prepare: (sim) =>
        Object.assign(sim.environment, { weather: rainIntensity ? 'rain' : 'clear', rainIntensity }),
    }).draw(inside()),
  )
  const drops = (image, [left, top, right, bottom]) => {
    let count = 0
    for (let x = left; x < right; x++)
      for (let y = top; y < bottom - 2; y++) {
        const [here, above] = [bright(at(image, x, y)), bright(at(image, x - 1, y))]
        if (here > above + 12 && bright(at(image, x, y + 2)) > bright(at(image, x - 1, y + 2)) + 12)
          count++
      }
    return count
  }
  // The glass of the two windows, 40 pixels in from the edge of the view.
  for (const box of [
    [109, 139, 119, 165],
    [341, 135, 351, 161],
  ])
    assert.ok(drops(looks[1], box) > drops(looks[0], box), 'No rain at ' + box[0])
  // Bare boards between the windows, beside the picture.
  const boards = [274, 125, 298, 165]
  assert.equal(drops(looks[1], boards), drops(looks[0], boards), 'It rains in the room')
})

test('A chimney is seen through a dome all the way down to the wall', (t) => {
  host(t)
  const plan = (world) => {
    const map = compileWorld(world)
    return planOf(map, map.regions.get('inside'))
  }
  const world = chamber('stone', { roof: 'dome' })
  const { chimney, storeys, view } = plan(world)
  const looking = inside(-40, view.top)
  const image = stage(world).draw(looking)
  const bare = stage(chamber('stone', { roof: 'dome', chimney: 380 })).draw(looking)
  const [wall, column] = [storeys[0].top - view.top, chimney.x + 40]
  // Four rows at a time down to the cornice, because a rib crosses the stack here and there.
  for (let y = wall - 60; y < wall - 16; y += 4) {
    const row = [column - 10, y, column + 10, y + 4]
    assert.ok(!cut(image, row).equals(cut(bare, row)), 'The stack stops short at ' + y)
  }
})

test('A plain room has working windows too', (t) => {
  host(t)
  const world = chamber('timber')
  delete world.regions[1].room
  const [noon, night] = [12, 23].map((hour) => stage(world, { hour }).draw(inside(0)))
  assert.ok(glow(noon, [70, 145, 78, 155]) > glow(night, [70, 145, 78, 155]) + 10)
})

test('A building glows and smokes only while someone is up in it or its fire burns', (t) => {
  host(t)
  const { world, story } = inn()
  // One of the lower windows, beside the door.
  const pane = [204, 170, 216, 182]
  const seen = (hour, change = () => {}) => {
    const town = structuredClone(world)
    change(town)
    return glow(stage(town, { hour, story }).draw(street), pane)
  }
  const [evening, asleep] = [seen(20), seen(3)]
  assert.ok(evening > asleep * 2, evening + ' by evening and ' + asleep + ' at night')
  // A fire left burning shows, and so does what the house itself says.
  const fire = ({ entities }) => delete entities.find(({ id }) => id === 'fire').data
  assert.ok(seen(3, fire) > asleep * 2)
  const dark = ({ entities }) =>
    (entities.find(({ id }) => id === 'front').data = {
      hermatic: { states: [{ when: {}, set: { lit: false } }] },
    })
  assert.ok(seen(20, dark) < evening / 2)
  // Nobody lives behind a door with an empty room, so it keeps its usual light.
  const empty = ({ entities }) =>
    entities.splice(
      0,
      entities.length,
      ...entities.filter(({ kind }) => !['npc', 'hearth'].includes(kind)),
    )
  const bare = structuredClone(world)
  empty(bare)
  assert.ok(glow(stage(bare, { hour: 3 }).draw(street), pane) > asleep * 2)
})

test('Every material draws the same pixels twice through the native canvas, with the outside around it', (t) => {
  host(t)
  const seen = new Set()
  for (const material of ['timber', 'stone', 'plaster', 'brick', 'cave', 'ship', 'tree']) {
    const world = chamber(material)
    const image = stage(world, { hour: 10 }).draw(inside())
    assert.ok(
      image.equals(stage(world, { hour: 10 }).draw(inside())),
      material + ' differs between runs',
    )
    // Bare wall between the picture and the lamp.
    seen.add(cut(image, [288, 112, 312, 134]).toString('hex'))
    for (const x of [1, width - 2]) {
      const column = new Set(Array.from({ length: height }, (_, y) => at(image, x, y).join()))
      assert.ok(column.size > 4, material + ' is cut off by a flat edge')
    }
  }
  assert.equal(seen.size, 7)
})

test('Walls hold still under a moving camera', (t) => {
  host(t)
  for (const material of ['timber', 'stone', 'plaster', 'brick', 'cave', 'ship', 'tree']) {
    const world = chamber(material)
    const { draw, renderer } = stage(world, { reducedMotion: true })
    const [a, b] = [-40, 27].map((x) => draw(inside(x)))
    // Under the beams, beside the picture.
    const wall = (left) => [left, 110, left + 30, 214]
    assert.ok(cut(a, wall(270)).equals(cut(b, wall(203))), material + ' moves against the camera')
    // Once the tiles are baked, scrolling paints nothing new.
    const { misses } = renderer.stats()
    for (let x = -40; x < 27; x += 5) draw(inside(x))
    assert.ok(renderer.stats().misses - misses <= 8, material + ' paints while it scrolls')
  }
})

test('A room narrower than the screen stands in the middle of it', (t) => {
  host(t)
  const world = chamber('timber')
  const { bounds } = world.regions[1]
  Object.assign(bounds, { left: 0, right: 200 })
  world.surfaces[1].points = [
    [0, 200],
    [200, 200],
  ]
  world.entities = world.entities.filter(({ x, surface }) => surface !== 'floor' || x < 190)
  world.spawn = 'inside'
  world.entities.find(({ id }) => id === 'inside').kind = 'spawn'
  const { draw, renderer } = stage(world)
  draw()
  assert.equal(renderer.camera.region, 'inside')
  assert.equal(renderer.camera.x, 100 - width / 2)
})

test('Whoever serves goes behind the counter at its end', (t) => {
  host(t)
  const { world, story } = inn()
  const { sim, draw } = stage(world, { hour: 9.95, story })
  const keeper = () =>
    sim
      .actors({ left: 0, top: 150, right: 440, bottom: 270 }, 'inside')
      .find(({ id, x }) => id === 'keeper' && x > 300)
  const until = (x) => {
    for (let tick = 0; tick < 6000 && !(keeper()?.x >= x); tick++) sim.step({})
    assert.ok(keeper().walking)
    return draw(inside(-20, 0))
  }
  // The face of the counter under someone who has come in at its end.
  const face = [366, 184, 380, 198]
  const before = until(326)
  const passing = until(352)
  assert.ok(cut(passing, face).equals(cut(before, face)), 'They walk in front of the counter')
  const head = [360, 160, 384, 178]
  assert.ok(!cut(passing, head).equals(cut(before, head)), 'Nobody shows over the counter')
})

test('A lamp keeps a lit rim under its light', () => {
  const colors = new Map()
  const p = {
    rect: (color, x, y, w = 1, h = 1) => {
      for (let i = 0; i < w; i++) for (let j = 0; j < h; j++) colors.set(x + i + '/' + (y + j), color)
    },
  }
  landmark(p, palettes.coast, { id: 'a', kind: 'lantern', x: 0, y: 0 }, 0, false, 1)
  assert.notEqual(colors.get('0/-2'), '#29233e')
})

test('A chimney smokes only over a fire, and not because somebody is up', (t) => {
  host(t)
  const { world, story } = inn()
  // Over the stack of the tavern.
  const sky = [200, 44, 222, 70]
  const seen = (hour, lit) => {
    const town = structuredClone(world)
    town.entities.find(({ id }) => id === 'fire').data = {
      hermatic: { states: [{ when: {}, set: { lit } }] },
    }
    return cut(stage(town, { hour, story, reducedMotion: true }).draw(street), sky)
  }
  assert.ok(!seen(12, true).equals(seen(12, false)), 'No smoke over a fire')
  assert.ok(!seen(3, true).equals(seen(3, false)))
  const nobody = structuredClone(world)
  nobody.links = []
  const idle = cut(stage(nobody, { hour: 12, reducedMotion: true }).draw(street), sky)
  assert.ok(seen(12, true).equals(idle), 'A fire inside smokes like any house')
})

test('A campfire in a cave needs no chimney, and a hearth or a house does', () => {
  const chimney = (material, kind) => {
    const world = hall({ material })
    world.entities.push({ id: 'fire', surface: 'floor', x: 200, kind })
    const map = compileWorld(world)
    return planOf(map, map.regions.get('hall')).chimney
  }
  assert.equal(chimney('cave', 'campfire'), undefined)
  assert.equal(chimney('cave', 'hearth').x, 200)
  assert.equal(chimney('timber', 'campfire').x, 200)
})

test('A beacon burns on while its keeper sleeps', (t) => {
  host(t)
  const lamp = [228, 84, 252, 100]
  const shine = (kind, box) => {
    const { world, story } = inn(({ entities }) => {
      entities.find(({ id }) => id === 'front').kind = kind
    })
    return glow(stage(world, { hour: 3, story, reducedMotion: true }).draw(street), box)
  }
  assert.ok(shine('beacon', lamp) > 100, 'The lamp went out with ' + shine('beacon', lamp))
  assert.ok(shine('tavern', [204, 170, 216, 182]) < 60)
})

const piece = (kind, x, more = {}) => ({ id: kind + x, surface: 'floor', x, kind, ...more })
const variant = (name) => ({ data: { hermatic: { states: [{ when: {}, set: { variant: name } }] } } })

test('A chair is drawn up to the table beside it, else to the fire, and faces the way its state says', (t) => {
  host(t)
  const world = chamber('timber')
  world.entities = world.entities.filter(({ surface, kind }) => surface !== 'floor' || kind === 'door')
  const chairs = [
    piece('chair', 164),
    piece('chair', 236),
    piece('chair', 262),
    piece('chair', 380),
    piece('chair', 100, variant('left')),
  ]
  world.entities.push(piece('table', 200), piece('hearth', 300), ...chairs)
  const map = compileWorld(world)
  const turns = chairs.map(({ id }) => turnOf(map, map.entities.get(id)))
  assert.deepEqual(turns, [1, -1, 1, 1, -1])
  // The back of a chair is the tall side of it, away from what it faces.
  const image = stage(world, { reducedMotion: true }).draw(inside())
  const bare = stage(
    { ...world, entities: world.entities.filter(({ kind }) => kind !== 'chair') },
    { reducedMotion: true },
  ).draw(inside())
  for (const [i, { x }] of chairs.entries()) {
    const back = x + 40 - turns[i] * 6
    const other = x + 40 + turns[i] * 6
    const box = (column) => [column, 178, column + 1, 188]
    assert.ok(!cut(image, box(back)).equals(cut(bare, box(back))), 'No back at ' + x)
    assert.ok(cut(image, box(other)).equals(cut(bare, box(other))), 'The chair at ' + x + ' looks away')
  }
})

test('The clock on a mantel tells the hour', (t) => {
  host(t)
  const face = (hour) =>
    cut(
      stage(chamber('timber'), { hour, reducedMotion: true }).draw(inside()),
      [184, 139, 197, 152],
    ).toString('hex')
  assert.equal(new Set([9, 11, 13].map(face)).size, 3)
})

test('A house stands on footings beside a cellar smaller than itself', (t) => {
  host(t)
  const world = homestead()
  const cellar = world.surfaces.find(({ id }) => id === 'cellar')
  const [short, full] = [220, 440].map((right) => {
    cellar.points[1][0] = right
    const { entities, ...rest } = world
    const kept = entities.filter(({ surface, x }) => surface !== 'cellar' || x < 200)
    return stage({ ...rest, entities: kept }, { reducedMotion: true }).draw(inside(-20, 130))
  })
  // Under the hall, past the end of the cellar: coursed stone, with lit edges.
  const under = [340, 86, 440, 108]
  assert.ok(glow(short, under) > glow(short, [340, 150, 440, 200]) + 15, 'The hall stands on bare earth')
  assert.ok(!cut(short, under).equals(cut(full, under)))
})

test('A skylight opens the roof to the sky', (t) => {
  host(t)
  for (const [material, roof] of [
    ['timber', 'gable'],
    ['stone', 'flat'],
  ]) {
    const world = chamber(material, { roof })
    world.entities.push({ id: 'sky', surface: 'floor', x: 230, kind: 'skylight' })
    const map = compileWorld(world)
    const { storeys } = planOf(map, map.regions.get('inside'))
    const top = storeys[0].top + (roof === 'gable' ? -76 : -14)
    // The sky just over the roof, and the same sky through the glass where tiles would be.
    const look = (world) => stage(world, { hour: 12, reducedMotion: true }).draw(inside(0, -80))
    const image = look(world)
    const [sky, pane] = [68, 84].map((y) => at(image, 222, top + y))
    const roofed = at(look(chamber(material, { roof })), 222, top + 84)
    const apart = (a, b) => Math.max(...a.map((tone, i) => Math.abs(tone - b[i])))
    assert.ok(apart(sky, pane) < 40, material + ' shows ' + pane + ' under a sky of ' + sky)
    assert.ok(apart(sky, roofed) > 40)
  }
})

test('A tree with a room in it is hollow, with a door and lit windows, and no other tree is', (t) => {
  host(t)
  const world = chamber('tree', {}, { house: 'tree', theme: 'forest', backdrop: 'woods' })
  world.entities.push(
    ...[100, 160, 330].map((x) => ({ id: 'pine' + x, surface: 'road', x, kind: 'tree' })),
  )
  const map = compileWorld(world)
  const setting = new Setting(map, palettes.forest, 11, () => undefined)
  const looks = ['front', 'pine100', 'pine160', 'pine330'].map((id) =>
    setting.variant(map.entities.get(id)),
  )
  assert.equal(looks[0], 'hollow')
  assert.ok(!looks.slice(1).includes('hollow'))
  // The window over the door, by night.
  const pane = [248, 139, 254, 144]
  assert.ok(glow(stage(world, { hour: 23, reducedMotion: true }).draw(street), pane) > 90)
})

test('Nightfall outside paints a house again, but no rock', (t) => {
  host(t)
  const [house, cave] = ['timber', 'cave'].map((material) => {
    const { sim, draw, renderer } = stage(chamber(material), { hour: 12, reducedMotion: true })
    draw(inside())
    const { misses } = renderer.stats()
    sim.setHour(23)
    draw(inside())
    return renderer.stats().misses - misses
  })
  assert.ok(cave <= house - 8, cave + ' images painted for the cave and ' + house + ' for the house')
})

test('Whoever sits on a chair faces the way it is turned', (t) => {
  host(t)
  for (const [x, more, dir] of [
    [164, {}, 1],
    [236, {}, -1],
    [164, variant('left'), -1],
  ]) {
    const world = chamber('timber')
    world.entities = world.entities.filter(({ surface, kind }) => surface !== 'floor' || kind === 'door')
    world.entities.push(piece('table', 200), piece('chair', x, more), {
      id: 'anna',
      surface: 'floor',
      x: 100,
      kind: 'npc',
    })
    const story = {
      id: 'supper',
      characters: [
        { id: 'anna', actor: 'anna', home: 'seat', schedule: [{ location: 'seat', activity: 'sit' }] },
      ],
      locations: [{ id: 'seat', spot: { entity: 'chair' + x } }],
      dialogues: [
        { id: 'chat', label: 'Talk', nodes: [{ id: 'hi', speaker: 'anna', text: 'Sit down.' }] },
      ],
    }
    const { sim } = stage(world, { story })
    const room = { left: 0, top: 0, right: 400, bottom: 270 }
    const anna = sim.actors(room, 'inside').find(({ id }) => id === 'anna')
    assert.deepEqual([anna.x, anna.activity, anna.dir], [x, 'sit', dir])
  }
})

/** A world with one of its things lit or put out whatever the hour. */
function set(world, kind, lit) {
  for (const entity of world.entities)
    if (entity.kind === kind)
      entity.data = {
        hermatic: { ...entity.data?.hermatic, states: [{ when: {}, set: { lit } }] },
      }
  return world
}

test('Firelight ends at the ground, but falls through a floor into the cellar below it', (t) => {
  host(t)
  const [lit, out] = [true, false].map((on) => {
    const shot = (world, ...view) =>
      stage(set(world, 'hearth', on), { hour: 22, reducedMotion: true }).draw(inside(...view))
    return { room: shot(chamber('timber')), house: shot(homestead(), 20, 80) }
  })
  const same = (view, box) => cut(lit[view], box).equals(cut(out[view], box))
  assert.ok(!same('room', [150, 200, 230, 210]), 'The floor before the hearth is dark')
  assert.ok(same('room', [0, 214, 480, 270]), 'Light shines into the ground')
  assert.ok(!same('house', [210, 140, 290, 160]), 'No light falls into the cellar')
  assert.ok(same('house', [0, 238, 480, 270]), 'Light shines into the ground under the cellar')
})

test('A lantern goes out when everyone in the house is asleep, unless it keeps hours of its own', (t) => {
  host(t)
  const around = (world) => {
    const { x, y } = compileWorld(world).entities.get(
      world.entities.find(({ kind, surface }) => kind === 'lantern' && surface !== 'street').id,
    )
    return [x + 20 - 12, y - 76, x + 20 + 12, y - 40]
  }
  const shine = (game, hour) => {
    const { world, story } = game.world ? game : { world: game }
    return glow(stage(world, { hour, story, reducedMotion: true }).draw(inside(-20, 0)), around(world))
  }
  assert.ok(shine(inn(), 3) < shine(inn(), 20) * 0.7, 'It burns over an empty room')
  const { world, story } = inn()
  const kept = { world: set(world, 'lantern', true), story }
  assert.ok(shine(kept, 3) > shine(inn(), 3) * 1.4, 'Its own hours do not hold')
  // Nobody lives here to put it out.
  assert.ok(shine(chamber('timber'), 3) > shine(set(chamber('timber'), 'lantern', false), 3) * 1.4)
})

test('Nothing glows in the rock around a cave, or in the spur behind its door', () => {
  const map = compileWorld(chamber('cave'))
  const plan = planOf(map, map.regions.get('inside'))
  const { left, right } = plan.storeys[0]
  const door = { left: 200, right: 224, top: 152, bottom: 200 }
  const shine = (seed, fronts) => new Shell(plan, seed, fronts).lights(-200, 600).map(({ x }) => x)
  let behind = 0
  for (let seed = 0; seed < 20; seed++) {
    assert.ok(shine(seed, []).every((x) => x >= left && x <= right))
    behind += shine(seed, []).filter((x) => x > 181 && x < 243).length
    // Rock comes forward 20 pixels or more to either side of the door.
    assert.ok(shine(seed, [door]).every((x) => x < 181 || x > 243))
  }
  assert.ok(behind > 0)
})

test('The tiles of a house darken one after the other as the sun goes down', (t) => {
  host(t)
  const { sim, draw } = stage(homestead(), { hour: 17.2 })
  const { paint } = Shell.prototype
  let fresh = 0
  t.mock.method(Shell.prototype, 'paint', function (p, cache, ...rest) {
    const { misses } = cache.stats()
    paint.call(this, p, cache, ...rest)
    fresh = cache.stats().misses - misses
  })
  draw(inside())
  const tiles = fresh
  let all = 0
  // The night deepens by an eighth in this time.
  while (sim.environment.hour < 17.4) {
    for (let i = 0; i < 4; i++) sim.step({})
    draw(inside())
    assert.ok(fresh <= 1, fresh + ' in one frame at ' + sim.environment.hour)
    all += fresh
  }
  assert.ok(tiles > 4)
  assert.equal(all, tiles, 'each tile takes the step')
})
