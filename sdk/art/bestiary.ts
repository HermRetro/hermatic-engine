import type { Body, Species } from '../world/types.ts'
import type { Sprite } from './pixels.ts'

/** The colors of a body: its coat, the shade under it, the light on it, its belly and its markings. */
export type Pelt = Required<NonNullable<Species['palette']>>

/** A sprite and where its top left corner lies: right of the middle and up from the ground. */
export type Part = readonly [rows: Sprite, x: number, up: number]

/** Four legs: how far the hips are from the middle, how long the legs are and how far each stride goes. */
interface Gait {
  rear: number
  fore: number
  leg: number
  walk: number
  run: number
  /** Hooves instead of paws. */
  hoof?: boolean
}

/** Everything that tells one body from another. `e` marks an eye, which closes in sleep. */
export interface Beast {
  pelt: Pelt
  /** How far from the middle the art touches the ground when it lies or sits. */
  base: readonly [left: number, right: number]
  gait?: Gait
  /** On its feet, from the back forward: the tail, the trunk and the head. */
  tail?: Part
  trunk: Part
  head?: Part
  /** The head down at the grass or the water. */
  bowed?: Part
  /** A neck from the shoulder, for a body that carries its head on one. */
  neck?: {
    from: readonly [x: number, up: number]
    to: readonly [x: number, up: number]
    bowed: readonly [x: number, up: number]
  }
  /** Sitting up, when that is not standing still. */
  seated?: Part
  lying?: Part
  /** Stretched out in a leap. */
  leap?: Part
  /** Rows of the trunk that are the head, and how far it dips to eat. */
  crown?: { rows: number; dip: readonly [x: number, down: number] }
  /** Goes forward in hops. */
  hops?: boolean
  /** The height, length and breadth of a wing, and how far apart the feet are on their shanks. */
  wing?: { up: number; span: number; chord: number; spread: number; shank: number }
}

// Drawn facing right. c coat, s shade, l light, b belly, m mark, k ink, w white, e eye.
export const beasts: Record<Body, Beast> = {
  fox: {
    pelt: {
      coat: '#dc7745',
      shade: '#9e4750',
      light: '#f39a55',
      belly: '#fff3bb',
      mark: '#4a2f42',
    },
    base: [-10, 9],
    gait: { rear: -6, fore: 6, leg: 6, walk: 14, run: 30 },
    tail: [
      [
        '.....cccc.....',
        '...cclllccc...',
        '.bbllcccccccc.',
        'bbbbccccccccss',
        '.bbbbcccsssss.',
        '...bbssss.....',
      ],
      -20,
      13,
    ],
    trunk: [
      [
        '..llllcc....ll..',
        '.clllllcccclllc.',
        'ccccccccccccccbb',
        'ccccccccccccccbb',
        'scccccccccccbbb.',
        '.sscccssssbbbb..',
        '..ss.......ss...',
      ],
      -9,
      12,
    ],
    head: [
      [
        '.m....m.....',
        '.cm..cm.....',
        '.csc.csc....',
        '.cccccc.....',
        'clllcccc....',
        'cccccecccc..',
        'bccccccccccm',
        'bbbbbbbbbb..',
        '.bbbbb......',
      ],
      3,
      20,
    ],
    bowed: [
      [
        '..m...m...',
        '..cm..cm..',
        'ccccccccc.',
        '.clllcccc.',
        '.ccccceccc',
        '..bccccccc',
        '..bbbbcccc',
        '...bbbbccc',
        '....bbbbc.',
        '......bbm.',
      ],
      4,
      11,
    ],
    seated: [
      [
        '............m....m..',
        '............cm..cm..',
        '............cscccs..',
        '............cccccc..',
        '...........clllcccc.',
        '...........ccccecccc',
        '...........bcccccccm',
        '..........cbbbbbbb..',
        '.........clcbbbb....',
        '........cllccbbb....',
        '.......clllccbbb....',
        '......cclllccbbb....',
        '.....ccccccccbbb....',
        '.ccccccccccccbb.....',
        'bbclllccccccscc.....',
        'bbbbcccccsssscc.....',
        '.bbbbcssssss.mm.....',
      ],
      -12,
      17,
    ],
    lying: [
      [
        '.............m...m....',
        '....llllllll.cm..cm...',
        '..cllllllllcccccccccc.',
        '.clllcccccccccllllccc.',
        '.cccccccccccccccccecccc',
        'cccccscccccccccccccccm',
        'cccccssccccccbbbbbbb..',
        'bccccccssllllcbbbbb...',
        'bbbcclllllllllcccc....',
        '.bbbbcccccccssss......',
      ],
      -10,
      10,
    ],
  },
  cat: {
    pelt: {
      coat: '#d76c46',
      shade: '#994442',
      light: '#f39a55',
      belly: '#ffe1a0',
      mark: '#994442',
    },
    base: [-10, 10],
    gait: { rear: -5, fore: 5, leg: 5, walk: 11, run: 24 },
    tail: [
      ['cc......', 'lcc.....', '.lc.....', '.lc.....', '..lc....', '..lccc..', '...ccccc', '.....sss'],
      -13,
      16,
    ],
    trunk: [
      [
        '.llmllmllmll..',
        'cclmllmllmlcc.',
        'cccmccmccmcccc',
        'cccmccmccccccb',
        'scccccccccccb.',
        '.sscssssssbb..',
      ],
      -8,
      10,
    ],
    head: [
      ['.c...c..', '.cc.cc..', '.csccsc.', 'clmmlccc', 'cccecccc', 'ccccccbb', '.ccbbbm.', '..bbbb..'],
      3,
      17,
    ],
    bowed: [
      ['.c...c..', '.cc.cc..', 'csccsc..', 'clmmlcc.', '.cccccc.', '.ccceccc', '..cccbbb', '...cbbm.'],
      4,
      8,
    ],
    seated: [
      [
        '......c...c....',
        '......cc.cc....',
        '......csccsc...',
        '.....clmmlccc..',
        '.....cccecccc..',
        '.....ccccccbb..',
        '......ccbbbm...',
        '.....lcbbbb....',
        '....llccbb.....',
        '...mlccccb.....',
        '...lmcccbb.....',
        '..mllccccb.....',
        '..lmccccbb.....',
        '..cccccccb..cc.',
        'c.cccccscb.ccl.',
        'lcccccsscccc...',
        '.lccccccbbb....',
      ],
      -7,
      17,
    ],
    lying: [
      [
        '............c....c...',
        '............cc..cc...',
        '....llllll..cscccsc..',
        '..clmllmllmccllllccc.',
        '.clmllmllmlcclmmlccc.',
        '.cccmccmccmccccccccc.',
        'ccccmccmccmccceccecc.',
        'ccccccccccccccbbbbc..',
        'sccllllllllllccbmbbb.',
        '.sccccccccccccccbbbb.',
        '..sssssssscllllbbb...',
      ],
      -10,
      10,
    ],
  },
  hare: {
    pelt: {
      coat: '#d8ac96',
      shade: '#997a7f',
      light: '#f0c9ae',
      belly: '#fff3ce',
      mark: '#ec8f87',
    },
    base: [-6, 5],
    trunk: [
      [
        '.......cc.cc..',
        '.......cm.cm..',
        '.......cm.cm..',
        '.......cm.cm..',
        '.......ccccc..',
        '.......clcccc.',
        '...cllcccceccc',
        '..cllllccccccm',
        '.cllllcccbbbb.',
        '.clllccccbb...',
        'bcccccccbbb...',
        'bbcssccccbb...',
        '.bccccsccbb...',
        '..ccccccc.cc..',
      ],
      -7,
      14,
    ],
    crown: { rows: 6, dip: [0, 0] },
    hops: true,
    bowed: [
      [
        '...cc.........',
        '...cccc.cc....',
        '....smccccc...',
        '......scccccc.',
        '...lllccclcccc',
        '..clllllccccec',
        '.cllllccccccccm',
        'bcllccccccbbbb.',
        'bbcssccccbb....',
        '.bccccsccbb....',
        '..ccccccc.cc...',
      ],
      -7,
      11,
    ],
    leap: [
      [
        '....cccc.........',
        '....ssmmccc......',
        '........ccccc....',
        '...lllllccccecc..',
        'b.clllllllcccccm.',
        'bbcccccccccbbb...',
        '.bccccccccbbb....',
        '.ccssccccbbbccc..',
        'ccs........bbbcc.',
        'cc...............',
      ],
      -9,
      10,
    ],
    lying: [
      [
        '...cc.........',
        '..cccccc......',
        '..clllssmccc..',
        '.clllllcccccc.',
        'bclllcccccecc.',
        'bcccscccccccm.',
        '.ccccscccbbbb.',
        '..cccccccccc..',
      ],
      -7,
      8,
    ],
  },
  frog: {
    pelt: {
      coat: '#559575',
      shade: '#35605f',
      light: '#95c572',
      belly: '#f7df99',
      mark: '#406d6b',
    },
    base: [-5, 5],
    trunk: [
      [
        '.......ll...',
        '.......lel..',
        '....lllllll.',
        '..llllllllcc',
        '.clmlllccccc',
        '.cclccccbbbb',
        'scccccsbbbb.',
        'sccccssscbb.',
        '.sssscc.ccc.',
      ],
      -6,
      9,
    ],
    crown: { rows: 3, dip: [1, 2] },
    hops: true,
    leap: [
      [
        '..........ll..',
        '..........lel.',
        '.......lllllcc',
        '....llllllcccc',
        '..clllccccbbb.',
        '.ccccccsbbbcc.',
        'cs.scsss...cc.',
        'cs............',
        '.cc...........',
      ],
      -7,
      9,
    ],
    lying: [
      [
        '.......lll..',
        '....lllllel.',
        '..lllllllccc',
        '.clmlccccccc',
        'scccccsbbbbb',
        'sccccssscbb.',
        '.sssscc.ccc.',
      ],
      -6,
      7,
    ],
  },
  deer: {
    pelt: {
      coat: '#c37859',
      shade: '#8e4d50',
      light: '#dc9a6b',
      belly: '#ffcc87',
      mark: '#edb282',
    },
    base: [-14, 13],
    gait: { rear: -9, fore: 8, leg: 15, walk: 22, run: 46, hoof: true },
    trunk: [
      [
        'b.llllllllllllllll....',
        'bbllbllbllbllblllccc..',
        'bcccccbccbccbccccccccc',
        '.ccccccccccccccccccccc',
        '.ccccccccccccccccccccc',
        '.scccccccccccccccccccc',
        '.ssccccccccccccccccss.',
        '..ssccssssssssssccss..',
        '...sss.........sss....',
      ],
      -12,
      23,
    ],
    neck: { from: [8, 20], to: [12, 30], bowed: [16, 10] },
    head: [
      [
        '.m......m....',
        '.m.m...m...m.',
        '..mm.m.mm.m..',
        '...m.m..mm...',
        '...mm...m....',
        '....m..mm....',
        'cc..m.m......',
        'scccmccc.....',
        '..ccllccc....',
        '..ccccecccc..',
        '..ccccccccbbm',
        '..ssccccbbbb.',
        '...sccc......',
      ],
      8,
      42,
    ],
    bowed: [
      [
        '........m...m',
        '.....m.mm..m.',
        '......m..mm.m',
        '.cc..m.mmm.m.',
        '.sccmmm...m..',
        '..ccccc......',
        '..cclccc.....',
        '..ccccecc....',
        '...cccccc....',
        '...scccccc...',
        '....sccbbb...',
        '......bbbm...',
      ],
      12,
      12,
    ],
    lying: [
      [
        '...................m..m..',
        '.................m.mm.m..',
        '..................mm.mm..',
        '................cc.mcm...',
        '.................sccccc..',
        '..................cceccc.',
        '.................lccccbbm',
        '.....lllllllll..lccccbb..',
        '...llblllblllllllcccc....',
        '.bcccccbcccbcccccccc.....',
        'bbccccccccccccccccccc....',
        'bccccccccccccccccccc.....',
        '.sccccssscccccccccc......',
        '..ssscccccsssccccccccc...',
        '....sssssss..ssssssccck..',
      ],
      -13,
      15,
    ],
  },
  owl: {
    pelt: {
      coat: '#ab745b',
      shade: '#6f4a5e',
      light: '#d1956c',
      belly: '#eed09a',
      mark: '#f4dda2',
    },
    base: [-3, 3],
    trunk: [
      [
        '.s.........s.',
        '.ss.......ss.',
        '.scssccccsscs',
        '.cmmmcccmmmc.',
        'cmmmmmkmmmmmc',
        'cmmemmkmmemmc',
        'cmmmmmymmmmmc',
        '.cmmmcycmmmc.',
        'sccccbbbcccs.',
        'sclcbsbsbclcs',
        'sclcbbbbbclcs',
        'ssccbsbsbccss',
        'ssccbbbbbccss',
        '.sscbsbsbcss.',
        '..ssccbccss..',
        '...sscccss...',
      ],
      -6,
      17,
    ],
    leap: [
      [
        '........s....s',
        '........ss..ss',
        '........ccccc.',
        '.....lllcmmmmc',
        '...llllccmmemmc',
        '.ccccccccmmmmmy',
        'ssccccbbccmmmy',
        '.sscbbsbbbccc.',
        '...ssbbbbbb...',
        '......ss.ss...',
      ],
      -8,
      12,
    ],
    crown: { rows: 9, dip: [0, 2] },
    wing: { up: 8, span: 13, chord: 9, spread: 3, shank: 1 },
  },
  gull: {
    pelt: {
      coat: '#fff6dd',
      shade: '#9fb0c4',
      light: '#ffffff',
      belly: '#fff6dd',
      mark: '#ffa94f',
    },
    base: [-2, 2],
    trunk: [
      [
        '..........cccc..',
        '.........ccccec.',
        '.........ccccccm',
        '.........ccccc.m',
        '......ssccccc...',
        '..sssssssccccc..',
        'kkssssssssccccc.',
        '.kkkssssssccccc.',
        '...kkksssccccc..',
        '.....cccccccc...',
        '.......ccccc....',
      ],
      -8,
      15,
    ],
    leap: [
      [
        '...........cccc..',
        'cc..ccccccccccec.',
        'cccccccccccccccmm',
        '.ccccccccccccc.m.',
        '...sscccccccc....',
      ],
      -9,
      8,
    ],
    crown: { rows: 4, dip: [3, 7] },
    wing: { up: 6, span: 14, chord: 6, spread: 1, shank: 4 },
  },
  songbird: {
    pelt: {
      coat: '#bb5a4d',
      shade: '#6f3a4e',
      light: '#e07a58',
      belly: '#ffcc87',
      mark: '#d64d44',
    },
    base: [-1, 1],
    trunk: [
      [
        '......mmm..',
        '.....mmmmm.',
        '.....mmmemy',
        '....cmmmmm.',
        '...lcccbbb.',
        '..slccbbbb.',
        '.ssscccbbb.',
        'ss.sssbbb..',
        's...sbb....',
      ],
      -5,
      11,
    ],
    leap: [['.......mmm..', 's....cmmmem.', 'ssscccmmmmmy', '.sscccccbbb.', '...ssbbbbb..'], -6, 7],
    crown: { rows: 4, dip: [2, 4] },
    hops: true,
    wing: { up: 5, span: 7, chord: 4, spread: 1, shank: 1 },
  },
}
