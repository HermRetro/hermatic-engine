import { during } from '../../../lib/simulation/environment.js'
import { wayfinder } from '../../../lib/simulation/routes.js'
import { seat } from '../../../lib/simulation/stands.js'

// Two of these make an outdoor region a village, where a visitor expects company.
const dwellings = new Set(['house', 'tavern', 'stall'])
// The hours a visitor is about.
const waking = { from: 7, to: 21 }
const half = Array.from({ length: 48 }, (_, i) => i / 2)

const clock = (hour) => String(Math.floor(hour)).padStart(2, '0') + ':' + (hour % 1 ? '30' : '00')
const range = ([start, end]) => clock(start) + ' to ' + clock(end)
const quoted = (names) => names.map((name) => `"${name}"`).join(', ')

// Everywhere the schedule can have a person at an hour. Weather, flags and quests may go either way.
function plansAt({ character }, hour) {
  const plans = []
  for (const { when = {}, location, activity } of character.schedule ?? []) {
    if (when.hours && !during(when.hours, hour)) continue
    plans.push({ location, activity })
    if (Object.keys(when).every((key) => key === 'hours')) return plans
  }
  plans.push({ location: character.home })
  return plans
}

function society(map, story, shut) {
  const night = (hour) => hour < 6 || hour >= 18
  const regionOf = ({ surface }) => map.surfaces.get(surface).region
  const people = seat(map, story, wayfinder(map))
  // The regions where a person is awake and within the player's reach at an hour.
  function met(person, hour) {
    const regions = new Set()
    for (const { location, activity } of plansAt(person, hour)) {
      const stand = person.stands.get(location) ?? person.own
      const region = regionOf(stand)
      const asleep =
        activity === 'sleep' ||
        (activity === undefined &&
          location !== undefined &&
          location === person.character.home &&
          night(hour) &&
          map.regions.get(region).kind === 'interior')
      if (!asleep && !shut.has(region) && !shut.has(stand.surface)) regions.add(region)
    }
    return regions
  }
  return { people, met }
}

function checkNeverMet({ people, met }, report) {
  const missing = new Set()
  for (const person of people) {
    if (half.some((hour) => met(person, hour).size)) continue
    const { id } = person.character
    missing.add(person)
    report('never-met', {
      id: person.actor,
      character: id,
      message: `"${id}" is asleep or out of the player's reach at every hour. Give them a waking hour at a location with a spot the player can walk to.`,
    })
  }
  return missing
}

function checkEmptyHours(map, { people, met }, report) {
  const hours = half.filter((hour) => hour >= waking.from && hour < waking.to)
  const actors = new Set(people.map(({ actor }) => actor))
  for (const { id: region, name, kind } of map.regions.values()) {
    const here = [...map.entities.values()].filter((e) => e.region === region)
    if (kind !== 'outdoor' || here.filter((e) => dwellings.has(e.kind)).length < 2) continue
    // Someone with no schedule is always in.
    if (here.some((e) => e.kind === 'npc' && !actors.has(e.id))) continue
    const empty = hours.filter((hour) => !people.some((person) => met(person, hour).has(region)))
    if (empty.length * 2 <= hours.length) continue
    report('empty-hour', {
      id: region,
      hours: empty,
      message: `Nobody can be met in "${name}" for ${empty.length / 2} of the ${waking.to - waking.from} hours from ${range([waking.from, waking.to])}, first at ${clock(empty[0])}. Send someone there to work, or stagger the hours people spend indoors.`,
    })
  }
}

function checkCrowds({ people }, report) {
  const crowds = new Map()
  for (const { character, stands } of people)
    for (const [location, { crowded }] of stands)
      if (crowded) crowds.set(location, [...(crowds.get(location) ?? []), character.id])
  for (const [location, late] of crowds) {
    const everyone = people
      .filter(({ stands }) => stands.has(location))
      .map(({ character }) => character.id)
    report('crowd', {
      id: location,
      people: everyone,
      message: `"${location}" has no room for ${quoted(late)} beside the others who are there at the same hours, so people stand inside each other. Move the spot along the surface, or give ${quoted(late)} other hours or another location.`,
    })
  }
}

// Every rule that moves a quest on, with the command that opens it and the hours it allows.
function* steps(story) {
  for (const { id, when, nodes } of story.dialogues ?? [])
    for (const { choices = [] } of nodes)
      for (const choice of choices)
        if (choice.advance)
          yield { type: 'talk', id, quests: choice.advance, hours: [when?.hours, choice.when?.hours] }
  const rules = {
    action: story.actions,
    craft: story.recipes,
    restore: story.locations?.flatMap(({ id, restore }) => (restore ? { id, ...restore } : [])),
  }
  for (const [type, list = []] of Object.entries(rules))
    for (const { id, when, advance } of list)
      if (advance) yield { type, id, quests: advance, hours: [when?.hours] }
}

function checkQuestHours(map, story, { people, met }, missing, report) {
  for (const { type, id, quests, hours } of steps(story)) {
    const windows = hours.filter(Boolean)
    if (!windows.length) continue
    const givers = [...map.entities.values()].filter((e) =>
      e.data?.hermatic?.story?.some((command) => command.type === type && command.id === id),
    )
    const cast = givers.map((e) => people.find(({ actor }) => actor === e.id))
    // Anything that stays put offers its step whenever the hours allow.
    if (!cast.length || cast.some((person) => !person || missing.has(person))) continue
    const open = half.filter((hour) => windows.every((window) => during(window, hour)))
    if (open.some((hour) => cast.some((person) => met(person, hour).size))) continue
    const [[quest, stage]] = Object.entries(quests)
    const names = quoted(cast.map(({ character }) => character.id))
    report('quest-hours', {
      id: cast[0].actor,
      command: { type, id },
      quest,
      stage,
      message: `The "${stage}" step of quest "${quest}" needs ${names} from ${windows.map(range).join(' and ')}, but ${names} is asleep or out of reach then. Widen the hours of ${type} "${id}", or change the schedule.`,
    })
  }
}

/** Hints about when and where the people of a story can be met. `shut` holds what the player cannot reach. */
export function checkPeople(map, story, shut, report) {
  const village = society(map, story, shut)
  if (!village.people.length) return
  const missing = checkNeverMet(village, report)
  checkEmptyHours(map, village, report)
  checkCrowds(village, report)
  checkQuestHours(map, story, village, missing, report)
}
