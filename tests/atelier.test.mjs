import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  artExamples,
  artKeys,
  artPalettes,
  bakeArt,
  compileArt,
  drawArt,
  flattenArt,
  validateArt,
} from '../lib/atelier/index.js'
import { validateAuthored } from '../lib/authoring/index.js'

function single(pieces, options = {}) {
  return { width: 6, height: 5, layers: [{ id: 'main', pieces }], ...options }
}

test('Atelier exports editable, deterministic art, with unique animation and no game state', () => {
  for (const recipe of Object.values(artExamples)) {
    const before = structuredClone(recipe)
    const art = compileArt(recipe)
    assert.deepEqual(recipe, before)
    assert.deepEqual(JSON.parse(JSON.stringify(art)), compileArt(JSON.parse(JSON.stringify(recipe))))
    const sprite = flattenArt(art)
    assert.equal(sprite.ticks, recipe.ticks)
    assert.equal(sprite.frames.length, recipe.frames)
    assert.equal(new Set(sprite.frames.map((rows) => rows.join(''))).size, recipe.frames)
    for (const rows of sprite.frames) {
      assert.equal(rows.length, recipe.height)
      for (const row of rows) {
        assert.equal(row.length, recipe.width)
        for (const cell of row) assert.ok(cell === '.' || Object.hasOwn(sprite.colors, cell))
      }
    }
  }
  const sprite = flattenArt(compileArt(artExamples.beacon))
  assert.deepEqual(
    validateAuthored({ entities: [{ id: 'signal', data: { hermatic: { sprite } } }] }),
    [],
  )
})

test('layer compositing honors a local erase, visibility, manual edits and frame-specific stamps', () => {
  const art = compileArt({
    width: 5,
    height: 2,
    frames: 2,
    palette: { ink: '#010203' },
    layers: [
      { id: 'sky', pieces: [{ kind: 'block', x: 0, y: 0, width: 5, height: 2, color: 'ink' }] },
      {
        id: 'front',
        pieces: [
          { kind: 'stamp', x: 0, y: 0, rows: ['.p.fl', 'mgtt.'], flipX: true, flipY: true },
          { kind: 'block', x: 1, y: 0, width: 1, height: 1, color: 'clear' },
          { kind: 'stamp', x: 2, y: 1, rows: ['n'], frame: 1 },
        ],
      },
    ],
  })
  const first = flattenArt(art)
  assert.equal(first.colors[artKeys.ink], '#010203')
  assert.deepEqual(first.frames, [
    ['iitgm', 'lfipi'],
    ['iitgm', 'lfnpi'],
  ])
  art.layers[0].visible = false
  art.layers[1].frames[0][1] = 'm....'
  art.colors.i = '#abcdef'
  assert.deepEqual(flattenArt(art).frames, [
    ['..tgm', 'm....'],
    ['..tgm', 'lfnp.'],
  ])
  assert.equal(first.colors.i, '#010203')
  assert.equal(first.frames[0][1], 'lfipi')
})

test('recoloring, reordering and changing a neighboring layer do not reroll a tree', () => {
  const recipe = structuredClone(artExamples.grove)
  const original = compileArt(recipe)
  const sibling = recipe.layers.shift()
  recipe.layers.push(sibling)
  recipe.style = 'frost'
  recipe.layers[0].pieces[0].width = 48
  const other = compileArt(recipe)
  assert.deepEqual(original.layers[0], other.layers[1])
  assert.equal(other.colors.g, artPalettes.frost.leaf)
  recipe.seed++
  assert.notDeepEqual(original.layers[0], compileArt(recipe).layers[1])
  sibling.pieces.forEach((piece) => (piece.seed = 4))
  const pinned = compileArt(recipe)
  recipe.seed++
  assert.deepEqual(pinned.layers[1], compileArt(recipe).layers[1])
})

test('stamp clipping on all four edges and dithered texture stay inside the canvas', () => {
  const piece = { kind: 'stamp', rows: ['abf', 'dgm', 'iht'] }
  const recipe = single([
    { kind: 'block', x: 0, y: 0, width: 6, height: 5, color: 'ink', detail: 'shade', texture: 'dither' },
    { ...piece, x: -2, y: -2 },
    { ...piece, x: 5, y: 4 },
  ])
  assert.deepEqual(flattenArt(compileArt(recipe)).frames[0], [
    'tisisi',
    'isisis',
    'sisisi',
    'isisis',
    'sisisa',
  ])
})

test('cached and direct draws snap to pixels, respect frame timing and preserve fill style', () => {
  const art = compileArt(
    single(
      [
        { kind: 'stamp', x: 0, y: 0, rows: ['fff...', '.ll...'] },
        { kind: 'stamp', x: 1, y: 0, rows: ['i'], frame: 1 },
      ],
      { frames: 2, ticks: 7 },
    ),
  )
  const ops = []
  const context = {
    fillStyle: 'initial',
    fillRect(...args) {
      ops.push([this.fillStyle, ...args])
    },
  }
  drawArt(context, art, -0.4, 1.9, 6)
  assert.equal(context.fillStyle, 'initial')
  assert.deepEqual(ops, [
    [art.colors.f, 0, 2, 3, 1],
    [art.colors.l, 1, 3, 2, 1],
  ])
  const canvases = []
  const draw = bakeArt(art, (w, h) => {
    const canvas = { w, h, getContext: () => context }
    canvases.push(canvas)
    return canvas
  })
  assert.equal(canvases.length, 2)
  assert.equal(canvases[0].w, 6)
  assert.equal(canvases[0].h, 5)
  const writes = ops.length
  const blits = []
  for (const tick of [0, 6, 7, 14])
    draw(
      {
        drawImage(...args) {
          blits.push(args)
        },
      },
      1.2,
      -1.9,
      tick,
    )
  assert.deepEqual(
    blits.map(([, x, y]) => [x, y]),
    Array(4).fill([1, -2]),
  )
  for (const [i, expected] of [0, 0, 1, 0].entries()) assert.equal(blits[i][0], canvases[expected])
  assert.equal(ops.length, writes)
})

test('every roof and clock phase supports small footprints, unlit panes and snow', () => {
  const silhouettes = new Set()
  for (const roof of ['gable', 'shed', 'gambrel']) {
    const recipe = single(
      [{ kind: 'cabin', roof, floors: 1, height: 32, width: 40, x: 20, y: 31, snow: 1, lit: false }],
      { width: 40, height: 32 },
    )
    const rows = flattenArt(compileArt(recipe)).frames[0]
    assert.ok(rows.some((row) => row.includes('n')))
    assert.ok(rows.every((row) => !row.includes('l')))
    silhouettes.add(rows.join(''))
  }
  assert.equal(silhouettes.size, 3)
})

test('diagnostics locate invalid fields and enforce bounded work even for invisible or offscreen pieces', () => {
  const stamp = { kind: 'stamp', x: 0, y: 0, rows: ['if'] }
  const recipe = single([stamp])
  for (const [input, path] of [
    [null, '$'],
    [{ ...recipe, width: 0 }, '$.width'],
    [{ ...recipe, seed: 2 ** 32 }, '$.seed'],
    [{ ...recipe, style: 'constructor' }, '$.style'],
    [{ ...recipe, palette: { ink: 'red' } }, '$.palette.ink'],
    [{ ...recipe, palette: JSON.parse('{"__proto__":"#aabbcc"}') }, '$.palette.__proto__'],
    [{ ...recipe, layers: [...recipe.layers, ...recipe.layers] }, '$.layers[1].id'],
    [single([{ ...stamp, rows: ['ii', '.'] }]), '$.layers[0].pieces[0].rows'],
    [single([{ ...stamp, rows: ['☀'] }]), '$.layers[0].pieces[0].rows'],
    [single([{ ...stamp, kind: 'toString' }]), '$.layers[0].pieces[0].kind'],
    [single([{ ...stamp, frame: 1 }]), '$.layers[0].pieces[0].frame'],
    [single([{ ...stamp, x: NaN }]), '$.layers[0].pieces[0].x'],
    [single([{ ...stamp, shader: 'eval' }]), '$.layers[0].pieces[0].shader'],
    [
      single([{ kind: 'cabin', x: 1, y: 1, width: 50, height: 32, floors: 3 }]),
      '$.layers[0].pieces[0].height',
    ],
    [
      single([{ kind: 'tree', x: 1, y: 1, height: 50, density: Infinity }]),
      '$.layers[0].pieces[0].density',
    ],
    [
      single([{ kind: 'block', x: 1, y: 1, width: 3, height: 3, color: 'clear', texture: 'boards' }]),
      '$.layers[0].pieces[0].color',
    ],
  ]) {
    assert.equal(validateArt(input)[0]?.path, path)
    assert.throws(() => compileArt(input), /\[art-field\]/)
  }
  assert.equal(validateArt(single([], { width: 512, height: 512, frames: 5 }))[0].code, 'art-limit')
  const heavy = single(
    Array(3).fill({ kind: 'block', x: -800, y: -800, color: 'ink', width: 512, height: 512 }),
    { frames: 8 },
  )
  heavy.layers[0].visible = false
  assert.equal(validateArt(heavy)[0].code, 'art-limit')
  const many = validateArt(single(Array(200).fill(null)))
  assert.equal(many.length, 100)
  assert.equal(many.at(-1).code, 'diagnostic-limit')
})

test('cold fixtures remain still over every frame', () => {
  const recipe = single(
    [
      { kind: 'lantern', x: 9, y: 48, height: 20, lit: false },
      { kind: 'cabin', x: 46, y: 48, width: 52, height: 36, lit: false },
    ],
    { width: 80, height: 50, frames: 8 },
  )
  const { frames } = flattenArt(compileArt(recipe))
  assert.equal(new Set(frames.map((rows) => rows.join(''))).size, 1)
})
