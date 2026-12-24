import type { PlacedEntity } from '../world/index.ts'
import { furnishing } from '../world/furniture.ts'
import { panes as openings } from './buildings.ts'
import { landmarkVariants } from './landmarks.ts'
import { candle, crystal, type Light } from './light.ts'
import type { Placement } from './placement.ts'
import type { Indoors } from './support.ts'

/** The lights a built-in kind gives off, standing on its base. */
export function glows(
  entity: Pick<PlacedEntity, 'kind' | 'x' | 'y' | 'state'>,
  plan: Placement | null | undefined,
  interior: Indoors,
  variant: string | undefined,
): Light[] {
  const { kind, x, state } = entity
  if (state?.lit === false) return []
  const base = plan?.level ?? entity.y
  switch (kind) {
    case 'lamp':
      // Off its post, a lamp is only its lantern.
      return [{ x, y: base - (plan?.mount && plan.mount.as !== 'stand' ? 7 : 41), radius: 52 }]
    case 'lantern':
      return [{ x, y: base - 7, radius: 46 }]
    case 'tower':
    case 'beacon':
      return [{ x, y: base - 108, radius: 76, color: candle, power: 1.2 }]
    case 'house':
    case 'door':
    case 'tavern':
    case 'tree':
      // Indoors a house is a plain door, and only a tree with a room in it has windows.
      if ((interior && kind !== 'tavern') || (kind === 'tree' && variant !== 'hollow')) return []
      return openings[variant ?? kind].map(([dx, up, radius]) => ({
        x: x + dx,
        y: base - up,
        radius,
        power: 0.65,
      }))
    case 'pickup':
      if (state?.variant === 'coin') return []
      return [{ x, y: base - 11, radius: 22, color: crystal, power: 0.55, flicker: 0.5 }]
    default: {
      const light = furnishing(kind)?.light
      if (!light) return []
      return [{ ...light, x: x + light.x, y: base - light.y, ...(kind === 'campfire' && { embers: 6 }) }]
    }
  }
}

/** Whether a built-in kind gives light when lit, in a room or out of doors. */
export const givesLight = (kind: string, interior: Indoors, variant = landmarkVariants[kind]?.[0]) =>
  !!glows({ kind, x: 0, y: 0 }, null, interior, variant).length
