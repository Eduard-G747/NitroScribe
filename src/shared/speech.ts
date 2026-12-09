import { TRANSCRIPTION_LANGUAGES } from './languages'
import { hostOf, isLocalUrl } from './net'
import type { Settings } from './types'

/** Cloud speech-to-text providers. Their address and API key are shared with the AI-notes provider of the same id. */
export type SpeechProviderId = 'openai' | 'groq' | 'mistral' | 'custom'

/**
 * What timing information a model returns. Without word timings, NitroScribe sends each stretch of
 * speech separately, so every line still goes to the right person.
 */
export type SpeechTimestamps = 'word' | 'none'

export interface SpeechModel {
  id: string
  label: string
  timestamps: SpeechTimestamps
  note: string
}

export interface SpeechProvider {
  id: SpeechProviderId
  label: string
  needsKey: boolean
  models: SpeechModel[]
}

export const SPEECH_PROVIDERS: SpeechProvider[] = [
  {
    id: 'openai',
    label: 'OpenAI',
    needsKey: true,
    models: [
      { id: 'gpt-4o-transcribe', label: 'GPT-4o Transcribe', timestamps: 'none', note: 'Most accurate' },
      { id: 'gpt-4o-mini-transcribe', label: 'GPT-4o mini Transcribe', timestamps: 'none', note: 'About half the price' },
      { id: 'whisper-1', label: 'Whisper', timestamps: 'word', note: 'The original Whisper model' }
    ]
  },
  {
    id: 'groq',
    label: 'Groq',
    needsKey: true,
    models: [
      { id: 'whisper-large-v3-turbo', label: 'Whisper Large v3 Turbo', timestamps: 'word', note: 'Very fast and cheap' },
      { id: 'whisper-large-v3', label: 'Whisper Large v3', timestamps: 'word', note: 'Most accurate Whisper' }
    ]
  },
  { id: 'mistral', label: 'Mistral', needsKey: true, models: [{ id: 'voxtral-mini-latest', label: 'Voxtral Mini Transcribe', timestamps: 'none', note: 'Strong in European languages' }] },
  { id: 'custom', label: 'Custom (OpenAI-compatible server)', needsKey: false, models: [] }
]

export function speechProvider(id: string): SpeechProvider {
  return SPEECH_PROVIDERS.find((p) => p.id === id) ?? SPEECH_PROVIDERS[0]
}

/** Custom servers (faster-whisper, speaches, LocalAI, whisper.cpp…) are assumed to return Whisper-style word timings. */
export function speechModel(provider: string, model: string): SpeechModel {
  return speechProvider(provider).models.find((m) => m.id === model) ?? { id: model, label: model, timestamps: 'word', note: '' }
}

/** Why cloud transcription can't run with these settings, or null when it can. */
export function cloudSpeechProblem(settings: Settings, hasKey: boolean): string | null {
  const { provider, model } = settings.transcription.cloud
  const preset = speechProvider(provider)
  const baseUrl = settings.ai.providers[provider]?.baseUrl ?? ''
  if (!baseUrl.trim()) return `Enter the address of your ${preset.label} server in Settings → Transcription.`
  if (!model.trim()) return 'Pick a transcription model in Settings → Transcription.'
  if (preset.needsKey && !hasKey) return `Add your ${preset.label} API key in Settings → Transcription.`
  if (settings.privacy.localOnly && !isLocalUrl(baseUrl)) {
    return `Local-only mode is on, so NitroScribe won't send meeting audio to ${hostOf(baseUrl)}. Turn it off in Settings → Privacy, or use local transcription.`
  }
  return null
}

const CODES = new Map(TRANSCRIPTION_LANGUAGES.filter((l) => l.code !== 'auto').map((l) => [l.name.toLowerCase(), l.code]))

/** Cloud APIs want ISO-639-1 codes ("en"); Whisper reports names ("english"). Undefined means auto-detect. */
export function languageCode(language: string): string | undefined {
  const l = language.trim().toLowerCase()
  if (!l || l === 'auto') return undefined
  if (/^[a-z]{2,3}$/.test(l)) return l
  return CODES.get(l)
}
