import { describe, expect, it } from 'vitest'
import { defaultSettings } from '@shared/defaults'
import { cloudSpeechProblem, languageCode, speechModel } from '@shared/speech'
import { normalizeResponse } from '../src/main/transcription/cloud'

describe('cloud speech responses', () => {
  it('hands OpenAI-style top-level words to their segments', () => {
    const r = normalizeResponse({
      language: 'english',
      text: 'Hi there. Bye now.',
      segments: [
        { id: 0, start: 0, end: 1.5, text: ' Hi there.', avg_logprob: -0.1 },
        { id: 1, start: 2, end: 3, text: ' Bye now.', avg_logprob: -0.2 }
      ],
      words: [
        { word: 'Hi', start: 0.1, end: 0.4 },
        { word: 'there.', start: 0.5, end: 1.2 },
        { word: 'Bye', start: 2.1, end: 2.4 },
        { word: 'now.', start: 2.5, end: 2.9 }
      ]
    })
    expect(r.segments.map((s) => s.words?.map((w) => w.word))).toEqual([['Hi', 'there.'], ['Bye', 'now.']])
    expect(r.segments[0].words![0].probability).toBeCloseTo(Math.exp(-0.1))
    expect(r.language).toBe('english')
  })

  it('keeps whisper.cpp-style nested words and accepts text-only answers', () => {
    const nested = normalizeResponse({ text: 'ok', segments: [{ id: 0, start: 0, end: 1, text: 'ok', words: [{ word: 'ok', start: 0, end: 0.5, probability: 0.9 }] }] })
    expect(nested.segments[0].words).toEqual([{ word: 'ok', start: 0, end: 0.5, probability: 0.9 }])
    expect(normalizeResponse({ text: 'Just text.' })).toEqual({ language: undefined, duration: undefined, text: 'Just text.', segments: [] })
  })

  it('maps Whisper language names to the codes APIs expect', () => {
    expect(languageCode('english')).toBe('en')
    expect(languageCode('Portuguese')).toBe('pt')
    expect(languageCode('de')).toBe('de')
    expect(languageCode('auto')).toBeUndefined()
    expect(languageCode('klingon')).toBeUndefined()
  })

  it('knows which models return word timings', () => {
    expect(speechModel('openai', 'whisper-1').timestamps).toBe('word')
    expect(speechModel('openai', 'gpt-4o-transcribe').timestamps).toBe('none')
    expect(speechModel('custom', 'Systran/faster-whisper-large-v3').timestamps).toBe('word')
  })

  it('explains what is missing before a cloud recording can start', () => {
    const s = defaultSettings()
    s.transcription.engine = 'cloud'
    expect(cloudSpeechProblem(s, false)).toMatch(/OpenAI API key/)
    expect(cloudSpeechProblem(s, true)).toMatch(/Local-only mode is on/)
    s.privacy.localOnly = false
    expect(cloudSpeechProblem(s, true)).toBeNull()
    // A speech server on the home network is allowed even in Local-only mode, without a key.
    s.privacy.localOnly = true
    s.transcription.cloud = { provider: 'custom', model: 'whisper-large-v3' }
    expect(cloudSpeechProblem(s, false)).toMatch(/address/)
    s.ai.providers.custom.baseUrl = 'http://192.168.1.20:8000/v1'
    expect(cloudSpeechProblem(s, false)).toBeNull()
  })
})
