import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readdirSync, readFileSync } from 'node:fs'
import ts from 'typescript'
import { build } from 'vite'
import { terrainPhysics } from '@hermretro/hermatic-engine/physics/terrain'

test('Every engine module can load independently of the game, editor and browser', async () => {
  const root = new URL('../engine/', import.meta.url)
  for (const file of readdirSync(root, { recursive: true }).filter((name) => name.endsWith('.js'))) {
    const url = new URL(file, root)
    const { importedFiles } = ts.preProcessFile(readFileSync(url, 'utf8'), true, true)
    for (const { fileName } of importedFiles) {
      const dependency = new URL(fileName, url).href
      assert.ok(
        fileName.startsWith('.') && dependency.startsWith(root.href),
        file + ' imports ' + fileName,
      )
    }
    await import('@hermretro/hermatic-engine/' + file.slice(0, -3))
  }
})

test('A type-checked game can score with fields of its own', () => {
  const game = new URL('support/scored-game.js', import.meta.url).pathname
  for (const strict of [true, false]) {
    const program = ts.createProgram([game], {
      module: ts.ModuleKind.ESNext,
      moduleResolution: ts.ModuleResolutionKind.Bundler,
      target: ts.ScriptTarget.ES2022,
      types: [],
      allowJs: true,
      checkJs: true,
      noEmit: true,
      noImplicitAny: false,
      strict,
    })
    const problems = ts.getPreEmitDiagnostics(program)
    assert.deepEqual(
      problems.map((problem) => ts.flattenDiagnosticMessageText(problem.messageText, ' ')),
      [],
    )
  }
})

test('A game that uses one helper of the art module ships only that helper', async () => {
  const entry = new URL('support/one-helper.js', import.meta.url).pathname
  const output = await build({
    configFile: false,
    logLevel: 'silent',
    build: { write: false, lib: { entry, formats: ['es'], fileName: 'game' } },
  })
  const chunks = output.flatMap((result) => result.output)
  const shipped = chunks.flatMap((chunk) =>
    Object.keys(chunk.modules).filter((id) => chunk.modules[id].renderedLength > 0),
  )
  assert.deepEqual(
    shipped.map((id) => id.split('/').slice(-2).join('/')),
    ['art/footing.js'],
  )
})

test('Two games can use different terrain at the same coordinates', () => {
  function scene(y) {
    const ground = { y }
    const move = terrainPhysics({
      paths: new Map([['coast', [{ x: 0 }, { x: 80 }]]]),
      places: [],
      floorAt: () => y,
      nearest: () => ground,
    })
    const hero = { x: 40, y, vx: 0, vy: 0, buffer: 0, landing: 0, ground: null }
    return () => {
      move({ trail: 'coast', hero }, { right: true }, 1 / 120)
      assert.equal(hero.ground, ground)
      assert.equal(hero.y, y)
      assert.ok(hero.x > 40)
    }
  }
  const shore = scene(75)
  const ridge = scene(-120)
  shore()
  ridge()
  shore()
})
