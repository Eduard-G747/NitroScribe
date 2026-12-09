import { hostOf } from '@shared/net'
import { languageCode, speechModel, speechProvider, type SpeechProviderId } from '@shared/speech'
import type { TranscribeParams, WhisperResult, WhisperSegment, WhisperWord } from '../whisper/manager'

export interface CloudSpeechConfig {
  provider: SpeechProviderId
  baseUrl: string
  apiKey?: string
  model: string
}

interface ApiWord {
  word?: string
  start?: number
  end?: number
  probability?: number
}

interface ApiResponse {
  text?: string
  language?: string
  duration?: number
  segments?: (WhisperSegment & { words?: ApiWord[] })[]
  words?: ApiWord[]
}

/** Converts an OpenAI-style (or whisper.cpp-style) answer into what the transcription session expects. */
export function normalizeResponse(json: ApiResponse): WhisperResult {
  const word = (w: ApiWord, probability: number): WhisperWord => ({ word: w.word ?? '', start: w.start ?? 0, end: w.end ?? w.start ?? 0, probability: w.probability ?? probability })
  const loose = (json.words ?? []).filter((w) => w.word)
  let segments: WhisperSegment[] = (json.segments ?? []).map((s, i) => {
    const probability = Math.min(1, Math.exp(s.avg_logprob ?? 0))
    // OpenAI lists words once for the whole file; give each segment the words inside it.
    const inside = s.words?.length ? s.words : loose.filter((w) => (w.start ?? 0) >= s.start - 0.01 && (w.start ?? 0) < s.end)
    return { ...s, id: s.id ?? i, text: s.text ?? '', words: inside.length ? inside.map((w) => word(w, probability)) : undefined }
  })
  // Words but no segments: one segment holding all of them.
  if (!segments.length && loose.length) {
    segments = [{ id: 0, text: json.text ?? loose.map((w) => w.word).join(' '), start: loose[0].start ?? 0, end: loose[loose.length - 1].end ?? 0, words: loose.map((w) => word(w, 1)) }]
  }
  return { language: json.language, duration: json.duration, text: json.text ?? segments.map((s) => s.text).join(' '), segments }
}

function friendlyError(status: number, body: string, cfg: CloudSpeechConfig): Error {
  const label = speechProvider(cfg.provider).label
  let detail = body.slice(0, 300)
  try {
    const j = JSON.parse(body) as { error?: { message?: string } | string; message?: string; detail?: string }
    detail = (typeof j.error === 'string' ? j.error : j.error?.message) ?? j.message ?? j.detail ?? detail
  } catch {
    /* not JSON */
  }
  if (status === 401 || status === 403) return new Error(`${label} rejected the API key. Check it in Settings → Transcription.`)
  if (status === 404) return new Error(`${hostOf(cfg.baseUrl)} doesn't know the model "${cfg.model}" (or the address is wrong): ${detail}`)
  if (status === 429) return new Error(`${label} is rate-limiting or out of credit: ${detail}`)
  return new Error(`${label} transcription error ${status}: ${detail}`)
}

/** Sends one WAV clip to an OpenAI-compatible `/audio/transcriptions` endpoint. */
export async function cloudTranscribe(wav: Buffer, params: TranscribeParams, cfg: CloudSpeechConfig, signal?: AbortSignal): Promise<WhisperResult> {
  const model = speechModel(cfg.provider, cfg.model)
  const fd = new FormData()
  fd.append('file', new Blob([new Uint8Array(wav)], { type: 'audio/wav' }), 'audio.wav')
  fd.append('model', cfg.model)
  const language = languageCode(params.language)
  if (language) fd.append('language', language)
  if (cfg.provider === 'mistral') {
    // Mistral's endpoint takes neither a prompt nor response_format.
  } else {
    if (params.prompt) fd.append('prompt', params.prompt)
    fd.append('temperature', '0')
    if (model.timestamps === 'word') {
      fd.append('response_format', 'verbose_json')
      fd.append('timestamp_granularities[]', 'word')
      fd.append('timestamp_granularities[]', 'segment')
    } else fd.append('response_format', 'json')
  }
  const res = await fetch(`${cfg.baseUrl.replace(/\/+$/, '')}/audio/transcriptions`, {
    method: 'POST',
    headers: cfg.apiKey ? { Authorization: `Bearer ${cfg.apiKey}` } : undefined,
    body: fd,
    signal: signal ?? AbortSignal.timeout(120_000)
  })
  const body = await res.text()
  if (!res.ok) throw friendlyError(res.status, body, cfg)
  let json: ApiResponse
  try {
    json = JSON.parse(body) as ApiResponse
  } catch {
    json = { text: body }
  }
  return normalizeResponse(json)
}
