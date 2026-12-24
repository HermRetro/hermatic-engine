export const find = (id) => document.getElementById(id)

const paths = {
  pixels: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  talk: 'M3 4h18v13H9l-5 4v-4H3zM7 9h10M7 13h6',
  erase: 'M3 14 14 3l7 7-11 11H8zM8 9l7 7M9 21h12',
  fill: 'M3 12 13 2l9 9-10 10zM3 2l9 9M5 14h14M21 17v4',
  sample: 'm4 16 10-10 4 4L8 20H4zM12 4l8 8M16 6l4-4 2 2-4 4',
  undo: 'M9 4 3 10l6 6M3 10h12a5 5 0 0 1 0 10',
  redo: 'm15 4 6 6-6 6m6-6H9a5 5 0 0 0 0 10',
  save: 'M4 2h13l5 5v15H2V2zM7 2v7h9V2M7 22v-8h10v8',
  play: 'M5 3v18l15-9z',
  edit: 'M4 16 17 3l4 4L8 20l-5 1zM14 6l4 4',
  sun: 'M18 12a6 6 0 1 1-12 0 6 6 0 1 1 12 0M12 1v2m0 18v2M1 12h2m18 0h2M4 4l1.5 1.5m13 13L20 20M4 20l1.5-1.5m13-13L20 4',
  minus: 'M4 12h16',
  plus: 'M4 12h16M12 4v16',
  download: 'M12 2v13l-5-5m5 5 5-5M3 15v6h18v-6',
  left: 'M4 12h16M11 5l-7 7 7 7',
  right: 'M4 12h16M13 5l7 7-7 7',
  surface: 'M1 14q3-5 6-1t6 0 6 0l3 1',
  volume: 'M3 5h18v14H3zM3 12h18M9 5v7M15 12v7',
  entity: 'M12 22S4 14 4 9a8 8 0 0 1 16 0q0 5-8 13ZM9 9a3 3 0 1 0 6 0 3 3 0 1 0-6 0',
  firefly:
    'M12 4v16m-3-9C-1 9 2 1 7 5l5 6 5-6c5-4 8 4-2 6M9 11c-8 1-7 9-2 6l5-5 5 5c5 3 6-5-2-6M9 19l3 3 3-3',
  tree: 'M12 1 5 10h3L3 17h18l-5-7h3zM12 17v6',
  flower:
    'M9 7a3 4 0 1 1 6 0c7-4 10 5 3 6 5 7-4 10-6 4-2 6-11 3-6-4-7-1-4-10 3-6zM10 11a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
  pickup: 'M2 17l8-8a6 6 0 1 1 5 5l-3 3H9v3H6v2H2zM16 7h1',
  tower: 'M4 3h3v3h3V3h4v3h3V3h3v6l-3 2 2 10H5l2-10-3-2zM11 21v-6h2v6',
  boat: 'M3 14h18l-4 6H7zM12 14V2l8 9h-8',
  wildlife: 'M7 12Q1-1 7 3l5 7Q13-1 17 3l-1 8q8 7 0 10H7q-8-3 0-9ZM9 15v1m6-1v1',
  stairs: 'M2 21h5v-5h5v-5h5V6h5',
  link: 'M10 7V3h11v18H10v-4M2 12h13m-4-4 4 4-4 4',
}

export function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('aria-hidden', 'true')
  const path = document.createElementNS(svg.namespaceURI, 'path')
  path.setAttribute('d', Object.hasOwn(paths, name) ? paths[name] : paths.entity)
  svg.append(path)
  return svg
}

export function element(tag, text = '') {
  const el = document.createElement(tag)
  el.textContent = text
  return el
}

export function button(text, click, glyph) {
  const b = element('button', text)
  b.onclick = click
  if (glyph) b.prepend(icon(glyph))
  return b
}
