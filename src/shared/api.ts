import type {
  AiStreamEvent,
  AppCommand,
  CalendarEvent,
  ChatRequest,
  EnhanceRequest,
  LlmProviderId,
  ActionItem,
  Digest,
  AudioImportProgress,
  AudioImportRequest,
  UpdateInfo,
  ImportPreview,
  ImportRequest,
  Meeting,
  MeetingPatch,
  MeetingSpeaker,
  MeetingSummary,
  RecordingState,
  SaveFileRequest,
  SearchResult,
  SegmentsEvent,
  SettingsPatch,
  SettingsView,
  WhisperModelId,
  WhisperStatus
} from './types'

type Unsubscribe = () => void

export interface CalendarSnapshot {
  events: CalendarEvent[]
  errors: string[]
}

export interface AppInfo {
  version: string
  platform: string
  dataDir: string
  logsDir: string
}

export interface Toast {
  kind: 'error' | 'info'
  message: string
}

export interface VoiceSummary {
  id: string
  name: string
  samples: number
  updatedAt: string
}

export interface NitroScribeApi {
  meetings: {
    list(): Promise<MeetingSummary[]>
    get(id: string): Promise<Meeting | null>
    create(init?: Partial<Meeting>): Promise<Meeting>
    update(id: string, patch: MeetingPatch): Promise<void>
    remove(id: string): Promise<void>
    search(query: string): Promise<SearchResult[]>
    onChanged(cb: (summary: MeetingSummary) => void): Unsubscribe
    onDeleted(cb: (id: string) => void): Unsubscribe
  }
  recording: {
    start(meetingId: string): Promise<RecordingState>
    stop(reason?: string): Promise<void>
    state(): Promise<RecordingState>
    pushAudio(mic: Int16Array, sys: Int16Array | null): void
    onState(cb: (state: RecordingState) => void): Unsubscribe
    onSegments(cb: (event: SegmentsEvent) => void): Unsubscribe
    onFinished(cb: (meetingId: string) => void): Unsubscribe
  }
  /** 'win32', 'darwin', … */
  platform: string
  imports: {
    /** Opens a file picker; null when cancelled. */
    pick(): Promise<ImportPreview | null>
    /** Parses dropped file bytes or pasted text. */
    parse(data: Uint8Array | string, fileName: string): Promise<ImportPreview>
    create(req: ImportRequest): Promise<Meeting>
    /** Title and date suggested by a file name. */
    describe(fileName: string): Promise<{ title: string; date?: string }>
    /** Creates the meeting and starts transcribing; then push 16 kHz mono PCM and call audioFinish. */
    audioStart(req: AudioImportRequest): Promise<Meeting>
    audioPush(meetingId: string, pcm: Int16Array): Promise<void>
    audioFinish(meetingId: string): Promise<void>
    audioCancel(meetingId: string): Promise<void>
    onAudioProgress(cb: (e: AudioImportProgress) => void): Unsubscribe
  }
  speakers: {
    rename(meetingId: string, speakerId: string, name: string, remember: boolean): Promise<Record<string, MeetingSpeaker>>
    identify(meetingId: string): Promise<number>
    voices(): Promise<VoiceSummary[]>
    forgetVoice(id: string): Promise<void>
  }
  ai: {
    enhance(req: EnhanceRequest): Promise<string>
    /** Extracts (or refreshes) a meeting's action items. */
    actionItems(meetingId: string): Promise<ActionItem[]>
    /** Streams a follow-up email; returns the request id for onStream. */
    followUp(meetingId: string): Promise<string>
    /** Streams the review of the week starting on Monday `week`; returns the request id. */
    digest(week: string): Promise<string>
    savedDigest(week: string): Promise<Digest | null>
    chat(req: ChatRequest): Promise<string>
    cancel(requestId: string): Promise<void>
    models(provider: LlmProviderId): Promise<string[]>
    test(provider: LlmProviderId): Promise<{ ok: boolean; message: string }>
    onStream(cb: (event: AiStreamEvent) => void): Unsubscribe
  }
  settings: {
    get(): Promise<SettingsView>
    update(patch: SettingsPatch): Promise<SettingsView>
    setKey(provider: LlmProviderId, key: string): Promise<SettingsView>
    onChanged(cb: (view: SettingsView) => void): Unsubscribe
  }
  whisper: {
    status(): Promise<WhisperStatus>
    install(model: WhisperModelId, voicesOnly?: boolean): Promise<void>
    /** Checks the cloud speech API settings with a tiny clip. */
    testCloud(): Promise<{ ok: boolean; message: string }>
    cancel(): Promise<void>
    deleteModel(model: WhisperModelId): Promise<void>
    onStatus(cb: (status: WhisperStatus) => void): Unsubscribe
  }
  calendar: {
    snapshot(): Promise<CalendarSnapshot>
    refresh(): Promise<CalendarSnapshot>
    test(url: string): Promise<{ ok: boolean; message: string }>
    onEvents(cb: (events: CalendarEvent[]) => void): Unsubscribe
  }
  files: {
    save(req: SaveFileRequest): Promise<string | null>
    exportAll(): Promise<number | null>
    copy(text: string): Promise<void>
  }
  app: {
    info(): Promise<AppInfo>
    openExternal(url: string): Promise<void>
    /** A newer release on GitHub, if one was found. */
    updateInfo(): Promise<UpdateInfo | null>
    /** Opens the download for the newer release. */
    openUpdate(): Promise<void>
    onUpdate(cb: (info: UpdateInfo) => void): Unsubscribe
    openFolder(which: 'data' | 'logs'): Promise<void>
    onCommand(cb: (command: AppCommand) => void): Unsubscribe
    onToast(cb: (toast: Toast) => void): Unsubscribe
  }
}
