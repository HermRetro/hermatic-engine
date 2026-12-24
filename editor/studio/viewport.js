import { createRenderer } from '../../lib/art/index.js'
import { createSimulation } from '../../lib/simulation/index.js'
import { heightAt } from '../../lib/world/index.js'
import { optionsFor } from './options.js'
import { find } from './ui.js'

const hour = () => find('hour').valueAsNumber
const clamp = (n, min, max) => Math.max(min, Math.min(max, n))

export function viewport(select, change, commitField) {
  const canvas = find('view')
  let renderer
  const ctx = canvas.getContext('2d')
  let sim, selection, region, drag
  let x = 0,
    y = 0
  let zoom = 1

  function paint() {
    renderer.setView({ region, x, y })
    renderer.draw(sim)
    const { id, table } = drag?.entity ? { table: 'entities', id: drag.entity.id } : selection
    const point = (x, y) => {
      const screen = renderer.worldToScreen(x, y)
      ctx.lineWidth = 3
      ctx.strokeStyle = '#0c1f2a'
      ctx.strokeRect(Math.round(screen.x) - 5, Math.round(screen.y) - 5, 10, 10)
      ctx.lineWidth = 1.5
      ctx.strokeStyle = '#60efb3'
      ctx.strokeRect(Math.round(screen.x) - 5, Math.round(screen.y) - 5, 10, 10)
    }
    ctx.save()
    if (table === 'links') {
      const link = sim.map.world.links.find((item) => item.id === id)
      const ends = [link.from, link.to]
        .map((end) => sim.map.entities.get(end))
        .filter((e) => e.region === region)
      ctx.beginPath()
      for (const e of ends) ctx.lineTo(e.x - renderer.camera.x, e.y - renderer.camera.y)
      ctx.strokeStyle = '#60efb3'
      ctx.stroke()
      for (const e of ends) point(e.x, e.y)
    } else if (table === 'entities') {
      const e = sim.map.entities.get(id)
      const position = drag?.entity?.id === id ? drag.position : e.x
      point(position, heightAt(sim.map.surfaces.get(e.surface), position))
    } else if (table === 'surfaces') {
      const points = drag?.points ?? sim.map.surfaces.get(id).points
      ctx.beginPath()
      for (const [px, py] of points) ctx.lineTo(px - renderer.camera.x, py - renderer.camera.y)
      ctx.strokeStyle = '#60efb3'
      ctx.stroke()
      for (const p of points) point(...p)
    } else if (table === 'volumes') {
      const { left, top, right, bottom } = sim.map.volumes.get(id).bounds
      ctx.strokeStyle = '#60efb3'
      ctx.strokeRect(
        left - renderer.camera.x + 0.5,
        top - renderer.camera.y + 0.5,
        right - left - 1,
        bottom - top - 1,
      )
    }
    ctx.restore()
  }

  function center() {
    const bounds = sim.map.regions.get(region).bounds
    const target = selection.table === 'entities' && sim.map.entities.get(selection.id)
    const floor = selection.table === 'surfaces' && sim.map.surfaces.get(selection.id)
    const box = selection.table === 'volumes' ? sim.map.volumes.get(selection.id).bounds : bounds
    const mid = floor ? (floor.points[0][0] + floor.points.at(-1)[0]) / 2 : (box.left + box.right) / 2
    const level = floor ? heightAt(floor, mid) : (box.top + box.bottom) / 2
    x = clamp((target ? target.x : mid) - canvas.width / 2, bounds.left, bounds.right - canvas.width)
    y = clamp(
      (target ? target.y : level) - canvas.height * (target || floor ? 0.74 : 0.5),
      bounds.top,
      bounds.bottom - canvas.height,
    )
    paint()
  }
  find('center').onclick = center
  function resize(step) {
    zoom = clamp(zoom + step, 0.5, 3)
    const width = Math.round(480 / zoom),
      height = Math.round(270 / zoom)
    x += (canvas.width - width) / 2
    y += (canvas.height - height) / 2
    canvas.width = width
    canvas.height = height
    find('scale').value = Math.round(zoom * 100) + '%'
    find('larger').disabled = zoom === 3
    find('smaller').disabled = zoom === 0.5
    paint()
  }
  find('larger').onclick = () => resize(0.25)
  find('smaller').onclick = () => resize(-0.25)
  find('hour').oninput = () => {
    find('clock').value = new Date(hour() * 3600000).toISOString().slice(11, 16)
    sim.setHour(hour())
    paint()
  }

  function cursorAt(event) {
    const scale = canvas.width / canvas.clientWidth
    return renderer.screenToWorld(event.offsetX * scale, event.offsetY * scale)
  }

  canvas.ondblclick = (event) => {
    if (selection.table !== 'surfaces') return
    const cursor = cursorAt(event)
    change((doc) => {
      const { points } = doc.surfaces.find((s) => s.id === selection.id)
      const x = Math.round(cursor.x)
      const index = points.findIndex((p) => p[0] >= x)
      if (index < 0) throw Error('Insert points between the endpoints.')
      if (!index || points[index][0] === x) throw Error('Choose a position between existing points.')
      points.splice(index, 0, [x, Math.round(cursor.y)])
    })
  }

  canvas.onpointerdown = (event) => {
    if (!event.isPrimary || event.button !== 0 || !commitField()) return
    canvas.setPointerCapture(event.pointerId)
    const scale = canvas.width / canvas.clientWidth
    const cursor = cursorAt(event)
    const radius = event.pointerType === 'touch' ? Math.max(10, 22 * scale) : 10
    drag = { event, x, y, scale }
    if (selection.table === 'surfaces') {
      const { points } = sim.map.surfaces.get(selection.id)
      let closest = radius
      let index = -1
      for (const [i, [x, y]] of points.entries()) {
        const distance = Math.hypot(x - cursor.x, y - cursor.y)
        if (distance < closest) {
          closest = distance
          index = i
        }
      }
      if (index >= 0) {
        Object.assign(drag, { index, points: points.slice() })
        return
      }
    }
    const { entities, surfaces } = sim.map.query(region, {
      left: cursor.x - radius,
      right: cursor.x + radius,
      top: cursor.y - radius,
      bottom: cursor.y + Math.max(radius, 36),
    })
    const distance = (e) => Math.hypot(e.x - cursor.x, e.y - cursor.y - 10)
    const entity = entities
      .filter(
        (e) =>
          Math.abs(e.x - cursor.x) <= radius &&
          e.y >= cursor.y - radius &&
          e.y <= cursor.y + Math.max(36, radius),
      )
      .sort((a, b) => distance(a) - distance(b))[0]
    if (entity) Object.assign(drag, { entity, position: entity.x })
    else if (selection.table !== 'surfaces') {
      const height = (s) => Math.abs(heightAt(s, cursor.x) - cursor.y)
      drag.surface = surfaces
        .filter(
          (s) => cursor.x >= s.points[0][0] && cursor.x <= s.points.at(-1)[0] && height(s) < radius,
        )
        .sort((a, b) => height(a) - height(b))[0]
    }
  }
  canvas.onpointermove = (event) => {
    if (!drag || event.pointerId !== drag.event.pointerId) return
    if (
      !drag.moved &&
      Math.hypot(event.clientX - drag.event.clientX, event.clientY - drag.event.clientY) < 4
    )
      return
    drag.moved = true
    const dx = (event.clientX - drag.event.clientX) * drag.scale
    const dy = (event.clientY - drag.event.clientY) * drag.scale
    if (drag.points) {
      const [px, py] = sim.map.surfaces.get(selection.id).points[drag.index]
      drag.points[drag.index] = [Math.round(px + dx), Math.round(py + dy)]
    } else if (drag.entity) {
      const { points } = sim.map.surfaces.get(drag.entity.surface)
      drag.position = clamp(Math.round(drag.entity.x + dx), points[0][0], points.at(-1)[0])
    } else {
      x = drag.x - dx
      y = drag.y - dy
    }
    paint()
  }
  canvas.onpointerup = (event) => {
    if (!drag || event.pointerId !== drag.event.pointerId) return
    const { entity, position, points, moved, surface } = drag
    drag = null
    if (!moved && surface) select({ table: 'surfaces', id: surface.id }, false)
    if (points && moved) {
      const ok = change((doc) => {
        doc.surfaces.find((s) => s.id === selection.id).points = points
      })
      if (ok !== true) paint()
      return
    }
    if (!entity) return
    if (!select({ table: 'entities', id: entity.id }, false)) return paint()
    if (entity.x !== position)
      change((doc) => {
        doc.entities.find((e) => e.id === entity.id).x = position
      })
  }
  canvas.onpointercancel = () => {
    drag = null
    paint()
  }

  return {
    center,
    middle: () => x + canvas.width / 2,
    show(map, id, selected, recenter) {
      if (map !== sim?.map) {
        const { art, simulation } = optionsFor(map.world)
        renderer?.dispose()
        renderer = createRenderer(canvas, { ...art, markers: false, reducedMotion: true })
        sim = createSimulation(map, { ...simulation, hour: hour() })
      }
      selection = selected
      region = id
      if (recenter) center()
      else paint()
    },
  }
}
