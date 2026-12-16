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

const coast: Palette = {
  sky: '#539dd0',
  haze: '#ffe7ad',
  far: '#a6bfbe',
  ridge: '#759fb1',
  shadow: '#5986a0',
  shore: '#36617c',
  sea: '#288fa3',
  foam: '#9ce7ce',
  leaf: '#194c52',
  moss: '#3f8462',
  grass: '#92bd53',
  sunlit: '#f3e87a',
  stone: '#735360',
  soil: '#493752',
  deep: '#25243f',
}

export const palettes = {
  coast,
  forest: {
    ...coast,
    sky: '#4d9b9a',
    haze: '#f8e8a5',
    far: '#99b997',
    ridge: '#639f90',
    shadow: '#4d8380',
    shore: '#295a64',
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
    far: '#d18a85',
    ridge: '#a66879',
    shadow: '#814f77',
    shore: '#54436a',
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
    far: '#b9ccdf',
    ridge: '#89aaca',
    shadow: '#6683a6',
    shore: '#3f5d83',
    sea: '#448db1',
    leaf: '#214962',
    moss: '#47868b',
    grass: '#addae1',
    sunlit: '#fffef4',
  },
  desert: {
    sky: '#58a6c8',
    haze: '#ffe2a6',
    far: '#e4b48c',
    ridge: '#d6935f',
    shadow: '#b0694b',
    shore: '#874a44',
    sea: '#3e9a9b',
    foam: '#c9f3d8',
    leaf: '#4f5b3b',
    moss: '#8a954e',
    grass: '#e9c670',
    sunlit: '#fff1aa',
    stone: '#a9634c',
    soil: '#7a4440',
    deep: '#3e2739',
  },
} satisfies Record<string, Palette>

export function paletteFor(theme = 'coast'): Palette {
  return Object.hasOwn(palettes, theme) ? palettes[theme as keyof typeof palettes] : palettes.coast
}
