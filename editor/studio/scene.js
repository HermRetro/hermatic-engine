import * as project from '#project'
import { createRenderer, palettes } from '../../lib/art/index.js'
import { buildAuthoredOptions, projectOptions } from '../../lib/authoring/index.js'
import { createSimulation } from '../../lib/simulation/index.js'
import { find } from './ui.js'

// Freeze the surroundings, hide the player and replace only the selected
// artist or light. The preview can follow a roaming actor away from its marker.
export function scene(map, entity, key) {
  const canvas = find('art-preview')
  const { art, simulation } = projectOptions(map.world, project)
  const sim = createSimulation(map, {
    ...simulation,
    hour: find('hour').valueAsNumber,
    onEvent: undefined,
  })
  const { theme, bounds } = map.regions.get(entity.region)
  const shown = [...sim.actors(bounds, entity.region), ...sim.scenery(bounds, entity.region)]
  const actor = shown.find((row) => row.id === entity.id) ?? entity
  const palette = {
    ...(Object.hasOwn(palettes, theme) ? palettes[theme] : palettes.coast),
    ...art.palette,
  }
  let paint
  const renderer = createRenderer(canvas, {
    ...art,
    [key]: { ...art[key], [entity.id]: (...args) => paint(...args) },
    reducedMotion: true,
    markers: false,
    hero() {},
  })
  return {
    palette,
    draw(artist, height = 12) {
      paint = artist
      renderer.setView({
        region: entity.region,
        x: actor.x - canvas.width / 2,
        y: actor.y - Math.max(canvas.height * 0.7, height + canvas.height / 2),
      })
      renderer.draw(sim)
    },
    setHour: (hour) => sim.setHour(hour),
    dispose: renderer.dispose,
  }
}

export function lightEditor({ map, entity, state, record, check }) {
  const preview = scene(map, entity, 'entityLights')
  const hour = find('light-hour')
  hour.value = 21
  function draw() {
    if (!check()) return
    const { art } = buildAuthoredOptions({
      entities: [{ id: entity.id, data: { hermatic: { light: state.value } } }],
    })
    preview.draw(art.entityLights[entity.id], state.value.height)
  }
  hour.oninput = () => {
    find('light-time').value = hour.value.padStart(2, '0') + ':00'
    preview.setHour(hour.valueAsNumber)
    draw()
  }
  const keys = ['color', 'radius', 'height', 'flicker', 'embers']
  // Flicker and embers are optional, so clearing them restores the defaults.
  const optional = ['flicker', 'embers']
  for (const key of keys) {
    const field = find('light-' + key)
    field.oninput = () => {
      if (optional.includes(key) && field.value === '') delete state.value[key]
      else
        state.value[key] =
          key === 'color' ? field.value : field.value === '' ? null : field.valueAsNumber
      draw()
    }
    field.onchange = record
  }
  return {
    render() {
      // An omitted height defaults to zero. An empty field in history stays blank.
      const light = { height: 0, ...state.value }
      for (const key of keys) find('light-' + key).value = light[key] ?? ''
      hour.oninput()
    },
    dispose: preview.dispose,
  }
}
