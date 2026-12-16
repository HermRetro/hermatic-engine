export interface Movement {
  speed: number
  jumpSpeed: number
  gravity: number
  coyoteTime?: number
  maxSlope?: number
  /** How far below a water surface the feet of a resting swimmer float. Defaults to 19. */
  floatDepth?: number
}
interface Input {
  left?: boolean
  right?: boolean
  jump?: boolean
  held?: boolean
  up?: boolean
  down?: boolean
  drop?: boolean
}
interface Span {
  left: number
  right: number
}
interface Shape extends Span {
  id?: string | null
  top?: number
  bottom?: number
  solid?: boolean
  points?: readonly (readonly number[])[]
  surface?(x: number): number
  at?(x: number): unknown
  trail?: string
}
export interface Contour extends Shape {
  id: string
  surface(x: number): number
}
interface Body {
  x: number
  y: number
  vx: number
  vy: number
  ground: unknown
}
interface Hero extends Body {
  dir: number
  buffer: number
  landing: number
  lastFloor: number
  coyote?: number
}
export const heroSize: { half: number; height: number }
export const speed: number
export const terminalSpeed: number
export const defaultMovement: Movement
export function box<T extends object = object>(
  left: number,
  top: number,
  right: number,
  bottom: number,
  props?: T,
): Shape & { top: number; bottom: number; solid: true } & T
export function contour<T extends object = object>(
  points: readonly (readonly number[])[],
  props?: T,
): Shape & { top: number; bottom: number; surface(x: number): number } & T
export function sweep<T extends Shape>(
  body: Body,
  size: typeof heroSize,
  dx: number,
  dy: number,
  shapes: T[],
  maxSlope?: number,
): T | null
export function integrate<T extends Shape>(
  body: Hero,
  input: Input,
  dt: number,
  geometry: T[],
  bounds: Span,
  water?: { top: number } | null,
  movement?: Movement,
): T | null
