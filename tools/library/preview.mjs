import { freshHooks } from './hooks.mjs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { renameSync, writeFileSync } from 'node:fs'
import { ProjectError } from '../problem.mjs'
import { withLock } from '../world-file.mjs'
import { projects } from '../mcp/projects.mjs'
import { gameHooks } from '../cli/story.mjs'
import { checkName, readRegular, stat } from './registry.mjs'

export async function adapterTools(game, readOnly) {
  if (!game.adapter) throw new ProjectError('This game uses standard world tools')
  const { register } = await import(pathToFileURL(game.adapter))
  const { z } = await import('zod')
  const tools = new Map()
  await register(
    (id, description, fields, run, mode = 'read') => {
      if (!readOnly || mode === 'read')
        tools.set(id, { id, description, schema: z.strictObject(fields), run, mode })
    },
    { z, readOnly },
  )
  return tools
}

export function previewFile(library, name) {
  const dir = join(library.workspace, 'previews')
  if (!stat(dir)?.isDirectory()) throw new ProjectError('Expected a regular preview directory')
  return join(dir, checkName(name) + '.png')
}

const signature = Buffer.from('89504e470d0a1a0a', 'hex')
function png(bytes) {
  if (bytes.length > 8 * 1024 * 1024 || !bytes.subarray(0, 8).equals(signature))
    throw new ProjectError('Expected a PNG preview up to 8 MiB')
  return bytes
}

export function readPreview(library, name) {
  return png(readRegular(previewFile(library, name), 8 * 1024 * 1024))
}

export async function capture(game) {
  if (game.adapter) {
    const tools = await adapterTools(game, true)
    const tool = [...tools.values()].find(
      (t) => t.id.endsWith('_capture') && t.schema.safeParse({}).success,
    )
    if (!tool) throw new ProjectError('No default capture provided by this game')
    return (await tool.run(tool.schema.parse({}))).png
  }
  const { compileWorld } = await import('../project.mjs')
  const { projectOptions } = await import('../../lib/authoring/index.js')
  const { createSimulation } = await import('../../lib/simulation/index.js')
  const { renderFrame } = await import('../cli/capture.mjs')
  const { world } = projects({ project: game.root }).read()
  const hooks = await gameHooks(game.root, game.config)
  const simulation = createSimulation(compileWorld(world), projectOptions(world, hooks).simulation)
  return renderFrame(simulation, { config: game.config, story: hooks.story })
}

export async function savePreview(library, game) {
  const source =
    game.config || game.adapter
      ? await freshHooks(library, 'preview', { name: game.name })
      : await capture(game)
  const bytes = png(Buffer.from(source, 'base64'))
  const file = previewFile(library, game.name)
  withLock(file, (ticket) => {
    const tmp = join(ticket, 'document.tmp')
    writeFileSync(tmp, bytes, { flag: 'wx', mode: 0o600 })
    renameSync(tmp, file)
  })
  return { ok: true, bytes: bytes.length }
}
