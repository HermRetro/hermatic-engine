import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readdirSync, readFileSync } from 'node:fs'
import { preProcessFile } from 'typescript'
import { terrainPhysics } from '@hermretro/hermatic-engine/physics/terrain'

test('Every engine module can load independently of the game, editor and browser', async () => {
  const root = new URL('../engine/', import.meta.url)
  for (const file of readdirSync(root, { recursive: true }).filter((name) => name.endsWith('.js'))) {
    const url = new URL(file, root)
    const { importedFiles } = preProcessFile(readFileSync(url, 'utf8'), true, true)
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
