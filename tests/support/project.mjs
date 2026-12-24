import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { z } from 'zod'

/** A game folder of its own for one test, with the CLI run inside it. */
export function project(t, files) {
  const root = mkdtempSync(join(tmpdir(), 'hermatic-project-'))
  t.after(() => rmSync(root, { recursive: true }))
  for (const [name, value] of Object.entries(files))
    writeFileSync(join(root, name), typeof value === 'string' ? value : JSON.stringify(value))
  const cli = (...args) => {
    const { stdout, stderr, status } = spawnSync(
      process.execPath,
      [resolve('tools/cli/main.mjs'), ...args],
      { cwd: root, encoding: 'utf8' },
    )
    return { status, ...JSON.parse(status ? stderr : stdout) }
  }
  return { root, cli }
}

/** The MCP tools one module registers, called with checked arguments. */
export function tools(register, store, settings = {}) {
  const methods = {}
  register(
    (id, _, fields, run) => {
      methods[id] = async (args = {}) => run(z.strictObject(fields).parse(args))
    },
    store,
    settings,
  )
  return methods
}
