const hermatic = (data) => ({ data: { hermatic: data } })
const mount = (as, lift, more = {}) => ({ mount: { as, lift, ...more } })
const dark = (lit) => (lit ? {} : { states: [{ when: {}, set: { lit: false } }] })

const crate = {
  colors: { a: '#29233e', b: '#dd8b50', c: '#89484c' },
  frames: [
    [
      'aaaaaaaaaaaa',
      'abbbbbbbbbba',
      'abccccccccba',
      'abcbbbbbbcba',
      'abccccccccba',
      'abbbbbbbbbba',
      'aaaaaaaaaaaa',
      '............',
    ],
  ],
}

const lodge = (lit) => ({
  recipe: {
    width: 96,
    height: 90,
    layers: [
      {
        id: 'walls',
        pieces: [
          { kind: 'cabin', x: 48, y: 88, width: 84, height: 64, floors: 2, roof: 'gambrel', lit },
        ],
      },
    ],
  },
})

/** A waterside street that uses every mount, art for its own kinds, a pier and distant buildings. */
export function village({ theme = 'coast', backdrop = 'lake', lit = true, hero } = {}) {
  const light = dark(lit)
  const place = (id, kind, surface, x, data) => ({
    id,
    kind,
    surface,
    x,
    ...(data && hermatic(data)),
  })
  return {
    version: 1,
    id: 'village',
    seed: 3,
    spawn: 'start',
    art: { crate: { sprite: crate }, lodge: { ...lodge(false), lit: lodge(true) } },
    regions: [
      {
        id: 'street',
        name: 'Street',
        kind: 'outdoor',
        theme,
        backdrop,
        bounds: { left: 0, top: -120, right: 1100, bottom: 270 },
      },
    ],
    surfaces: [
      {
        id: 'land',
        region: 'street',
        points: [
          [0, 190],
          [260, 190],
          [420, 200],
          [600, 196],
        ],
      },
      {
        id: 'pier',
        region: 'street',
        style: 'deck',
        points: [
          [600, 196],
          [830, 196],
        ],
      },
      {
        id: 'east',
        region: 'street',
        points: [
          [900, 180],
          [1100, 190],
        ],
      },
    ],
    entities: [
      place('start', 'spawn', 'land', 190, hero && { hero }),
      place('tavern', 'tavern', 'land', 100, light),
      place('porch', 'lantern', 'land', 84, { ...mount('wall', 20, { on: 'tavern' }), ...light }),
      place('post', 'lantern', 'land', 230, { ...mount('wall', 34), ...light }),
      place('oak', 'tree', 'land', 300),
      place('bough', 'lantern', 'land', 325, { ...mount('hang', 30, { on: 'oak' }), ...light }),
      place('gallows', 'lantern', 'land', 375, { ...mount('hang', 30), ...light }),
      place('barrel', 'barrel', 'land', 415),
      place('lid', 'lantern', 'land', 415, { ...mount('stand', 0, { on: 'barrel' }), ...light }),
      place('trestle', 'chest', 'land', 455, mount('stand', 24)),
      place('notice', 'sign', 'land', 510, mount('hang', 34)),
      place('crate', 'crate', 'land', 560),
      place('stacked', 'crate', 'land', 563, mount('stand', 0, { on: 'crate' })),
      place('bollard', 'mooring', 'pier', 815),
      place('watch', 'lamp', 'pier', 720, light),
      place('lodge', 'lodge', 'east', 1000, {
        states: [{ when: { night: true }, set: { lit } }],
        light: { color: '#f3a14e', radius: 46, height: 20 },
      }),
      place('headland', 'tower', 'land', 330, { ...mount('stand', 0, { depth: 0.4 }), ...light }),
      place('hamlet', 'house', 'land', 430, { ...mount('stand', 0, { depth: 0.6 }), ...light }),
      place('mill', 'windmill', 'pier', 700, mount('stand', 20, { depth: 0.3 })),
    ],
    links: [],
  }
}
