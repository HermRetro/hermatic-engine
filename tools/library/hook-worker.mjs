import { parentPort, workerData } from 'node:worker_threads'
import { ProjectError } from '../problem.mjs'
import { WorldValidationError } from '../project.mjs'
import { openLibrary } from './registry.mjs'
import { capture } from './preview.mjs'
import { trustedGame } from './index.mjs'
import { registerLibrary, libraryStore } from '../mcp/library.mjs'
import { registerRuntime } from '../mcp/runtime.mjs'
import { registerNative } from '../mcp/native.mjs'
import { registerExpedition } from '../mcp/expedition.mjs'
import { registerLiving } from '../mcp/living.mjs'

async function execute({ base, id, args, readOnly }) {
  const library = openLibrary(base)
  const game = trustedGame(library, args.name)
  if (id === 'preview') return capture(game)
  // The parent validated args against this same registration.
  const options = { library, workspace: true, readOnly }
  let handler
  function select(key, description, fields, run, mode = 'read') {
    if (key === id && (!readOnly || mode === 'read')) handler = run
  }
  if (id.startsWith('library_adapter_')) registerLibrary(select, options)
  else {
    const store = libraryStore(library)
    for (const register of [registerRuntime, registerNative, registerExpedition, registerLiving])
      register(select, store, options)
  }
  if (!handler) throw new ProjectError('Unknown game hook')
  return handler(args)
}

try {
  parentPort.postMessage({ result: await execute(workerData) })
} catch (error) {
  if (error instanceof WorldValidationError) parentPort.postMessage({ diagnostics: error.diagnostics })
  else if (error instanceof ProjectError)
    parentPort.postMessage({
      error: { message: error.message, code: error.code, details: error.details },
    })
  else
    parentPort.postMessage({
      error: { message: 'Game operation failed. Check the registered game and its dependencies.' },
    })
}
