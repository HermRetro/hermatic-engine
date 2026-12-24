import { activities, bodies, hairs, hats, outfits, props } from '../../lib/art/index.js'

const hermatic = (data) => ({ data: { hermatic: data } })
const plain = { body: 'slim', hair: 'short', outfit: 'tunic' }

/** Every build, head of hair, outfit, hat and thing to carry, one change at a time. */
export const wardrobe = [
  ...bodies.map((body, i) => ({ ...plain, body, hair: hairs[i], outfit: outfits[i] })),
  ...hairs.map((hair) => ({ ...plain, hair })),
  ...outfits.map((outfit) => ({ ...plain, outfit, hair: 'bob' })),
  ...hats.map((hat, i) => ({ ...plain, hat, hair: hairs[i], outfit: outfits[i] })),
  ...props.map((prop, i) => ({ ...plain, prop, outfit: outfits[i % 8] })),
]

const region = (id) => ({
  id,
  name: 'Fair',
  kind: 'outdoor',
  bounds: { left: 0, top: 0, right: 1920, bottom: 270 },
})
const lamp = (x, i, surface = 'road') => ({ id: 'lamp-' + i, kind: 'lamp', surface, x })

/** The whole wardrobe in a line along a rolling road. */
export function parade() {
  return {
    version: 1,
    id: 'parade',
    seed: 404,
    spawn: 'start',
    regions: [region('fair')],
    surfaces: [
      {
        id: 'road',
        region: 'fair',
        points: Array.from({ length: 17 }, (_, i) => [i * 120, i % 2 ? 176 : 196]),
      },
    ],
    entities: [
      { id: 'start', kind: 'spawn', surface: 'road', x: 14 },
      ...[330, 700, 1070, 1440, 1810].map((x, i) => lamp(x, i)),
      ...wardrobe.map((look, i) => ({
        id: 'person-' + i,
        kind: 'npc',
        surface: 'road',
        x: 56 + i * 46,
        ...hermatic({ look }),
      })),
    ],
    links: [],
  }
}

/** Out and about beside the player, who is greeted by the first. */
const passers = [
  { id: 'greeter', x: 1662, look: { ...plain, outfit: 'apron', hair: 'bun' } },
  { id: 'porter', x: 1860, activity: 'carry', look: { ...plain, body: 'stout', hat: 'cap' } },
  { id: 'watch', x: 1800, look: { ...plain, outfit: 'cloak', hat: 'hood', prop: 'lantern' } },
  { id: 'walker', x: 1740, look: { ...plain, outfit: 'dress', hair: 'tail', body: 'tall' } },
]

/** Everything people do, on a green beside a pond, with one of them on the way across. */
export function market() {
  const at = (i) => (i < 4 ? 70 + i * 90 : 560 + (i - 4) * 84)
  // The angler sits at the brink of the pond.
  const order = [...activities.filter((name) => name !== 'fish')]
  order.splice(3, 0, 'fish')
  const doing = order.map((activity, i) => ({
    id: activity,
    activity,
    x: activity === 'fish' ? 386 : at(i),
    look: { seed: i * 5 + 2 },
  }))
  return {
    world: {
      version: 1,
      id: 'market',
      seed: 404,
      spawn: 'start',
      regions: [region('green')],
      surfaces: [
        {
          id: 'green',
          region: 'green',
          points: [
            [0, 190],
            [396, 190],
            [412, 232],
            [500, 232],
            [516, 190],
            [1300, 184],
            [1920, 194],
          ],
        },
      ],
      volumes: [
        {
          id: 'pond',
          region: 'green',
          kind: 'water',
          bounds: { left: 398, top: 196, right: 514, bottom: 232 },
        },
      ],
      entities: [
        { id: 'start', kind: 'spawn', surface: 'green', x: 1640 },
        ...[210, 760, 1180, 1500].map((x, i) => lamp(x, i, 'green')),
        ...doing.map(({ id, x, look }) => ({
          id,
          kind: 'npc',
          surface: 'green',
          x,
          ...hermatic({ look }),
        })),
        ...passers.map(({ id, x, look }) => ({
          id,
          kind: 'npc',
          surface: 'green',
          x,
          ...hermatic({ look }),
        })),
      ],
      links: [],
    },
    story: {
      id: 'market',
      locations: [
        ...doing.map(({ id }) => ({ id, spot: { entity: id } })),
        ...passers.map(({ id, x }, i) => ({
          id: id + '-off',
          spot: { surface: 'green', x: x - i * 260 },
        })),
      ],
      characters: [
        ...doing.map(({ id, activity }) => ({
          id,
          actor: id,
          schedule: [{ location: id, activity }],
          ...(id === 'sit' && { barks: [{ text: 'Fine weather for it. The bream are rising again.' }] }),
        })),
        ...passers.map(({ id, activity }) => ({
          id,
          actor: id,
          schedule: [13, 21].map((hour) => ({
            when: { hours: [hour, hour + 3] },
            location: id + '-off',
            ...(activity && { activity }),
          })),
        })),
      ],
    },
  }
}

/** Set the clock just before some of them leave, and follow them a little way. */
export function setOff(sim, hour) {
  sim.setHour(hour - 0.01)
  const bounds = sim.map.regions.get('green').bounds
  const walking = () => sim.actors(bounds, 'green').some((actor) => actor.walking)
  for (let i = 0; i < 4000 && !walking(); i++) sim.step({})
  for (let i = 0; i < 110; i++) sim.step({})
}
