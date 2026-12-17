// Sound of the live match: stingers for kills and objectives, a crowd bed that swells with the fights, and a closing fanfare.
// Everything is synthesised with Web Audio (no game audio exists for these moments), so it is an original sound design, not a copy of the game's.
import type { GameEvent, MatchResult } from '../engine/matchSim'
import { audio } from './audio'

type Cue = 'kill' | 'first' | 'multi' | 'ace' | 'tower' | 'inhib' | 'drake' | 'herald' | 'baron' | 'elder' | 'nexus' | 'steal' | 'win' | 'lose'

/** Which cue an event deserves (null: nothing audible). */
export function cueOf(e: GameEvent, firstBloodSeen: boolean): Cue | null {
  switch (e.type) {
    case 'kill': return e.rare === 'multikill' ? 'multi' : e.rare === 'shutdown' ? 'ace' : !firstBloodSeen ? 'first' : e.big ? 'multi' : 'kill'
    case 'tower': return 'tower'
    case 'inhib': return 'inhib'
    case 'dragon': return 'drake'
    case 'herald': return 'herald'
    case 'baron': return 'baron'
    case 'elder': return 'elder'
    case 'nexus': return 'nexus'
    case 'steal': return 'steal'
    default: return null
  }
}

interface Ctx { ctx: AudioContext; out: GainNode }
const noise = (c: AudioContext, len: number) => { const b = c.createBuffer(1, Math.floor(c.sampleRate * len), c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return b }
function tone(n: Ctx, at: number, f0: number, f1: number, dur: number, vol: number, type: OscillatorType = 'sine') {
  const o = n.ctx.createOscillator(), g = n.ctx.createGain()
  o.type = type; o.frequency.setValueAtTime(f0, at); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), at + dur)
  g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(vol, at + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, at + dur)
  o.connect(g).connect(n.out); o.start(at); o.stop(at + dur + 0.05)
}
function hiss(n: Ctx, at: number, dur: number, vol: number, lo: number, hi: number) {
  const s = n.ctx.createBufferSource(), f = n.ctx.createBiquadFilter(), g = n.ctx.createGain()
  s.buffer = noise(n.ctx, dur); f.type = 'bandpass'; f.frequency.setValueAtTime(lo, at); f.frequency.exponentialRampToValueAtTime(hi, at + dur); f.Q.value = 0.8
  g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(vol, at + dur * 0.2); g.gain.exponentialRampToValueAtTime(0.0001, at + dur)
  s.connect(f).connect(g).connect(n.out); s.start(at)
}
const chord = (n: Ctx, at: number, fs: number[], dur: number, vol: number, type: OscillatorType = 'triangle') => fs.forEach((f, i) => tone(n, at + i * 0.04, f, f * 1.002, dur, vol / fs.length, type))

const PLAY: Record<Cue, (n: Ctx, t: number) => void> = {
  kill: (n, t) => { tone(n, t, 880, 330, 0.25, 0.32, 'sawtooth'); hiss(n, t, 0.3, 0.25, 3000, 600) },
  first: (n, t) => { PLAY.kill(n, t); chord(n, t + 0.18, [523, 659, 784], 0.7, 0.5) },
  multi: (n, t) => { PLAY.kill(n, t); chord(n, t + 0.12, [440, 554, 659, 880], 0.9, 0.6, 'sawtooth'); hiss(n, t, 1.0, 0.3, 500, 6000) },
  ace: (n, t) => { for (let i = 0; i < 4; i++) tone(n, t + i * 0.11, 330 * 2 ** (i / 4), 330 * 2 ** (i / 4) * 0.98, 0.35, 0.4, 'sawtooth'); chord(n, t + 0.5, [262, 330, 392, 523], 1.6, 0.7); hiss(n, t, 1.6, 0.35, 400, 8000) },
  tower: (n, t) => { tone(n, t, 110, 40, 1.1, 0.7); hiss(n, t, 1.4, 0.5, 900, 120); hiss(n, t + 0.25, 1.0, 0.3, 300, 80) },
  inhib: (n, t) => { PLAY.tower(n, t); chord(n, t + 0.3, [196, 247, 294], 1.2, 0.45) },
  drake: (n, t) => { tone(n, t, 90, 45, 1.4, 0.7, 'sawtooth'); tone(n, t + 0.05, 135, 60, 1.2, 0.35, 'square'); hiss(n, t, 1.3, 0.35, 200, 1500) },
  herald: (n, t) => { tone(n, t, 300, 120, 1.1, 0.5, 'sawtooth'); chord(n, t + 0.4, [233, 277, 349], 1.0, 0.45) },
  baron: (n, t) => { tone(n, t, 70, 35, 2.0, 0.85, 'sawtooth'); tone(n, t + 0.1, 105, 50, 1.8, 0.5, 'square'); hiss(n, t, 2.0, 0.45, 150, 2500); chord(n, t + 0.9, [147, 185, 220, 294], 1.8, 0.6, 'sawtooth') },
  elder: (n, t) => { PLAY.baron(n, t); chord(n, t + 1.2, [165, 208, 247, 330], 2.0, 0.55) },
  nexus: (n, t) => { for (let i = 0; i < 3; i++) { tone(n, t + i * 0.3, 90, 30, 1.2, 0.8); hiss(n, t + i * 0.3, 1.3, 0.5, 1200, 100) } },
  steal: (n, t) => { for (let i = 0; i < 6; i++) tone(n, t + i * 0.06, 400 * 2 ** (i / 6), 400 * 2 ** ((i + 1) / 6), 0.18, 0.3, 'square'); chord(n, t + 0.4, [392, 494, 587, 784], 1.0, 0.55, 'sawtooth') },
  win: (n, t) => { [523, 659, 784, 1047].forEach((f, i) => chord(n, t + i * 0.22, [f, f * 1.5], 0.9, 0.5)); chord(n, t + 1.0, [523, 659, 784, 1047], 2.4, 0.7); hiss(n, t + 0.9, 2.5, 0.3, 2000, 9000) },
  lose: (n, t) => { [392, 349, 311, 262].forEach((f, i) => chord(n, t + i * 0.35, [f, f * 1.2], 0.9, 0.45, 'sine')); hiss(n, t, 2.5, 0.1, 400, 200) },
}

/** Play one cue now (silent until the browser has a user gesture / when muted). */
export function playCue(c: Cue) { const n = audio.nodes(); if (n && !audio.muted) PLAY[c](n, n.ctx.currentTime + 0.02) }

/** The crowd: filtered noise whose loudness follows the action. Create one per match screen, call `level()` often, `stop()` on leaving. */
export function crowd() {
  const n = audio.nodes(); if (!n) return { level() {}, roar() {}, stop() {} }
  const src = n.ctx.createBufferSource(), f = n.ctx.createBiquadFilter(), g = n.ctx.createGain(), lfo = n.ctx.createOscillator(), lg = n.ctx.createGain()
  src.buffer = noise(n.ctx, 4); src.loop = true; f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 0.5
  g.gain.value = 0.0001; lfo.frequency.value = 0.35; lg.gain.value = 0.015; lfo.connect(lg).connect(g.gain)
  src.connect(f).connect(g).connect(n.out); src.start(); lfo.start()
  return {
    /** 0 (quiet lane phase) .. 1 (everyone fighting) */
    level(v: number) { g.gain.setTargetAtTime(0.03 + 0.11 * v, n.ctx.currentTime, 0.6); f.frequency.setTargetAtTime(700 + 900 * v, n.ctx.currentTime, 0.6) },
    /** a swell for a big moment */
    roar(sec = 2.5) { const t = n.ctx.currentTime; g.gain.cancelScheduledValues(t); g.gain.setTargetAtTime(0.28, t, 0.15); g.gain.setTargetAtTime(0.06, t + sec, 0.8) },
    stop() { g.gain.setTargetAtTime(0.0001, n.ctx.currentTime, 0.2); setTimeout(() => { try { src.stop(); lfo.stop() } catch { /* ended */ } }, 800) },
  }
}

/** Number of kills/objectives close to t (a measure of how hot the game is, 0..1). */
export function intensity(r: MatchResult, t: number): number {
  let n = 0
  for (const e of r.events) { if (e.t > t) break; if (e.t > t - 20 && (e.type === 'kill' || e.big)) n++ }
  return Math.min(1, n / 5)
}
