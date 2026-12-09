import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { existsSync, linkSync, mkdirSync, mkdtempSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { TranscriptSegment } from '@shared/types'
import { WhisperManager } from '../../src/main/whisper/manager'
import { TranscriptionSession } from '../../src/main/transcription/session'
import { conversation, expectAttribution } from './conversation'

// Point WHISPER_DIR at an installed app layout (bin/ + models/), or WHISPER_BENCH at the benchmark folder.
const BENCH = process.env.WHISPER_BENCH ?? join(tmpdir(), 'whisper-bench')

function prepareDir(): string {
  if (process.env.WHISPER_DIR) return process.env.WHISPER_DIR
  const dir = mkdtempSync(join(tmpdir(), 'nitroscribe-it-'))
  symlinkSync(join(BENCH, 'bin124', 'Release'), join(dir, 'bin'), 'junction')
  mkdirSync(join(dir, 'models'))
  linkSync(join(BENCH, 'ggml-large-v3-q5_0.bin'), join(dir, 'models', 'ggml-large-v3-q5_0.bin'))
  return dir
}

describe('local whisper transcription session', () => {
  let dir: string
  let whisper: WhisperManager
  const config = { model: 'large-v3-q5_0' as const, useGpu: true, gpuDevice: 0 }

  beforeAll(async () => {
    dir = prepareDir()
    whisper = new WhisperManager(dir, join(dir, 'logs'))
    if (!existsSync(join(dir, 'bin', 'variant.json'))) {
      const { writeFileSync } = await import('node:fs')
      writeFileSync(join(dir, 'bin', 'variant.json'), JSON.stringify({ variant: 'cuda', release: 'b5454' }))
    }
    await whisper.init()
    const t = Date.now()
    await whisper.ensureServer(config)
    console.log(`server ready in ${Date.now() - t} ms on ${whisper.getStatus().device}`)
  }, 300_000)

  afterAll(() => whisper?.dispose())

  for (const echo of [false, true]) {
    it(`attributes speakers correctly${echo ? ' with speaker echo in the mic' : ''}`, async () => {
      const { mic, sys, placed } = conversation(echo)
      const segments = new Map<string, TranscriptSegment>()
      const errors: string[] = []
      const timings: number[] = []
      const session = new TranscriptionSession(
        { timeBaseMs: 0, language: 'auto', vocabulary: '' },
        {
          transcribe: async (wav, params) => {
            const t = Date.now()
            const r = await whisper.transcribe(wav, params, config)
            timings.push(Date.now() - t)
            return r
          },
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
      console.log(`windows: ${timings.length}, timings: ${timings.join(', ')} ms, echo regions dropped: ${session.echoRegionsDropped}`)
      for (const s of list) console.log(`  [${(s.start / 1000).toFixed(1)}s-${(s.end / 1000).toFixed(1)}s] ${s.speaker}: ${s.text}`)
      expect(errors).toEqual([])
      expectAttribution(list, placed)
    }, 300_000)
  }
})
