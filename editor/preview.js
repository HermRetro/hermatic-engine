export function createPreview({ art, test, stop, frameUrl }) {
  let active, pending, queued, draw, last
  function frame(doc, options) {
    const node = document.createElement('iframe')
    node.worldPreview = { document: structuredClone(doc), ...options }
    node.src = frameUrl
    node.title = options.play ? 'Playtest' : 'Map artwork'
    return node
  }
  function refresh(doc, repaint) {
    // Let the current frame finish importing its renderer before detaching it.
    // A rapid sequence of edits needs only the most recent revision.
    if (pending) {
      queued = { doc, repaint }
      return
    }
    const node = frame(doc, {
      ready(fn) {
        if (queued) {
          const next = queued
          queued = pending = null
          node.remove()
          return refresh(next.doc, next.repaint)
        }
        last = null
        draw = fn
        repaint()
        active?.remove()
        active = node
        pending = null
        node.style.visibility = 'visible'
      },
    })
    node.tabIndex = -1
    node.style.visibility = 'hidden'
    pending = node
    art.append(node)
  }
  function paintArt(view) {
    const args = [view.x, view.y, view.width, view.height, view.settings]
    if (!draw || last?.every((n, i) => n === args[i])) return
    draw(...args)
    last = args
  }
  function play(doc, start, settings) {
    if (test.open) return
    const node = frame(doc, {
      play: true,
      settings,
      start: start && { ...start, floor: start.path },
      stop: () => test.close(),
      ready: () => node.contentWindow.focus(),
    })
    test.append(node)
    test.showModal()
  }
  test.onclose = () => test.querySelector('iframe')?.remove()
  stop.onclick = () => test.close()
  return { refresh, paintArt, play }
}
