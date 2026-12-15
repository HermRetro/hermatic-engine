const cues = {
  pickup: [659, 988, 1319],
  step: [84],
  jump: [260, 392, 523],
  door: [220, 165],
  locked: [145, 109],
}

export type Cue = keyof typeof cues | readonly number[]

export interface CueOptions {
  /** Horizontal distance from the listener in world pixels. Positive is right. */
  offset?: number
  range?: number
  volume?: number
}

interface Voice {
  end: number
  step: boolean
  release: () => void
  stop: () => void
}

/** Borrow a user-activated context. The caller owns resume, suspend and close. */
export function createAudio(context: AudioContext) {
  const voices = new Set<Voice>()
  let disposed = false

  function channel({ offset = 0, range = 240, volume = 1 }: CueOptions, step = false) {
    if (disposed || context.state !== 'running') return
    const pan = offset / range
    if (!(range > 0 && Math.abs(pan) < 1 && volume > 0)) return
    for (const voice of voices) if (voice.end <= context.currentTime) voice.release()
    if (voices.size >= 8) {
      if (!step) {
        for (const voice of voices)
          if (voice.step) {
            voice.stop()
            break
          }
      }
      if (voices.size >= 8) return
    }

    const gain = context.createGain()
    const stereo = context.createStereoPanner?.()
    if (stereo) {
      stereo.pan.value = pan
      gain.connect(stereo)
      stereo.connect(context.destination)
    } else gain.connect(context.destination)
    return {
      gain,
      stereo,
      level: Math.min(1, volume) * (1 - Math.abs(pan)),
    }
  }

  function start(
    source: AudioScheduledSourceNode,
    output: NonNullable<ReturnType<typeof channel>>,
    end: number,
    step: boolean,
  ) {
    const { gain, stereo } = output
    const voice: Voice = {
      end,
      step,
      release() {
        if (!voices.delete(voice)) return
        source.onended = null
        source.disconnect()
        gain.disconnect()
        stereo?.disconnect()
      },
      stop() {
        if (!voices.has(voice)) return
        source.stop()
        voice.release()
      },
    }
    source.connect(gain)
    source.onended = voice.release
    voices.add(voice)
    source.start()
    if (Number.isFinite(end)) source.stop(end)
    return voice.stop
  }

  function play(cue: Cue, options: CueOptions = {}) {
    if (typeof cue === 'string' && !Object.hasOwn(cues, cue)) return false
    const tones = typeof cue === 'string' ? cues[cue] : cue
    if (!tones?.length || tones.length > 64 || tones.some((hz) => !(hz > 0 && hz <= 20000))) return false
    const step = cue === 'step'
    const output = channel(options, step)
    if (!output) return false
    const now = context.currentTime
    const beat = step ? 0.04 : 0.075
    const end = now + tones.length * beat
    const voice = context.createOscillator()
    voice.type = step || cue === 'door' ? 'triangle' : 'square'
    for (const [i, hz] of tones.entries()) voice.frequency.setValueAtTime(hz, now + i * beat)
    const level = 0.08 * output.level
    const { gain } = output
    gain.gain.setValueAtTime(0, now)
    gain.gain.linearRampToValueAtTime(level, now + 0.006)
    gain.gain.linearRampToValueAtTime(0, end)
    start(voice, output, end, step)
    return true
  }

  /** Loop a decoded buffer until the caller releases the sound or disposes the helper. */
  function loop(buffer: AudioBuffer, options: CueOptions = {}) {
    const output = channel(options)
    if (!output) return null
    const source = context.createBufferSource()
    source.buffer = buffer
    source.loop = true
    output.gain.gain.setValueAtTime(output.level, context.currentTime)
    return start(source, output, Infinity, false)
  }

  return {
    play,
    loop,
    dispose() {
      disposed = true
      for (const voice of voices) voice.stop()
    },
  }
}
