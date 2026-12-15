import saved from '../games/world-404/design.json' with { type: 'json' }
import { compile } from './model.js'

const key = 'hermretro.editor.v1'
export const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)
export class Session {
  previous = []
  future = []
  source = saved
  stale = false
  doc = saved
  map = compile(saved)
  get dirty() {
    return JSON.stringify(this.source) !== JSON.stringify(this.doc)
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
    this.stale = JSON.stringify(source) !== JSON.stringify(saved)
    this.doc = doc
    this.previous.push(saved)
  }
  change(edit) {
    const next = structuredClone(this.doc)
    edit(next)
    this.replace(next)
  }
  replace(doc) {
    const map = compile(doc)
    if (JSON.stringify(this.doc) === JSON.stringify(doc)) return
    this.previous.push(this.doc)
    if (this.previous.length > 100) this.previous.shift()
    this.future = []
    this.doc = doc
    this.map = map
  }
  history(undo) {
    const [from, to] = undo ? [this.previous, this.future] : [this.future, this.previous]
    if (!from.length) return
    to.push(this.doc)
    this.doc = from.pop()
    if (this.stale && this.doc === saved) {
      this.source = saved
      this.stale = false
    }
    this.map = compile(this.doc)
  }
  persist() {
    if (this.dirty) localStorage.setItem(key, JSON.stringify({ doc: this.doc, source: this.source }))
    else localStorage.removeItem(key)
  }
  async save() {
    const doc = this.doc
    const response = await fetch('/__world/save', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ doc, previous: this.source }),
    })
    if (!response.ok) throw Error(await response.text())
    this.source = doc
    this.stale = false
    this.persist()
  }
  export() {
    const link = document.createElement('a')
    link.download = 'design.json'
    link.href = URL.createObjectURL(
      new Blob([JSON.stringify(this.doc, null, 2) + '\n'], { type: 'application/json' }),
    )
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 1000)
  }
}
