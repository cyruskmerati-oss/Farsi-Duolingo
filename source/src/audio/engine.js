// Audio engine.
//
// Everything here exists because of a specific failure. Read the notes before
// simplifying any of it.
//
// 1. iOS Safari treats HTMLMediaElement.volume as read only. Setting it is
//    silently ignored, so volume runs through Web Audio gain nodes instead.
//    Gain is settable everywhere, and unlike .volume it can exceed 1.
// 2. An AudioContext cannot start outside a user gesture, so the graph is
//    built from the first click or touch.
// 3. Clips are cached one element per file and capped. Reassigning src on a
//    shared element makes the browser fire a spurious error and reject the
//    pending play(), both of which read as "clip finished" and un-ducked the
//    music mid word. Caching all 250 clips instead made iPhones crawl.

const CLIP_GAIN = 1.8 // pronunciation clips, relative to the recording
const DUCK_RATIO = 0.05 // music level while a clip plays, relative to base
const CELEBRATION_DUCK_RATIO = 0.1 // music level while the finale plays
const MAX_CLIPS = 8
const WATCHDOG_MS = 10000

let ctx = null
let music = null
let current = null
let seq = 0
let watchdog = null
let celebrationSeq = 0
let celebrationTimer = null
let celebrationActive = false
const clips = new Map() // src -> element, insertion ordered, used as an LRU

export let baseVolume = 0.4

const clamp = (v) => (v > 1 ? 1 : v < 0 ? 0 : v)
const musicLevel = () => baseVolume * (celebrationActive ? CELEBRATION_DUCK_RATIO : 1)

function duckMusicForCelebration(duration) {
  const mine = ++celebrationSeq
  celebrationActive = true
  if (music) setVolume(music, musicLevel())
  clearTimeout(celebrationTimer)
  celebrationTimer = setTimeout(() => {
    if (mine !== celebrationSeq) return
    celebrationActive = false
    if (music) setVolume(music, musicLevel())
  }, duration)
}

/** Say the celebration in the friendliest high English device voice available. */
function sayHooray() {
  try {
    if (!('speechSynthesis' in window) || !('SpeechSynthesisUtterance' in window)) return
    const speech = window.speechSynthesis
    const englishVoices = speech.getVoices().filter((voice) => /^en([_-]|$)/i.test(voice.lang))
    const voice = englishVoices.find((item) => /child|kid|young|girl|zira|jenny|samantha|aria|ava/i.test(item.name)) || englishVoices[0]
    const utterance = new SpeechSynthesisUtterance('Hooray!')
    utterance.lang = voice?.lang || 'en-US'
    utterance.rate = 1.08
    utterance.pitch = 1.6
    utterance.volume = 1
    if (voice) utterance.voice = voice
    speech.cancel()
    speech.speak(utterance)
  } catch {}
}

/** Clip URL. Filenames keep their exact bytes; only encoding is applied. */
export const clipUrl = (file) => encodeURIComponent(file)

function applyGain(el, v) {
  const g = el.__gain
  try {
    g.gain.setTargetAtTime(v, g.context.currentTime, 0.05)
    return true
  } catch {
    try {
      g.gain.value = v
      return true
    } catch {
      return false
    }
  }
}

/** Set an element's level. Falls back to .volume where Web Audio is absent. */
export function setVolume(el, v) {
  if (!el) return
  el.__wanted = v
  if (el.__gain && applyGain(el, v)) return
  try {
    el.volume = clamp(v)
  } catch {
    /* iOS ignores this, which is the whole reason for the gain node */
  }
}

/**
 * Route an element through the shared context. Must be called from a user
 * gesture. `limit` adds a limiter so a gain above 1 cannot clip a recording
 * that was already near full scale.
 */
export function initGraph(el, limit) {
  if (!el) return
  if (el.__gain !== undefined) {
    if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {})
    return
  }
  try {
    const AC = window.AudioContext || window.webkitAudioContext
    if (!AC) throw new Error('no Web Audio')
    ctx = ctx || new AC()
    const gain = ctx.createGain()
    const source = ctx.createMediaElementSource(el)
    source.connect(gain)
    if (limit) {
      const comp = ctx.createDynamicsCompressor()
      comp.threshold.value = -3
      comp.knee.value = 0
      comp.ratio.value = 20
      comp.attack.value = 0.003
      comp.release.value = 0.1
      gain.connect(comp)
      comp.connect(ctx.destination)
      el.__comp = comp
    } else {
      gain.connect(ctx.destination)
    }
    gain.gain.value = el.__wanted != null ? el.__wanted : 1
    el.__gain = gain
    el.__source = source
    el.volume = 1 // gain is the only control from here on
    if (ctx.state === 'suspended') ctx.resume().catch(() => {})
  } catch {
    el.__gain = null // fall back to .volume
  }
}

function release(src) {
  const el = clips.get(src)
  if (!el) return
  try {
    el.pause()
  } catch {}
  el.onended = null
  el.onerror = null
  for (const node of [el.__source, el.__gain, el.__comp]) {
    try {
      node && node.disconnect()
    } catch {}
  }
  try {
    el.removeAttribute('src')
    el.load()
  } catch {}
  clips.delete(src)
}

function clipFor(src) {
  const existing = clips.get(src)
  if (existing) {
    clips.delete(src) // reinsert so it counts as most recently used
    clips.set(src, existing)
    return existing
  }
  for (const key of [...clips.keys()]) {
    if (clips.size < MAX_CLIPS) break
    if (clips.get(key) === current) continue // never evict what is playing
    release(key)
  }
  const el = new Audio(src)
  el.preload = 'auto'
  setVolume(el, CLIP_GAIN)
  clips.set(src, el)
  return el
}

/** The music element, so clips can duck it. */
export function registerMusic(el) {
  music = el
}

/** Listener's chosen music level. The duck is relative to it. */
export function setBaseVolume(v) {
  baseVolume = v
  if (music) setVolume(music, musicLevel())
}

/**
 * Play a pronunciation clip: duck the music, play boosted, restore when the
 * clip ends. A new clip cancels the one before it, and only the newest clip
 * restores the music.
 */
export function playClip(file) {
  if (!file) return
  try {
    const el = clipFor(clipUrl(file))
    initGraph(el, true)
    if (current && current !== el) {
      current.onended = null
      current.pause()
    }
    current = el
    const mine = ++seq
    const restore = () => {
      if (mine === seq && music) setVolume(music, musicLevel())
    }
    if (music) setVolume(music, baseVolume * DUCK_RATIO)
    el.onended = restore
    el.onerror = null // the src-change error is not a finished clip
    if (el.readyState) el.currentTime = 0
    el.play().catch(restore)
    clearTimeout(watchdog)
    watchdog = setTimeout(restore, WATCHDOG_MS)
  } catch {
    if (music) setVolume(music, musicLevel())
  }
}

/** A short rising arpeggio for a correct answer. No asset needed. */
export function cheer() {
  try {
    const AC = window.AudioContext || window.webkitAudioContext
    if (!AC) return
    ctx = ctx || new AC()
    if (ctx.state === 'suspended') ctx.resume().catch(() => {})
    const t0 = ctx.currentTime
    for (const [i, freq] of [523.25, 659.25, 783.99, 1046.5].entries()) {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      const at = t0 + i * 0.085
      osc.type = 'triangle'
      osc.frequency.value = freq
      gain.gain.setValueAtTime(0.0001, at)
      gain.gain.exponentialRampToValueAtTime(0.22, at + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.3)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(at)
      osc.stop(at + 0.32)
    }
  } catch {}
}

/** A short, silly wobble for a newly selected wrong multiple-choice answer. */
export function oops() {
  try {
    const AC = window.AudioContext || window.webkitAudioContext
    if (!AC) return
    ctx = ctx || new AC()
    if (ctx.state === 'suspended') ctx.resume().catch(() => {})

    const t0 = ctx.currentTime
    const master = ctx.createGain()
    master.gain.setValueAtTime(0.0001, t0)
    master.gain.exponentialRampToValueAtTime(0.55, t0 + 0.015)
    master.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.54)
    master.connect(ctx.destination)

    for (const [i, [start, end]] of [[620, 330], [430, 210], [285, 145]].entries()) {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      const at = t0 + i * 0.095
      osc.type = 'triangle'
      osc.frequency.setValueAtTime(start, at)
      osc.frequency.exponentialRampToValueAtTime(end, at + 0.18)
      gain.gain.setValueAtTime(0.0001, at)
      gain.gain.exponentialRampToValueAtTime(0.44, at + 0.014)
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.22)
      osc.connect(gain)
      gain.connect(master)
      osc.start(at)
      osc.stop(at + 0.24)
    }
  } catch {}
}

/** A bright firework fanfare for completing a two-picture quiz set. */
export function firework() {
  try {
    const AC = window.AudioContext || window.webkitAudioContext
    if (!AC) return
    ctx = ctx || new AC()
    if (ctx.state === 'suspended') ctx.resume().catch(() => {})

    const t0 = ctx.currentTime
    const master = ctx.createGain()
    master.gain.setValueAtTime(0.0001, t0)
    master.gain.exponentialRampToValueAtTime(0.65, t0 + 0.02)
    master.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.1)
    master.connect(ctx.destination)

    const pop = ctx.createOscillator()
    const popGain = ctx.createGain()
    pop.type = 'sine'
    pop.frequency.setValueAtTime(190, t0)
    pop.frequency.exponentialRampToValueAtTime(82, t0 + 0.18)
    popGain.gain.setValueAtTime(0.0001, t0)
    popGain.gain.exponentialRampToValueAtTime(0.68, t0 + 0.012)
    popGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.24)
    pop.connect(popGain)
    popGain.connect(master)
    pop.start(t0)
    pop.stop(t0 + 0.26)

    for (const [i, freq] of [783.99, 1046.5, 1318.51, 1567.98, 2093].entries()) {
      const sparkle = ctx.createOscillator()
      const gain = ctx.createGain()
      const at = t0 + 0.1 + i * 0.13
      sparkle.type = 'triangle'
      sparkle.frequency.setValueAtTime(freq, at)
      sparkle.frequency.exponentialRampToValueAtTime(freq * 1.35, at + 0.16)
      gain.gain.setValueAtTime(0.0001, at)
      gain.gain.exponentialRampToValueAtTime(0.34, at + 0.012)
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.23)
      sparkle.connect(gain)
      gain.connect(master)
      sparkle.start(at)
      sparkle.stop(at + 0.25)
    }
  } catch {}
}

/** A childlike hooray followed by a bright, joyful firework finale. */
export function grandFirework() {
  try {
    const AC = window.AudioContext || window.webkitAudioContext
    if (!AC) return
    ctx = ctx || new AC()
    if (ctx.state === 'suspended') ctx.resume().catch(() => {})
    duckMusicForCelebration(5300)
    sayHooray()

    const t0 = ctx.currentTime + 0.02
    const master = ctx.createGain()
    master.gain.setValueAtTime(0.0001, t0)
    master.gain.exponentialRampToValueAtTime(0.92, t0 + 0.04)
    master.gain.setValueAtTime(0.92, t0 + 4.12)
    master.gain.exponentialRampToValueAtTime(0.0001, t0 + 4.9)

    // Let the finale feel big without letting its layered notes clip or hurt.
    const limiter = ctx.createDynamicsCompressor()
    limiter.threshold.value = -7
    limiter.knee.value = 6
    limiter.ratio.value = 12
    limiter.attack.value = 0.003
    limiter.release.value = 0.22
    master.connect(limiter)
    limiter.connect(ctx.destination)

    const tone = (at, start, end, duration, level, type = 'triangle') => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = type
      osc.frequency.setValueAtTime(start, at)
      osc.frequency.exponentialRampToValueAtTime(end, at + duration)
      gain.gain.setValueAtTime(0.0001, at)
      gain.gain.exponentialRampToValueAtTime(level, at + 0.018)
      gain.gain.exponentialRampToValueAtTime(0.0001, at + duration)
      osc.connect(gain)
      gain.connect(master)
      osc.start(at)
      osc.stop(at + duration + 0.02)
    }

    const crackle = (at, duration, level) => {
      const length = Math.floor(ctx.sampleRate * duration)
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate)
      const data = buffer.getChannelData(0)
      for (let index = 0; index < length; index += 1) {
        const fade = 1 - index / length
        data[index] = (Math.random() * 2 - 1) * fade * fade
      }
      const source = ctx.createBufferSource()
      const highpass = ctx.createBiquadFilter()
      const lowpass = ctx.createBiquadFilter()
      const gain = ctx.createGain()
      source.buffer = buffer
      highpass.type = 'highpass'
      highpass.frequency.value = 1450
      lowpass.type = 'lowpass'
      lowpass.frequency.value = 6500
      gain.gain.setValueAtTime(0.0001, at)
      gain.gain.exponentialRampToValueAtTime(level, at + 0.035)
      gain.gain.exponentialRampToValueAtTime(0.0001, at + duration)
      source.connect(highpass)
      highpass.connect(lowpass)
      lowpass.connect(gain)
      gain.connect(master)
      source.start(at)
      source.stop(at + duration + 0.02)
    }

    const burst = (at, size, chord) => {
      // Rounded booms, then sparkling bells: more joyful than a harsh synth sweep.
      tone(at, 176 * size, 62 * size, 0.46, 0.46, 'sine')
      tone(at + 0.02, 108 * size, 44 * size, 0.58, 0.28, 'triangle')
      crackle(at + 0.05, 0.82, 0.3)

      for (const [index, frequency] of chord.entries()) {
        tone(at + 0.15 + index * 0.075, frequency, frequency, 0.74, 0.3, 'sine')
      }
      for (const [index, frequency] of [1567.98, 1975.53, 2349.32, 2637.02].entries()) {
        tone(at + 0.56 + index * 0.12, frequency, frequency, 0.52, 0.22, 'triangle')
      }
    }

    // Leave space for “Hooray!”, then build into a three-burst grand finale.
    tone(t0 + 0.24, 880, 1320, 0.32, 0.16, 'sine')
    tone(t0 + 0.36, 1046.5, 1567.98, 0.36, 0.18, 'triangle')
    burst(t0 + 0.74, 1, [659.25, 783.99, 987.77, 1318.51])
    burst(t0 + 1.96, 1.1, [783.99, 987.77, 1174.66, 1567.98])
    burst(t0 + 3.16, 1.18, [1046.5, 1318.51, 1567.98, 2093])
    tone(t0 + 4.24, 1046.5, 1046.5, 0.62, 0.34, 'sine')
    tone(t0 + 4.36, 1318.51, 1318.51, 0.58, 0.3, 'triangle')
    tone(t0 + 4.48, 2093, 2093, 0.5, 0.26, 'sine')
  } catch {}
}
