import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { spawn, type ChildProcess } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import type { SpeechProviderId } from '@shared/speech'
import type { TranscriptSegment } from '@shared/types'
import { cloudTranscribe } from '../../src/main/transcription/cloud'
import { TranscriptionSession } from '../../src/main/transcription/session'
import { conversation, expectAttribution } from './conversation'

// Cloud transcription against a real OpenAI-compatible endpoint: whisper.cpp's server on /v1/audio/transcriptions.
// Set CLOUD_URL (+ CLOUD_KEY, CLOUD_PROVIDER, CLOUD_MODEL) to run the same checks against a real provider.
const APP_DIR = process.env.WHISPER_DIR ?? join(process.env.APPDATA ?? '', 'NitroScribe', 'whisper')
const PORT = 18_234
let server: ChildProcess | null = null
const baseUrl = process.env.CLOUD_URL ?? `http://127.0.0.1:${PORT}/v1`

beforeAll(async () => {
  if (process.env.CLOUD_URL) return
  const exe = join(APP_DIR, 'bin', 'whisper-server.exe')
  if (!existsSync(exe)) throw new Error(`No whisper-server at ${exe}`)
  const env = { ...process.env }
  delete env.CUDA_VISIBLE_DEVICES
  server = spawn(exe, ['-m', join(APP_DIR, 'models', 'ggml-large-v3-q5_0.bin'), '--host', '127.0.0.1', '--port', String(PORT), '--inference-path', '/v1/audio/transcriptions', '-dev', '0'], {
    cwd: join(APP_DIR, 'bin'),
    env,
    windowsHide: true
  })
  for (let i = 0; i < 240; i++) {
    if (await fetch(`http://127.0.0.1:${PORT}/`).then((r) => r.ok, () => false)) return
    await new Promise((r) => setTimeout(r, 500))
  }
  throw new Error('whisper-server did not start')
}, 180_000)

afterAll(() => server?.kill())

const cases: { name: string; provider: SpeechProviderId; model: string; perPart: boolean }[] = process.env.CLOUD_URL
  ? [{ name: 'configured provider', provider: (process.env.CLOUD_PROVIDER ?? 'openai') as SpeechProviderId, model: process.env.CLOUD_MODEL ?? 'gpt-4o-transcribe', perPart: true }]
  : [
      // Asks for verbose_json; whisper.cpp then returns segments without words, so the session switches to per-clip mode.
      { name: 'Whisper-style API (verbose_json)', provider: 'custom', model: 'whisper-1', perPart: false },
      // Plain-json API like GPT-4o Transcribe: one request per stretch of speech.
      { name: 'text-only API (like GPT-4o Transcribe)', provider: 'openai', model: 'gpt-4o-transcribe', perPart: true }
    ]

describe('cloud transcription', () => {
  for (const c of cases) {
    it(`attributes speakers correctly: ${c.name}`, async () => {
      const { mic, sys, placed } = conversation(false)
      const segments = new Map<string, TranscriptSegment>()
      const errors: string[] = []
      let requests = 0
      const cfg = { provider: c.provider, model: c.model, baseUrl, apiKey: process.env.CLOUD_KEY }
      const session = new TranscriptionSession(
        { timeBaseMs: 0, language: 'auto', vocabulary: '' },
        {
          transcribe: (wav, params) => (requests++, cloudTranscribe(wav, params, cfg)),
          perPart: c.perPart,
          onSegments: (added, removed) => {
            removed.forEach((id) => segments.delete(id))
            added.forEach((s) => segments.set(s.id, s))
          },
          onError: (m) => errors.push(m)
        }
      )
      for (let i = 0; i < mic.length; i += 1600) session.push(mic.subarray(i, i + 1600), sys.subarray(i, i + 1600))
      await session.stop()
      const list = [...segments.values()].sort((a, b) => a.start - b.start)
      console.log(`${c.name}: ${requests} requests`)
      for (const s of list) console.log(`  [${(s.start / 1000).toFixed(1)}s] ${s.speaker}: ${s.text}`)
      expect(errors).toEqual([])
      expectAttribution(list, placed)
    }, 300_000)
  }
})
