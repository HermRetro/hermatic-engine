export interface ModuleStreamOptions {
  /** Maximum active attempts. Defaults to two. */
  concurrency?: number
  /** Deadline per attempt, measured from the start of its import. Defaults to 15 seconds. */
  timeoutMs?: number
  onError?(error: unknown, id: string): void
}

interface Job {
  waiters: { resolve(): void; reject(error: unknown): void }[]
  timer?: ReturnType<typeof setTimeout>
}

/** Schedule code imports. The host can keep evaluated modules for its entire lifetime. */
export function createModuleStream<T>(
  loaders: Record<string, () => Promise<T>>,
  options: ModuleStreamOptions = {},
) {
  const {
    concurrency = 2,
    timeoutMs = 15_000,
    onError = (error, id) => console.error(id, error),
  } = options
  if (!Number.isSafeInteger(concurrency) || concurrency < 1)
    throw new RangeError('concurrency must be a positive safe integer')
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 2_147_483_647)
    throw new RangeError('timeoutMs must be an integer between 1 and 2147483647')

  const cache = new Map<string, T>()
  const foreground = new Map<string, Job>()
  const background = new Map<string, Job>()
  const running = new Map<string, Job>()
  let loads = 0
  let errors = 0
  let closed = false

  async function report(error: unknown, id: string) {
    errors++
    try {
      await onError(error, id)
    } catch {
      // Diagnostics cannot block the queue or replace the original failure.
    }
  }

  function enqueue(id: string, required: boolean) {
    const active = running.get(id) ?? foreground.get(id)
    if (active) return active
    const job = background.get(id) ?? { waiters: [] }
    if (required) {
      background.delete(id)
      foreground.set(id, job)
    } else {
      background.set(id, job)
    }
    return job
  }

  function start(id: string, job: Job) {
    running.set(id, job)
    loads++

    function finish(result: { value: T } | { error: unknown }) {
      // Dynamic imports cannot be aborted. A late settlement may belong to a previous attempt.
      if (running.get(id) !== job) return
      running.delete(id)
      clearTimeout(job.timer)
      if ('error' in result) {
        for (const waiter of job.waiters) waiter.reject(result.error)
        void report(result.error, id)
      } else {
        cache.set(id, result.value)
        for (const waiter of job.waiters) waiter.resolve()
      }
      pump()
    }

    job.timer = setTimeout(
      () => finish({ error: new Error('Timed out loading module ' + id) }),
      timeoutMs,
    )
    // Keep synchronous loader exceptions on the same path as rejected imports.
    const load = async () => loaders[id]()
    void load().then(
      (value) => finish({ value }),
      (error) => finish({ error }),
    )
  }

  function pump() {
    while (running.size < concurrency && (foreground.size || background.size)) {
      // Keep one lane for the next scene. Promoting a running job adds waiters
      // and immediately makes room for another speculative import.
      if (
        !foreground.size &&
        concurrency > 1 &&
        running.size === concurrency - 1 &&
        [...running.values()].every((job) => !job.waiters.length)
      )
        return
      const queue = foreground.size ? foreground : background
      const [id, job] = queue.entries().next().value!
      queue.delete(id)
      start(id, job)
    }
  }

  return {
    /** Queue speculative imports without creating a promise for the caller. */
    warm(ids: readonly string[]) {
      for (const id of new Set(ids)) {
        if (closed) return
        if (!Object.hasOwn(loaders, id)) void report(new Error('Unknown module ' + id), id)
        else if (!cache.has(id)) enqueue(id, false)
      }
      pump()
    },
    /** Promote queued imports and wait for all requested modules. */
    async require(ids: readonly string[]) {
      if (closed) throw new Error('Module stream is disposed')
      const needed = [...new Set(ids)].filter((id) => !cache.has(id))
      for (const id of needed) {
        if (!Object.hasOwn(loaders, id)) throw new Error('Unknown module ' + id)
      }
      const waiting = needed.map((id) => {
        const job = enqueue(id, true)
        return new Promise<void>((resolve, reject) => job.waiters.push({ resolve, reject }))
      })
      pump()
      await Promise.all(waiting)
    },
    get(id: string) {
      return cache.get(id)
    },
    stats() {
      return {
        resident: cache.size,
        pending: running.size,
        queued: foreground.size + background.size,
        loads,
        errors,
      }
    },
    dispose() {
      if (closed) return
      closed = true
      const error = new Error('Module stream is disposed')
      for (const queue of [running, foreground, background]) {
        for (const job of queue.values()) {
          if (job.timer !== undefined) clearTimeout(job.timer)
          for (const waiter of job.waiters) waiter.reject(error)
        }
        queue.clear()
      }
      cache.clear()
    },
  }
}
