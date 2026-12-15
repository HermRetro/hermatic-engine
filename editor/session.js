export function createSession(saved, compile, key, { historyCharacters = Infinity } = {}) {
  // Full document history keeps validation atomic. Track compact JSON lengths
  // without retaining serialized copies of large worlds.
  const lengths = new WeakMap()
  function remember(previous, doc, protectedEntry) {
    previous.push(doc)
    const keep = protectedEntry ? 1 : 0
    if (previous.length > 100) previous.splice(keep, 1)
    if (historyCharacters === Infinity) return
    let remaining = historyCharacters
    for (let i = previous.length - 1; i >= keep; i--) {
      const entry = previous[i]
      if (!lengths.has(entry)) lengths.set(entry, JSON.stringify(entry).length)
      remaining -= lengths.get(entry)
      if (remaining < 0 && i < previous.length - 1) {
        previous.splice(keep, i - keep + 1)
        break
      }
    }
  }

  return class Session {
    previous = []
    future = []
    source = saved
    stale = false
    conflictSource = null
    doc = saved
    map = compile(saved)
    get dirty() {
      return this.stale || JSON.stringify(this.source) !== JSON.stringify(this.doc)
    }
    get conflict() {
      return this.stale
    }
    restore() {
      const raw = localStorage.getItem(key)
      if (!raw) return
      const { doc, source } = JSON.parse(raw)
      if (JSON.stringify(doc) === JSON.stringify(saved)) {
        localStorage.removeItem(key)
        return
      }
      this.map = compile(doc)
      this.source = source
      this.doc = doc
      if (JSON.stringify(source) !== JSON.stringify(saved)) this.markConflict(saved)
      else this.previous.push(saved)
    }
    markConflict(disk) {
      if (disk) compile(disk)
      this.stale = true
      this.conflictSource = disk
      this.previous = disk ? [disk] : []
      this.future = []
    }
    change(edit) {
      const next = structuredClone(this.doc)
      edit(next)
      this.replace(next)
    }
    replace(doc) {
      const map = compile(doc)
      if (JSON.stringify(this.doc) === JSON.stringify(doc)) return
      remember(this.previous, this.doc, this.conflictSource)
      this.future = []
      this.doc = doc
      this.map = map
    }
    history(undo) {
      const [from, to] = undo ? [this.previous, this.future] : [this.future, this.previous]
      if (!from.length) return
      to.push(this.doc)
      this.doc = from.pop()
      if (this.stale && this.doc === this.conflictSource) {
        // Redoing an obsolete full snapshot would overwrite the external edit.
        this.future = []
        this.source = this.doc
        this.conflictSource = null
        this.stale = false
      }
      this.map = compile(this.doc)
    }
    persist() {
      if (!this.dirty) return localStorage.removeItem(key)
      try {
        localStorage.setItem(key, JSON.stringify({ doc: this.doc, source: this.source }))
      } catch (error) {
        // Never restore an older draft as though it were the latest edit.
        localStorage.removeItem(key)
        throw error
      }
    }
    async save() {
      if (this.stale)
        throw Error('Map changed on disk. Download the draft before resolving the conflict.')
      const doc = this.doc
      const response = await fetch('/__world/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ doc, previous: this.source }),
      })
      if (response.status === 409) this.markConflict(null)
      if (!response.ok) throw Error(await response.text())
      this.source = doc
      this.stale = false
      // The file is already committed. A local storage error can only
      // affect recovery of edits made while that request was in flight.
      try {
        this.persist()
        return true
      } catch {
        return false
      }
    }
    export(raw) {
      const link = document.createElement('a')
      link.download = raw ? 'recovery.json' : 'design.json'
      link.href = URL.createObjectURL(
        new Blob([raw ?? JSON.stringify(this.doc, null, 2) + '\n'], { type: 'application/json' }),
      )
      link.click()
      setTimeout(() => URL.revokeObjectURL(link.href), 1000)
    }
  }
}
