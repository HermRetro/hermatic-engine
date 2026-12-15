const art = document.querySelector('#art'),
  test = document.querySelector('#test')
let active, pending, draw, last
function frame(doc, options) {
  const node = document.createElement('iframe')
  node.worldPreview = { document: structuredClone(doc), ...options }
  node.src = './frame.html'
  node.title = options.play ? 'Playtest' : 'Map artwork'
  return node
}
export function refresh(doc, repaint) {
  pending?.remove()
  const node = frame(doc, {
    ready(fn) {
      if (node !== pending) return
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
export function paintArt(view) {
  const args = [view.x, view.y, view.width, view.height, view.night]
  if (!draw || last?.every((n, i) => n === args[i])) return
  draw(...args)
  last = args
}
export function play(doc, start, night) {
  if (test.open) return
  const node = frame(doc, {
    play: true,
    night,
    start: start && { ...start, floor: start.path },
    stop: () => test.close(),
    ready: () => node.contentWindow.focus(),
  })
  test.append(node)
  test.showModal()
}
test.onclose = () => test.querySelector('iframe')?.remove()
document.querySelector('#stop').onclick = () => test.close()
