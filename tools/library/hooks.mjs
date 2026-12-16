import { Worker } from 'node:worker_threads'
import { ProjectError } from '../problem.mjs'
import { WorldValidationError } from '../project.mjs'

// Node retains an entire module graph for the life of a process. A disposable
// worker sees changed source and dependency pins without caching user modules
// in a long-running Studio or MCP session. This is not a sandbox.
export function freshHooks(library, id, args, readOnly = true) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./hook-worker.mjs', import.meta.url), {
      workerData: { base: library.base, id, args, readOnly },
      execArgv: [],
      stdout: true,
      stderr: true,
    })
    worker.stdout.resume()
    worker.stderr.resume()
    const timer = setTimeout(() => {
      reject(new ProjectError('Game hook timed out'))
      void worker.terminate()
    }, 120000)
    worker.once('error', reject)
    worker.once('exit', () => {
      clearTimeout(timer)
      reject(new ProjectError('Game hook stopped before returning a result'))
    })
    worker.once('message', ({ result, error, diagnostics }) => {
      clearTimeout(timer)
      if (diagnostics) reject(new WorldValidationError(diagnostics))
      else if (error) reject(new ProjectError(error.message, error.code, error.details))
      else resolve(result)
      void worker.terminate()
    })
  })
}
