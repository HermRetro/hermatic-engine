// Runs only in a child whose working directory is the registered game.
import { writeSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

async function standard() {
  // Keep the installed CLI's argument parsing, world validation, hooks and
  // timing loop together, even if the host uses a different engine revision.
  const cli = resolve('node_modules/@hermretro/hermatic-engine/tools/cli/commands.mjs')
  const { main } = await import(pathToFileURL(cli))
  return main()
}

async function custom(file, ticks) {
  const { z } = await import('zod')
  const { register } = await import(pathToFileURL(file))
  const candidates = []
  await register(
    (name, description, fields, run, mode = 'read') => {
      if (mode === 'read' && name.endsWith('_playtest')) candidates.push(run)
    },
    { z, readOnly: true },
  )
  if (candidates.length !== 1) throw Error('Expected one read-only playtest')
  const route = []
  for (let i = 0; i < ticks; i += 600) {
    const direction = i % 1200 === 0 ? 'right' : 'left'
    route.push({ ticks: Math.min(600, ticks - i), [direction]: true })
  }
  const start = performance.now()
  const report = await candidates[0]({ route })
  const elapsedMs = performance.now() - start
  if (report.ok === false || report.isError) throw Error('Playtest failed')
  return { ticks: report.final?.tick ?? report.ticks, elapsedMs }
}

const [, , action, target, seconds] = process.argv
const expected = Number(seconds) * 120
const result = action === 'benchmark' ? await standard() : await custom(target, expected)
if (result.ticks !== expected || !Number.isFinite(result.elapsedMs) || result.elapsedMs <= 0)
  throw Error('Invalid benchmark result')
// Logs and adapter payloads never share the timing channel.
writeSync(3, String(result.elapsedMs))
