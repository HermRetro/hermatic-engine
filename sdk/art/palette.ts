import { buffer, type Canvas } from './cache.ts'

export interface Palette {
  sky: string
  haze: string
  far: string
  ridge: string
  shadow: string
  shore: string
  sea: string
  foam: string
  leaf: string
  moss: string
  grass: string
  sunlit: string
  stone: string
  soil: string
  deep: string
}

/** The colors of a land with the leaves of a season over them, or with hardly any in winter. */
export interface Foliage extends Palette {
  bare?: boolean
  snowed?: boolean
  /** What a pine keeps of its own colors all year. */
  needles?: Partial<Palette>
}

const coast: Palette = {
  sky: '#539dd0',
  haze: '#ffe7ad',
  far: '#7fa3b0',
  ridge: '#6793ab',
  shadow: '#477392',
  shore: '#244a69',
  sea: '#288fa3',
  foam: '#9ce7ce',
  leaf: '#194c52',
  moss: '#3f8462',
  grass: '#92bd53',
  sunlit: '#f3e87a',
  stone: '#735360',
  soil: '#493752',
  deep: '#191a35',
}

export const palettes = {
  coast,
  forest: {
    ...coast,
    sky: '#4d9b9a',
    haze: '#f8e8a5',
    far: '#7ba694',
    ridge: '#558d84',
    shadow: '#386e70',
    shore: '#1d4854',
    sea: '#226775',
    leaf: '#18474a',
    moss: '#3e8049',
    grass: '#89b549',
    sunlit: '#ffed92',
  },
  dusk: {
    ...coast,
    sky: '#9b789f',
    haze: '#ffcb91',
    far: '#b56f7c',
    ridge: '#985873',
    shadow: '#744669',
    shore: '#45335c',
    sea: '#745694',
    foam: '#ffe3ba',
    leaf: '#543352',
    moss: '#b34953',
    grass: '#f58c4a',
    sunlit: '#ffdb74',
  },
  alpine: {
    ...coast,
    sky: '#729dce',
    haze: '#fff6e3',
    far: '#93aed0',
    ridge: '#7b9dc4',
    shadow: '#527299',
    shore: '#2c4a72',
    sea: '#448db1',
    leaf: '#214962',
    moss: '#47868b',
    grass: '#addae1',
    sunlit: '#fffef4',
  },
  desert: {
    sky: '#58a6c8',
    haze: '#ffe2a6',
    far: '#d3966f',
    ridge: '#c27a50',
    shadow: '#9c5743',
    shore: '#6f3a40',
    sea: '#3e9a9b',
    foam: '#c9f3d8',
    leaf: '#4f5b3b',
    moss: '#8a954e',
    grass: '#e9c670',
    sunlit: '#fff1aa',
    stone: '#a9634c',
    soil: '#7a4440',
    deep: '#2a1b31',
  },
} satisfies Record<string, Palette>

export function paletteFor(theme = 'coast'): Palette {
  return Object.hasOwn(palettes, theme) ? palettes[theme as keyof typeof palettes] : palettes.coast
}

/**
 * Overrides as #RRGGBB, the form the sky and the night blend. The canvas reads
 * any other CSS color, so an override can also be a name or a short code.
 */
export function overrides(canvas: Canvas, palette: Partial<Palette> = {}): Partial<Palette> {
  const plain: Partial<Palette> = {}
  for (const [key, color] of Object.entries(palette)) {
    if (color === undefined) continue
    plain[key as keyof Palette] = /^#[0-9a-f]{6}$/i.test(color) ? color : resolve(canvas, key, color)
  }
  return plain
}

function resolve(canvas: Canvas, key: string, color: string) {
  const ctx = buffer(canvas, 1, 1)
  // An unreadable color leaves the fill as it was.
  const read = (fallback: string) => {
    if (!ctx) return ''
    ctx.fillStyle = fallback
    ctx.fillStyle = color
    ctx.fillRect(0, 0, 1, 1)
    const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data
    return '#' + ((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')
  }
  const found = read('#000000')
  if (!found || found !== read('#ffffff'))
    throw Error(`Palette color ${key} must be #RRGGBB, not ${color}`)
  return found
}
