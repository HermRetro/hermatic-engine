import { createSimulation } from '../../lib/simulation/index.js'
import { ProjectError } from '../problem.mjs'
import { cast, whereabouts } from './whereabouts.mjs'

// Five minutes of the clock between looks. A person covers a few steps in that time.
const looks = 288
const usual = [6, 9, 12, 15, 18, 21]
const round = (n) => Math.round(n * 100) / 100

/** Read `--hours 6,12` for a day view. */
export function hoursOf(text) {
  return text?.split(',').map((hour) => (hour.trim() ? Number(hour) : NaN))
}

function look(sim, { id, actor }, hour) {
  const here = whereabouts(sim, actor)
  const plan = sim.story.schedule(id, sim.environment)
  return { hour, here, place: plan?.location ?? null, doing: here?.activity ?? plan?.activity }
}

const moved = (a, b) => a.region !== b.region || a.x !== b.x

// Split a day of looks into stays in one place, one for each thing done there, and walks. Someone at a door is out of sight for a moment.
function spansOf(seen) {
  const spans = []
  for (const [i, now] of seen.entries()) {
    const { here } = now
    const next = seen[(i + 1) % seen.length].here
    const last = spans.at(-1)
    // Someone who is about to set out, or who turns to greet the player, is already on the way.
    const leaving = here?.greeting || (last && last.looks[0].place !== now.place)
    const walking = !here || here.walking || (leaving && next && moved(here, next))
    const same = last && last.looks[0].place === now.place && last.looks[0].doing === now.doing
    if (last?.walking === !!walking && (walking || same)) last.looks.push(now)
    else spans.push({ walking: !!walking, looks: [now] })
  }
  // Stopping to light a lamp is part of the walk.
  for (let i = spans.length - 2; i > 0; i--)
    if (
      !spans[i].walking &&
      spans[i].looks.length === 1 &&
      spans[i - 1].walking &&
      spans[i + 1].walking
    ) {
      spans[i - 1].looks.push(...spans[i].looks, ...spans[i + 1].looks)
      spans.splice(i, 2)
    }
  return spans
}

// A walk leads from the stay before it to the stay after it, by way of midnight if need be.
function walkOf(spans, index) {
  const beside = (step) => {
    for (let i = 1; i < spans.length; i++) {
      const span = spans.at((index + step * i + spans.length) % spans.length)
      if (!span.walking) return span.looks[0].place
    }
    return null
  }
  const via = []
  for (const { here } of spans[index].looks)
    if (here && via.at(-1) !== here.surface) via.push(here.surface)
  return { from: beside(-1), to: beside(1), via }
}

const spotOf = ({ region, surface, x }) => ({ region, surface, x: Math.round(x) })

function describe(spans, index, now) {
  const { walking, looks } = spans[index]
  if (looks.every(({ here }) => !here)) return { outOfSight: true }
  if (walking) return { walking: walkOf(spans, index) }
  const { place, doing, here } = now?.here ? now : looks[0]
  return { place, ...(doing !== undefined && { doing }), ...spotOf(here) }
}

/** Follow each person of the story through one day, from any save of the game. */
export function dayView(map, options, { save, who, hours = usual } = {}) {
  if (!cast(options.story).length)
    throw new ProjectError(
      'No person of a story is on this map. Give a character an actor, the ID of the entity that stands for them.',
    )
  if (!(hours.length >= 1 && hours.length <= 24 && hours.every((h) => h >= 0 && h < 24)))
    throw new ProjectError('Expected 1–24 hours in [0, 24)')
  const people = cast(options.story).filter(
    ({ id, actor }) => who === undefined || [id, actor].includes(who),
  )
  if (!people.length)
    throw new ProjectError(
      `No person "${who}". Name one of ` +
        cast(options.story)
          .map(({ id }) => id)
          .join(', '),
    )
  // Looking ahead must not disturb the game or reach its hooks.
  const sim = createSimulation(map, { ...options, onEvent: undefined })
  function at(hour) {
    if (save) sim.load(save)
    sim.setHour(hour)
    return sim
  }
  const seen = people.map(() => [])
  for (let i = 0; i < looks; i++) {
    const hour = (i * 24) / looks
    at(hour)
    for (const [n, person] of people.entries()) seen[n].push(look(sim, person, hour))
  }
  return {
    day: at(0).environment.day,
    people: people.map((person, n) => {
      const spans = spansOf(seen[n])
      const spanAt = (hour) => spans.findLastIndex(({ looks }) => looks[0].hour <= hour)
      return {
        id: person.id,
        ...(person.name && { name: person.name }),
        actor: person.actor,
        at: hours.map((hour) => {
          const now = look(at(hour), person, hour)
          const { here } = now
          return {
            hour,
            ...describe(spans, spanAt(hour), now),
            ...(here && spotOf(here)),
          }
        }),
        day: spans.map(({ looks }, i) => ({
          from: round(looks[0].hour),
          to: round(spans[i + 1]?.looks[0].hour ?? 24),
          ...describe(spans, i),
        })),
      }
    }),
  }
}
