import { workerData, parentPort } from 'node:worker_threads'
import { projectOptions } from '../../lib/authoring/index.js'
import { journey } from '../cli/expedition.mjs'
import { compileWorld } from '../project.mjs'
import { ProjectError } from '../problem.mjs'

// A long input search must not block the other clients of a shared host.
const { world, story, ecology, options } = workerData
try {
  parentPort.postMessage({
    result: journey(compileWorld(world), projectOptions(world, { story, ecology }).simulation, options),
  })
} catch (error) {
  if (!(error instanceof ProjectError)) throw error
  parentPort.postMessage({ error: error.message })
}
