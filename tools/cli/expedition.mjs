import { readFile } from 'node:fs/promises'
import { compileWorld } from '../project.mjs'
import { analyze } from './expedition/analyze.mjs'
import { journey } from './expedition/journey.mjs'

export { analyze, journey }

export async function expedition(command, map, options, target, values) {
  if (command === 'analyze') {
    const baseline = target ? compileWorld(JSON.parse(await readFile(target, 'utf8'))) : undefined
    return analyze(map, options, { baseline, gap: values.gap })
  }
  return journey(map, options, { target, ticks: values.ticks, attempts: values.attempts })
}
