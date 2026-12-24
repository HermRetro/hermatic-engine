import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import {
  existsSync,
  linkSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { readContext, writeMemory } from '../tools/library/context.mjs'
import { scaffold, templates } from '../tools/library/templates.mjs'
import { runScenario } from '../tools/cli/scenario.mjs'
import { startOptions } from '../tools/cli/validate.mjs'
import { compileWorld } from '../tools/project.mjs'
import { withLock } from '../tools/world-file.mjs'

const run = promisify(execFile)
const cli = fileURLToPath(new URL('../tools/cli/main.mjs', import.meta.url))
const read = (root, name) => readFileSync(join(root, name), 'utf8')

function fixture(t) {
  const dir = mkdtempSync(join(realpathSync(tmpdir()), 'hermatic-starter-'))
  const root = join(dir, 'game')
  t.after(() => {
    assert.ok(readdirSync(dir).every((name) => ['game', 'outside', 'linked'].includes(name)))
    rmSync(dir, { recursive: true })
  })
  return root
}

const outcomes = {
  shore: { region: 'spit', ground: 'dunes', flag: 'fleet-home' },
  grove: { region: 'grove', ground: 'clearing', flag: 'lantern-lit' },
  summit: { region: 'pass', ground: 'west', flag: 'summited' },
}

test('The library lists distinct starter choices without exposing their documents', () => {
  assert.deepEqual(
    templates.map(({ id }) => id),
    Object.keys(outcomes),
  )
  for (const item of templates) {
    const { id, title, description } = item
    assert.deepEqual(item, { id, title, description })
    assert.ok(title && description)
  }
})

for (const { id, title, description } of templates) {
  test(id + ' creates an independent game that passes strict validation and its route', async (t) => {
    const root = fixture(t)
    const name = '7_Isles'
    const project = await scaffold(root, name, id === 'shore' ? undefined : id)
    assert.equal(project.directory, root)
    assert.equal(JSON.parse(read(root, 'package.json')).name, 'game-7-isles')
    assert.equal(JSON.parse(read(root, 'world.json')).id, 'game-7-isles')
    assert.ok(read(root, 'index.html').includes('<title>' + name + '</title>'))
    assert.ok(read(root, 'README.md').includes(description))
    const { instructions, memory } = readContext(root)
    assert.ok(instructions.includes(title) && instructions.includes(name))
    assert.ok(memory.includes(name))
    assert.match(read(root, '.gitignore'), /^\.hermatic\/$/m)
    assert.equal(realpathSync(join(root, '.hermatic/engine')), realpathSync('.'))
    assert.equal(existsSync(join(root, '.git')), false)
    assert.equal(existsSync(join(root, 'node_modules')), false)

    const command = async (...args) =>
      JSON.parse((await run(process.execPath, [cli, ...args], { cwd: root })).stdout)
    assert.deepEqual(await command('validate', '--strict'), { ok: true, diagnostics: [] })
    const { player, flags, story } = await command('playtest', 'route.json')
    assert.equal(story.state.story, JSON.parse(read(root, 'story.json')).id)
    assert.equal(player.region, outcomes[id].region)
    assert.equal(player.ground, outcomes[id].ground)
    assert.ok(flags.includes(outcomes[id].flag))
  })
}

test('No two templates share a home', () => {
  const homes = ['grove', 'shore', 'summit'].map((id) => {
    const { world } = JSON.parse(readFileSync(`tools/library/templates/${id}.json`, 'utf8'))
    const home = world.regions.find(({ room }) => ['timber', 'plaster'].includes(room?.material))
    const floors = world.surfaces.filter(({ region }) => region === home.id).map(({ id }) => id)
    const pieces = world.entities.filter(({ surface }) => floors.includes(surface))
    return { home, pieces: new Map(pieces.map(({ kind, x }) => [kind + '@' + x, kind])) }
  })
  for (const [i, a] of homes.entries())
    for (const b of homes.slice(i + 1)) {
      const same = [...a.pieces.keys()].filter((place) => b.pieces.has(place))
      assert.ok(same.length <= 2, `${a.home.id} and ${b.home.id} both have ${same.join(', ')}`)
    }
})

test('Invalid names and template identifiers create nothing and existing projects stay intact', async (t) => {
  const root = fixture(t)
  await assert.rejects(scaffold(root, '../game'))
  await assert.rejects(scaffold(root, 'game', '../starter'))
  assert.equal(existsSync(root), false)
  mkdirSync(root)
  writeFileSync(join(root, 'README.md'), 'existing')
  await assert.rejects(scaffold(root, 'game'), { code: 'EEXIST' })
  assert.deepEqual(readdirSync(root), ['README.md'])
  assert.equal(read(root, 'README.md'), 'existing')
})

test('Existing games need no migration and only memory can be saved', (t) => {
  const root = fixture(t)
  mkdirSync(root)
  const initial = readContext(root)
  assert.equal(initial.instructions, '')
  assert.equal(initial.memory, '')
  assert.match(initial.revision, /^[a-f0-9]{64}$/)
  assert.deepEqual(readdirSync(root), [])
  const memory = '# Moss garden\nKeep the blue moth. 🌒\n'
  const saved = writeMemory(root, { revision: initial.revision, memory, path: 'README.md' })
  assert.deepEqual(saved, readContext(root))
  assert.notEqual(saved.revision, initial.revision)
  assert.equal(saved.memory, memory)
  assert.equal(read(root, 'MEMORY.md'), memory)
  assert.deepEqual(readdirSync(root), ['MEMORY.md'])
  assert.throws(() => writeMemory(root, initial), { code: 'CONFLICT' })
  writeFileSync(join(root, 'AGENTS.md'), 'New rule')
  assert.throws(() => writeMemory(root, { ...saved, memory: '' }), { code: 'CONFLICT' })
  const current = readContext(root)
  assert.equal(current.instructions, 'New rule')
  assert.equal(current.memory, memory)
  withLock(join(root, 'MEMORY.md'), () => {
    assert.throws(() => writeMemory(root, current), { code: 'BUSY' })
  })
  const cleared = writeMemory(root, { ...current, memory: '', instructions: 'Replace me' })
  assert.equal(cleared.memory, '')
  assert.equal(read(root, 'AGENTS.md'), 'New rule')
})

test('Context reads and writes enforce UTF-8 byte limits and reject malformed text', (t) => {
  const root = fixture(t)
  mkdirSync(root)
  const exact = 'é'.repeat(32 * 1024)
  const saved = writeMemory(root, { ...readContext(root), memory: exact })
  assert.equal(saved.memory, exact)
  for (const memory of [null, 1, {}, exact + '.', '\ud800'])
    assert.throws(() => writeMemory(root, { ...saved, memory }), /UTF-8/)
  assert.equal(read(root, 'MEMORY.md'), exact)
  for (const file of ['AGENTS.md', 'MEMORY.md']) {
    writeFileSync(join(root, file), exact + '.')
    assert.throws(() => readContext(root), /64 KiB/)
    writeFileSync(join(root, file), Buffer.from([0xff]))
    assert.throws(() => readContext(root), /UTF-8/)
    writeFileSync(join(root, file), '')
  }
})

test('Linked roots, files and lock directories cannot redirect a context operation', (t) => {
  const root = fixture(t)
  mkdirSync(root)
  const outside = join(root, '../outside')
  mkdirSync(outside)
  const secret = join(outside, 'MEMORY.md')
  writeFileSync(secret, 'private')
  const linked = join(root, '../linked')
  symlinkSync(outside, linked)
  assert.throws(() => readContext(linked), /directory/)
  assert.throws(() => writeMemory(linked, readContext(outside)), /directory/)
  mkdirSync(join(outside, 'child'))
  assert.throws(() => readContext(join(linked, 'child')), /directory/)
  assert.throws(() => writeMemory(join(linked, 'child'), readContext(outside)), /directory/)
  for (const name of ['AGENTS.md', 'MEMORY.md', 'MEMORY.md.hermatic-lock', 'hardlink']) {
    const game = join(root, name)
    mkdirSync(game)
    const draft = { ...readContext(game), memory: 'changed' }
    if (name === 'hardlink') linkSync(secret, join(game, 'MEMORY.md'))
    else if (name.endsWith('-lock')) symlinkSync(outside, join(game, name))
    else symlinkSync(secret, join(game, name))
    if (!name.endsWith('-lock')) assert.throws(() => readContext(game), /regular/)
    assert.throws(() => writeMemory(game, draft), /regular/)
  }
  assert.equal(read(outside, 'MEMORY.md'), 'private')
  assert.deepEqual(readdirSync(outside).sort(), ['MEMORY.md', 'child'])
})

test('Whoever ends a quest waits up for the player, even at night', async () => {
  for (const [id, last] of [
    ['shore', { use: 'bell' }],
    ['grove', { use: 'firefly' }],
  ]) {
    const starter = readFileSync(
      new URL(`../tools/library/templates/${id}.json`, import.meta.url),
      'utf8',
    )
    const { story, route, ...rest } = JSON.parse(starter)
    const world = { ...rest.world, id }
    const at = route.findIndex((step) => step.use === last.use) + 1
    assert.ok(at > 0, id)
    const late = [...route.slice(0, at), { hour: 23 }, { rest: 1 }, ...route.slice(at)]
    const { sim } = runScenario(compileWorld(world), late, startOptions(world, { story }))
    assert.ok(Object.values(sim.save().story.quests).includes('complete'), id)
  }
})
