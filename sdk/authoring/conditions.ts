import type { Condition } from '../simulation/conditions.ts'
import { dark, during } from '../simulation/environment.ts'

// Windows start and end on whole hours, as do day and night.
const hoursOf = ({ hours }: Condition) =>
  Array.from({ length: 24 }, (_, hour) => hour).filter((hour) => !hours || during(hours, hour))

// Listing several names asks for any one of them.
const within = (inner: string[] | undefined, outer: string[] | undefined) =>
  !outer || (!!inner && inner.every((name) => outer.includes(name)))

/** Why no progress can ever satisfy a condition. */
export function impossible({ flags = [], items = [], without = [] }: Condition) {
  const flag = flags.find((id) => without.includes(id))
  if (flag !== undefined) return `This state can never hold. It both needs "${flag}" and rules it out.`
  // Carrying an item raises the flag of the same name.
  const item = items.find((id) => without.includes(id))
  if (item !== undefined)
    return `This state can never hold. Carrying "${item}" also sets the flag it rules out.`
}

/** Whether any of the hours fall in the asked part of the day. */
export function daylight(when: Condition) {
  return when.night === undefined || hoursOf(when).some((hour) => dark(hour) === when.night)
}

/** Whether `outer` holds every time `inner` does. */
export function implies(inner: Condition, outer: Condition) {
  const wide = hoursOf(outer)
  return (
    (['flags', 'without', 'items', 'restored'] as const).every((key) =>
      (outer[key] ?? []).every((id) => inner[key]?.includes(id)),
    ) &&
    within(inner.weather, outer.weather) &&
    within(inner.season, outer.season) &&
    (outer.night === undefined || outer.night === inner.night) &&
    (outer.snow === undefined || outer.snow === inner.snow) &&
    hoursOf(inner).every((hour) => wide.includes(hour))
  )
}
