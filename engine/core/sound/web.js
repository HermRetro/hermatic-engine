// All nodes belong to this soundscape. The caller owns the AudioContext.
export function webOutput(context) {
  const voices = new Set()
  const beds = []
  let buffer, buses

  function noise() {
    if (!buffer) {
      buffer = context.createBuffer(1, context.sampleRate * 2, context.sampleRate)
      const data = buffer.getChannelData(0)
      let seed = 73499
      for (let i = 0; i < data.length; i++) {
        seed ^= seed << 13
        seed ^= seed >>> 17
        seed ^= seed << 5
        data[i] = seed / 2147483648
      }
    }
    const source = context.createBufferSource()
    source.buffer = buffer
    source.loop = true
    return source
  }

  function bus(volume) {
    const gain = context.createGain()
    gain.gain.value = volume ?? 1
    gain.connect(context.destination)
    return gain
  }

  function channel(source, output) {
    const filter = context.createBiquadFilter()
    filter.type = 'lowpass'
    filter.Q.value = -6
    const level = context.createGain()
    level.gain.value = 0
    const stereo = context.createStereoPanner?.()
    source.connect(filter)
    filter.connect(level)
    level.connect(stereo ?? output)
    stereo?.connect(output)
    function release() {
      source.onended = null
      source.disconnect()
      filter.disconnect()
      level.disconnect()
      stereo?.disconnect()
      voices.delete(voice)
    }
    const voice = {
      level: level.gain,
      pan: stereo?.pan,
      cutoff: filter.frequency,
      stop() {
        source.stop()
        release()
      },
    }
    source.onended = release
    return voice
  }

  function mix(message, now) {
    for (const key in buses) buses[key].gain.setTargetAtTime(message[key], now, 0.06)
    message.beds.forEach(({ gain, pan, cutoff }, i) => {
      if (!beds[i]) {
        if (!gain) return
        const source = noise()
        beds[i] = channel(source, buses.ambience)
        source.start(now, i * 0.47)
      }
      const bed = beds[i]
      bed.level.cancelScheduledValues(now)
      bed.level.setTargetAtTime(gain, now, 0.06)
      if (gain) bed.level.setTargetAtTime(0, now + 0.6, 0.06)
      bed.pan?.setTargetAtTime(pan, now, 0.06)
      bed.cutoff.setTargetAtTime(cutoff, now, 0.06)
    })
  }

  function note(message, now) {
    if (voices.size >= 32) voices.values().next().value.stop()
    const start = message.at ?? now + message.delay
    const end = start + message.duration
    let source
    if (message.wave === 'noise') source = noise()
    else {
      source = context.createOscillator()
      source.type = message.wave
      source.frequency.setValueAtTime(message.hz, start)
      source.frequency.linearRampToValueAtTime(message.to, end)
    }
    const voice = channel(source, buses[message.bus])
    voices.add(voice)
    voice.level.setValueAtTime(0, start)
    voice.level.linearRampToValueAtTime(message.gain, start + message.attack)
    voice.level.linearRampToValueAtTime(0, end)
    voice.pan?.setValueAtTime(message.pan, start)
    voice.cutoff.setValueAtTime(message.cutoff, start)
    source.start(start)
    source.stop(end)
  }

  return (message) => {
    if (message.type === 'stop') {
      for (const voice of voices) voice.stop()
      for (const bed of beds) bed?.stop()
      beds.length = 0
      for (const key in buses) buses[key].disconnect()
      buses = buffer = undefined
      return
    }
    buses ??= {
      music: bus(message.music),
      effects: bus(message.effects),
      ambience: bus(message.ambience),
    }
    if (message.type === 'mix') mix(message, context.currentTime)
    else note(message, context.currentTime)
  }
}
