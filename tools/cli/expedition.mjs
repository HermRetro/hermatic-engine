import { readFile } from 'node:fs/promises'
import { compileWorld } from '../project.mjs'
import { analyze } from './expedition/analyze.mjs'
import { journey } from './expedition/journey.mjs'

import { ProjectError } from '../problem.mjs'
export { analyze, journey }

async function document(path, kind) {
  try {
    return JSON.parse(await readFile(path, 'utf8'))
  } catch (error) {
    throw new ProjectError(
      error instanceof SyntaxError ? 'Invalid JSON in ' + kind : 'Cannot read ' + kind,
    )
  }
}

export async function expedition(command, map, options, target, values) {
  if (command === 'analyze') {
    const baseline = target ? compileWorld(await document(target, 'baseline')) : undefined
    const checks = values.checks ? await document(values.checks, 'checks file') : undefined
    return analyze(map, options, { baseline, gap: values.gap, checks, art: values.art })
  }
  return journey(map, options, { target, ticks: values.ticks, attempts: values.attempts })
}
