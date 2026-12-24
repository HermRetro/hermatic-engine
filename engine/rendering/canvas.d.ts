type Tile = HTMLCanvasElement | OffscreenCanvas

/** Seven concentric bands in one color filling a square tile, 128 pixels by default. Alpha falls as a square toward the rim. */
export function bands<T extends Tile>(color: number, tile?: T): T
export function software(target: Tile): (batch: unknown, source: unknown, clip?: unknown) => void
