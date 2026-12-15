import { regions } from '../games/world-404/regions/index.js'
import { weatherTypes, phenomena, sunsetHour } from '../games/world-404/nature/climate.js'
import { view } from './canvas.js'

const $ = (id) => document.getElementById(id)
function options(id, values) {
  const el = $(id)
  for (const value of ['auto', ...values]) {
    const label = value[0].toUpperCase() + value.slice(1).replaceAll('-', ' ')
    el.add(new Option(label, value))
  }
  return el
}

export function naturePanel(state, paint, edit) {
  const zone = $('zone'),
    time = $('hour')
  for (const r of regions) zone.add(new Option(r.name, r.id))
  zone.value = 'sunset-lake'
  const weather = options('weather', weatherTypes),
    event = options('event', phenomena)
  const front = options('front', weatherTypes),
    recurring = options('recurring', phenomena)
  function readZone() {
    const settings = state.doc.climate?.[zone.value]
    front.value = settings?.weather ?? 'auto'
    recurring.value = settings?.event ?? 'auto'
  }
  zone.onchange = readZone
  front.onchange = recurring.onchange = () =>
    edit((doc) => {
      doc.climate ??= {}
      if (front.value === 'auto' && recurring.value === 'auto') delete doc.climate[zone.value]
      else doc.climate[zone.value] = { weather: front.value, event: recurring.value }
      if (!Object.keys(doc.climate).length) delete doc.climate
    })
  function preview() {
    const [h, m] = time.value.split(':').map(Number)
    if (!time.value) return
    const hour = h + m / 60
    view.settings = { hour, weather: weather.value, event: event.value }
    $('night').ariaPressed = String(hour < 6 || hour >= 18.6)
    paint()
  }
  time.onchange = weather.onchange = preview
  event.onchange = () => {
    const at = {
      meteors: '23:30',
      aurora: '21:00',
      migration: '07:00',
      swarm: '20:00',
      rainbow: '10:00',
      'white-stag': '05:45',
      bloom: '01:15',
      'solar-eclipse': '12:00',
      'lunar-eclipse': '03:00',
    }
    if (at[event.value]) time.value = at[event.value]
    preview()
  }
  $('night').onclick = () => {
    time.value = view.settings.hour < 6 || view.settings.hour >= 18.6 ? '17:30' : '23:30'
    preview()
  }
  $('natural').onclick = () => {
    time.value = '17:30'
    weather.value = event.value = 'auto'
    preview()
  }
  view.settings = { hour: sunsetHour, weather: 'auto', event: 'auto' }
  return readZone
}
