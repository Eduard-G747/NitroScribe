import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect } from 'vitest'
import type { TranscriptSegment } from '@shared/types'
import { decodeWav } from '../../src/main/transcription/wav'

const fixture = (name: string) => decodeWav(readFileSync(resolve(__dirname, '../fixtures', `${name}.wav`))).channels[0]

/** Three lines from each side of a call, as separate mic and system-audio tracks. */
export function conversation(echo: boolean) {
  const names = ['me1', 'them1', 'me2', 'them2', 'me3', 'them3']
  let t = 8000
  const placed = names.map((name) => {
    const pcm = fixture(name)
    const at = t
    t += pcm.length + Math.round(0.7 * 16000)
    return { name, speaker: name.startsWith('me') ? 'me' : 'them', pcm, at }
  })
  const total = t + 16000
  const mic = new Int16Array(total)
  const sys = new Int16Array(total)
  for (let i = 0; i < total; i++) mic[i] = Math.round((Math.random() - 0.5) * 80)
  for (const c of placed) {
    const dst = c.speaker === 'me' ? mic : sys
    for (let i = 0; i < c.pcm.length; i++) dst[c.at + i] += c.pcm[i]
    if (echo && c.speaker === 'them') {
      // Crude room model: low-passed copy after 80 ms plus a weaker reflection after 140 ms.
      let lp = 0
      for (let i = 0; i < c.pcm.length; i++) {
        lp += (c.pcm[i] - lp) * 0.3
        mic[c.at + 1280 + i] += Math.round(lp * 0.15)
        mic[c.at + 2240 + i] += Math.round(lp * 0.06)
      }
    }
  }
  return { mic, sys, placed }
}

/** Every line ended up on the right side of the call, at about the right time. */
export function expectAttribution(list: TranscriptSegment[], placed: ReturnType<typeof conversation>['placed']) {
  const me = list.filter((s) => s.speaker === 'me').map((s) => s.text.toLowerCase()).join(' ')
  const them = list.filter((s) => s.speaker === 'them').map((s) => s.text.toLowerCase()).join(' ')
  for (const phrase of ['pricing page', 'second week of november', 'updated timeline']) expect(me).toContain(phrase)
  for (const phrase of ['reviewed the draft', 'enterprise tier', 'legal signs off', 'follow up with legal']) expect(them).toContain(phrase)
  expect(me).not.toContain('enterprise')
  expect(them).not.toContain('pricing page')
  for (const c of placed) {
    const startMs = (c.at / 16000) * 1000
    expect(list.some((s) => s.speaker === c.speaker && Math.abs(s.start - startMs) < 1500)).toBe(true)
  }
}
