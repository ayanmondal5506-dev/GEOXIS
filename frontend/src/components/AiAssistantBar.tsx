/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  Check,
  CheckCircle2,
  Loader2,
  Mic,
  MicOff,
  RotateCcw,
  Send,
  Sparkles,
  Square,
  Trash2,
  WifiOff,
  X,
} from 'lucide-react';
import {
  AssistantStreamError,
  geoxisApi,
  streamAssistantChat,
  type AssistantContentBlock,
  type AssistantDoneEvent,
  type AssistantMessageParam,
  type AssistantStatusResponse,
  type AssistantToolResultBlock,
} from '../api/geoxisClient';
import { executeClientToolCall, formatToolChipLabel } from '../assistant/assistantTools';
import { savedPlacesApi } from '../api/userContentClient';
import { Panel } from './ui/Panel';
import { useAuthStore } from '../store/useAuthStore';
import { useGlobeStore } from '../store/useGlobeStore';
import type { AssistantActionChip, GlobeApi } from '../types/globe';

interface AiAssistantBarProps {
  globeRef: React.RefObject<GlobeApi | null>;
  onToggleLayer?: (layerId: string, enabled: boolean) => void;
}

interface ChatMessageItem {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  chips?: AssistantActionChip[];
  error?: string | null;
  retryPrompt?: string;
}

interface PendingSavePrompt {
  id: string;
  toolUseId: string;
  name: string;
  latitude: number;
  longitude: number;
  awaitingServerTurn: boolean;
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

const SUGGESTED_PROMPTS = [
  'Fly to Mount Fuji and show earthquakes this week',
  'Show me how the Aral Sea looked in 2005 versus now',
  'Where is the ISS right now?',
  'Make a 5-stop tour of the Silk Road with short narration',
];

const MAX_CLIENT_TOOL_LOOPS = 6;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

export function AiAssistantBar({ globeRef }: AiAssistantBarProps) {
  const assistantOpen = useGlobeStore((s) => s.assistantOpen);
  const setAssistantOpen = useGlobeStore((s) => s.setAssistantOpen);
  const timeMachineOpen = useGlobeStore((s) => s.timeMachineOpen);
  const upsertSavedPlace = useGlobeStore((s) => s.upsertSavedPlace);
  const user = useAuthStore((s) => s.user);
  const openAuthModal = useAuthStore((s) => s.openAuthModal);
  const setPendingGuestPlace = useAuthStore((s) => s.setPendingGuestPlace);

  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [conversationHistory, setConversationHistory] = useState<AssistantMessageParam[]>([]);
  const [streaming, setStreaming] = useState(false);
  const [listening, setListening] = useState(false);
  const [offline, setOffline] = useState(
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );
  const [statusInfo, setStatusInfo] = useState<AssistantStatusResponse | null>(null);
  const [usageStats, setUsageStats] = useState<{
    tokens: number;
    latencyMs: number;
    provider?: string;
    model?: string;
  } | null>(null);
  const [rateLimitBanner, setRateLimitBanner] = useState<string | null>(null);
  const [pendingSave, setPendingSave] = useState<PendingSavePrompt | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const historyRef = useRef<AssistantMessageParam[]>([]);

  useEffect(() => {
    historyRef.current = conversationHistory;
  }, [conversationHistory]);

  const speechSupported = useMemo(() => getSpeechRecognitionCtor() !== null, []);

  useEffect(() => {
    const onOnline = () => setOffline(false);
    const onOffline = () => setOffline(true);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    if (!assistantOpen) return;
    window.setTimeout(() => inputRef.current?.focus(), 60);
    if (!statusInfo) {
      geoxisApi
        .getAssistantStatus()
        .then(setStatusInfo)
        .catch(() => {
          // status badge falls back gracefully
        });
    }
  }, [assistantOpen, statusInfo]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages, pendingSave, streaming]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      recognitionRef.current?.stop();
    };
  }, []);

  const updateAssistantMessage = useCallback(
    (msgId: string, updater: (prev: ChatMessageItem) => ChatMessageItem) => {
      setMessages((prev) => prev.map((m) => (m.id === msgId ? updater(m) : m)));
    },
    []
  );

  const runAssistantTurns = useCallback(
    async (
      initialHistory: AssistantMessageParam[],
      uiMessageId: string,
      retryPromptText?: string
    ) => {
      const controller = new AbortController();
      abortRef.current = controller;
      setStreaming(true);
      setRateLimitBanner(null);

      let workingHistory = initialHistory;
      let roundsUsed = 0;

      try {
        for (let loop = 0; loop < MAX_CLIENT_TOOL_LOOPS; loop += 1) {
          const turnState: {
            doneEvent: AssistantDoneEvent | null;
            streamErrorMsg: string | null;
            streamedText: string;
          } = {
            doneEvent: null,
            streamErrorMsg: null,
            streamedText: '',
          };

          await streamAssistantChat(
            { messages: workingHistory, roundsUsed },
            {
              onTextDelta: (delta) => {
                turnState.streamedText += delta;
                updateAssistantMessage(uiMessageId, (m) => ({
                  ...m,
                  text: m.text + delta,
                }));
              },
              onToolCall: (toolCall) => {
                const chip: AssistantActionChip = {
                  id: toolCall.id,
                  toolName: toolCall.name,
                  label: formatToolChipLabel(toolCall.name, toolCall.input),
                  status: 'running',
                };
                updateAssistantMessage(uiMessageId, (m) => {
                  const existing = m.chips ?? [];
                  const idx = existing.findIndex((c) => c.id === toolCall.id);
                  const nextChips =
                    idx >= 0
                      ? existing.map((c, i) => (i === idx ? chip : c))
                      : [...existing, chip];
                  return { ...m, chips: nextChips };
                });
              },
              onServerToolResult: (result) => {
                updateAssistantMessage(uiMessageId, (m) => ({
                  ...m,
                  chips: (m.chips ?? []).map((c) =>
                    c.id === result.id
                      ? { ...c, status: result.isError ? 'error' : 'done' }
                      : c
                  ),
                }));
              },
              onToolRejected: (rejected) => {
                updateAssistantMessage(uiMessageId, (m) => ({
                  ...m,
                  chips: [
                    ...(m.chips ?? []),
                    {
                      id: rejected.id,
                      toolName: rejected.name,
                      label: `Blocked ${rejected.name}: ${rejected.error}`,
                      status: 'error',
                    },
                  ],
                }));
              },
              onDone: (ev) => {
                turnState.doneEvent = ev;
              },
              onError: (err) => {
                turnState.streamErrorMsg = err.message;
              },
            },
            controller.signal
          );

          if (turnState.streamErrorMsg) {
            throw new Error(turnState.streamErrorMsg);
          }

          const finalDone = turnState.doneEvent;
          if (!finalDone) {
            break;
          }
          roundsUsed = finalDone.roundsUsed ?? roundsUsed + 1;

          if (finalDone.usage || finalDone.latencyMs !== undefined) {
            setUsageStats({
              tokens:
                (finalDone.usage?.inputTokens ?? 0) + (finalDone.usage?.outputTokens ?? 0),
              latencyMs: finalDone.latencyMs ?? 0,
              provider: finalDone.provider,
              model: finalDone.model,
            });
          }

          if (
            finalDone.stopReason === 'awaiting_client_tools' &&
            finalDone.clientToolCalls &&
            finalDone.clientToolCalls.length > 0
          ) {
            const clientResults: AssistantToolResultBlock[] = [];
            let triggeredSavePrompt: PendingSavePrompt | null = null;

            for (const clientCall of finalDone.clientToolCalls) {
              const outcome = await executeClientToolCall(
                clientCall,
                globeRef.current
              );
              clientResults.push(outcome.toolResult);

              if (outcome.pendingSaveConfirmation) {
                triggeredSavePrompt = {
                  id: `save-${clientCall.id}`,
                  toolUseId: clientCall.id,
                  name: outcome.pendingSaveConfirmation.name,
                  latitude: outcome.pendingSaveConfirmation.latitude,
                  longitude: outcome.pendingSaveConfirmation.longitude,
                  awaitingServerTurn: true,
                };
              }

              updateAssistantMessage(uiMessageId, (m) => ({
                ...m,
                chips: (m.chips ?? []).map((c) =>
                  c.id === clientCall.id
                    ? {
                        ...c,
                        status: outcome.pendingSaveConfirmation
                          ? 'pending_confirmation'
                          : outcome.errorMessage
                            ? 'error'
                            : 'done',
                      }
                    : c
                ),
              }));
            }

            const assistantBlocks: AssistantContentBlock[] =
              finalDone.assistantContent && finalDone.assistantContent.length > 0
                ? finalDone.assistantContent
                : finalDone.clientToolCalls.map((c) => ({
                    type: 'tool_use' as const,
                    id: c.id,
                    name: c.name,
                    input: c.input,
                  }));

            const combinedResults: AssistantToolResultBlock[] = [
              ...(finalDone.serverToolResults ?? []),
              ...clientResults,
            ];

            workingHistory = [
              ...workingHistory,
              { role: 'assistant', content: assistantBlocks },
              { role: 'user', content: combinedResults },
            ];
            setConversationHistory(workingHistory);

            if (triggeredSavePrompt) {
              setPendingSave(triggeredSavePrompt);
              break;
            }
            continue;
          }

          if (finalDone.assistantContent && finalDone.assistantContent.length > 0) {
            workingHistory = [
              ...workingHistory,
              { role: 'assistant', content: finalDone.assistantContent },
            ];
          } else if (turnState.streamedText) {
            workingHistory = [
              ...workingHistory,
              { role: 'assistant', content: turnState.streamedText },
            ];
          }
          setConversationHistory(workingHistory);
          break;
        }
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') {
          updateAssistantMessage(uiMessageId, (m) => ({
            ...m,
            text: m.text || 'Generation stopped.',
          }));
        } else if (err instanceof AssistantStreamError && err.status === 429) {
          const waitNotice = err.retryAfterSeconds
            ? `Rate limit reached. Try again in ${err.retryAfterSeconds}s.`
            : err.message;
          setRateLimitBanner(waitNotice);
          updateAssistantMessage(uiMessageId, (m) => ({
            ...m,
            error: waitNotice,
            retryPrompt: retryPromptText,
          }));
        } else {
          const message =
            err instanceof Error ? err.message : 'Unable to reach GEOXIS Assistant.';
          updateAssistantMessage(uiMessageId, (m) => ({
            ...m,
            error: message,
            retryPrompt: retryPromptText,
          }));
        }
      } finally {
        abortRef.current = null;
        setStreaming(false);
      }
    },
    [globeRef, updateAssistantMessage]
  );

  const sendPrompt = useCallback(
    async (rawPrompt: string) => {
      const prompt = rawPrompt.trim();
      if (!prompt || streaming) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setOffline(true);
        return;
      }

      setAssistantOpen(true);
      setInput('');
      setPendingSave(null);

      const userMsgId = `u-${Date.now()}`;
      const assistantMsgId = `a-${Date.now() + 1}`;
      const nextHistory: AssistantMessageParam[] = [
        ...historyRef.current,
        { role: 'user', content: prompt },
      ];
      setConversationHistory(nextHistory);
      setMessages((prev) => [
        ...prev,
        { id: userMsgId, role: 'user', text: prompt },
        { id: assistantMsgId, role: 'assistant', text: '', chips: [] },
      ]);

      await runAssistantTurns(nextHistory, assistantMsgId, prompt);
    },
    [runAssistantTurns, setAssistantOpen, streaming]
  );

  const handleConfirmSave = useCallback(
    async (approved: boolean) => {
      if (!pendingSave) return;
      const saveReq = pendingSave;
      setPendingSave(null);

      if (!approved) {
        const cancelMsg = `Cancelled saving "${saveReq.name}".`;
        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: 'assistant',
            text: cancelMsg,
            chips: [
              {
                id: saveReq.toolUseId,
                toolName: 'save_place',
                label: `Cancelled ${saveReq.name}`,
                status: 'error',
              },
            ],
          },
        ]);
        return;
      }

      if (!user) {
        setPendingGuestPlace({
          name: saveReq.name,
          latitude: saveReq.latitude,
          longitude: saveReq.longitude,
        });
        openAuthModal(
          'login',
          `Sign in or register to save "${saveReq.name}" permanently. Your place is queued and will save right after login.`
        );
        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: 'assistant',
            text: `Please sign in to save "${saveReq.name}" to your account. It will be saved automatically once you log in.`,
            chips: [
              {
                id: saveReq.toolUseId,
                toolName: 'save_place',
                label: `Sign in to save ${saveReq.name}`,
                status: 'pending_confirmation',
              },
            ],
          },
        ]);
        return;
      }

      try {
        const saved = await savedPlacesApi.create({
          name: saveReq.name,
          latitude: saveReq.latitude,
          longitude: saveReq.longitude,
        });
        upsertSavedPlace(saved);
        const replyText = `Saved "${saved.name}" (${saved.latitude.toFixed(2)}°, ${saved.longitude.toFixed(2)}°) to your account.`;
        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: 'assistant',
            text: replyText,
            chips: [
              {
                id: saveReq.toolUseId,
                toolName: 'save_place',
                label: `Saved ${saved.name}`,
                status: 'done',
              },
            ],
          },
        ]);
      } catch (err) {
        setPendingSave(saveReq);
        const msg = err instanceof Error ? err.message : 'Unable to save place right now.';
        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: 'assistant',
            text: '',
            error: `Save failed: ${msg}`,
          },
        ]);
      }
    },
    [openAuthModal, pendingSave, setPendingGuestPlace, upsertSavedPlace, user]
  );

  const toggleVoiceInput = useCallback(() => {
    if (!speechSupported) return;
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;
    const recognition = new Ctor();
    recognition.lang = navigator.language || 'en-US';
    recognition.interimResults = true;
    recognition.continuous = false;
    recognition.onresult = (event) => {
      let transcript = '';
      for (let i = 0; i < event.results.length; i += 1) {
        transcript += event.results[i]?.[0]?.transcript ?? '';
      }
      setInput(transcript.trim());
    };
    recognition.onerror = () => setListening(false);
    recognition.onend = () => setListening(false);
    recognitionRef.current = recognition;
    setListening(true);
    recognition.start();
  }, [listening, speechSupported]);

  const handleClearChat = useCallback(() => {
    abortRef.current?.abort();
    setMessages([]);
    setConversationHistory([]);
    setPendingSave(null);
    setUsageStats(null);
    setRateLimitBanner(null);
  }, []);

  if (!assistantOpen) {
    return (
      <div
        className={`pointer-events-auto fixed right-16 z-20 transition-all ${
          timeMachineOpen ? 'bottom-[15.5rem] sm:bottom-[12.5rem]' : 'bottom-4'
        }`}
      >
        <button
          type="button"
          onClick={() => setAssistantOpen(true)}
          aria-label="Open GEOXIS AI Assistant (Ctrl or Cmd + J)"
          title="AI Assistant (Ctrl/Cmd + J)"
          className="flex h-10 items-center gap-2 rounded-xl border border-cyan-400/25 bg-[#1B2838]/90 px-3.5 text-xs font-medium text-cyan-200 shadow-lg backdrop-blur-md transition hover:border-cyan-300/45 hover:bg-[#1B2838] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
        >
          <Sparkles className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
          <span>Assistant</span>
          <kbd className="hidden rounded border border-cyan-400/20 bg-black/30 px-1.5 py-0.5 text-[10px] text-slate-300 sm:inline-block">
            Ctrl+J
          </kbd>
        </button>
      </div>
    );
  }

  return (
    <div
      className={`pointer-events-auto fixed z-30 max-sm:inset-x-2 max-sm:bottom-2 sm:right-4 sm:w-[25rem] ${
        timeMachineOpen ? 'sm:bottom-[12.5rem]' : 'sm:bottom-16'
      }`}
    >
      <Panel
        variant="sheet"
        className="flex max-h-[75dvh] flex-col overflow-hidden !p-0 shadow-2xl sm:max-h-[34rem]"
      >
        <div className="flex items-center justify-between border-b border-cyan-400/15 px-3.5 py-2.5">
          <div className="flex min-w-0 items-center gap-2">
            <Sparkles className="h-4 w-4 shrink-0 text-cyan-400" aria-hidden="true" />
            <div className="min-w-0">
              <h2 className="truncate text-xs font-semibold tracking-wide text-white">
                GEOXIS Assistant
              </h2>
              <p className="truncate text-[10px] text-slate-400">
                {usageStats?.model || statusInfo?.model || 'claude-sonnet-5-6'}
                {usageStats
                  ? ` • ${usageStats.tokens.toLocaleString()} tok • ${usageStats.latencyMs}ms`
                  : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1">
            {messages.length > 0 && (
              <button
                type="button"
                onClick={handleClearChat}
                aria-label="Clear chat history"
                title="Clear chat"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-300 transition hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setAssistantOpen(false)}
              aria-label="Close assistant panel"
              title="Close (Esc)"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-300 transition hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {(offline || rateLimitBanner || statusInfo?.enabled === false) && (
          <div className="border-b border-amber-400/20 bg-amber-500/10 px-3.5 py-2 text-[11px] text-amber-200">
            {offline && (
              <p className="flex items-center gap-1.5">
                <WifiOff className="h-3.5 w-3.5 shrink-0" />
                Offline. Reconnect to send assistant commands.
              </p>
            )}
            {statusInfo?.enabled === false && (
              <p className="flex items-center gap-1.5">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                Assistant is currently disabled on the server.
              </p>
            )}
            {rateLimitBanner && <p>{rateLimitBanner}</p>}
          </div>
        )}

        <div
          ref={scrollRef}
          aria-live="polite"
          className="flex-1 space-y-3 overflow-y-auto px-3.5 py-3 text-xs"
        >
          {messages.length === 0 && (
            <div className="space-y-2.5">
              <p className="text-[11px] leading-relaxed text-slate-300">
                Ask to fly to places, toggle live layers, compare historical imagery, inspect weather, or launch narrated tours.
              </p>
              <div className="flex flex-col gap-1.5">
                {SUGGESTED_PROMPTS.map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    onClick={() => void sendPrompt(suggestion)}
                    className="rounded-lg border border-cyan-400/20 bg-white/5 px-2.5 py-2 text-left text-[11px] text-slate-100 transition hover:border-cyan-300/40 hover:bg-cyan-500/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                  >
                    {suggestion}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex flex-col gap-1.5 ${
                msg.role === 'user' ? 'items-end' : 'items-start'
              }`}
            >
              {msg.chips && msg.chips.length > 0 && (
                <div className="flex max-w-full flex-wrap gap-1">
                  {msg.chips.map((chip) => (
                    <span
                      key={chip.id}
                      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] ${
                        chip.status === 'error'
                          ? 'border-rose-400/35 bg-rose-500/15 text-rose-200'
                          : chip.status === 'pending_confirmation'
                            ? 'border-amber-400/35 bg-amber-500/15 text-amber-200'
                            : 'border-cyan-400/25 bg-cyan-500/10 text-cyan-200'
                      }`}
                    >
                      {chip.status === 'running' ? (
                        <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                      ) : chip.status === 'error' ? (
                        <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                      ) : (
                        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                      )}
                      {chip.label}
                    </span>
                  ))}
                </div>
              )}

              {(msg.text || (msg.role === 'assistant' && streaming && !msg.error)) && (
                <div
                  className={`max-w-[92%] whitespace-pre-wrap rounded-xl px-3 py-2 leading-relaxed ${
                    msg.role === 'user'
                      ? 'border border-cyan-400/30 bg-cyan-500/20 text-white'
                      : 'border border-white/10 bg-black/35 text-slate-100'
                  }`}
                >
                  {msg.text || (
                    <span className="inline-flex items-center gap-1.5 text-slate-400">
                      <Loader2 className="h-3 w-3 animate-spin" />
                      Thinking…
                    </span>
                  )}
                </div>
              )}

              {msg.error && (
                <div className="flex max-w-[92%] items-center justify-between gap-2 rounded-xl border border-rose-400/30 bg-rose-500/15 px-3 py-2 text-[11px] text-rose-200">
                  <span>{msg.error}</span>
                  {msg.retryPrompt && (
                    <button
                      type="button"
                      onClick={() => void sendPrompt(msg.retryPrompt!)}
                      className="inline-flex shrink-0 items-center gap-1 rounded-md border border-rose-300/30 bg-rose-500/20 px-2 py-1 text-[10px] font-medium text-white hover:bg-rose-500/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                    >
                      <RotateCcw className="h-3 w-3" />
                      Retry
                    </button>
                  )}
                </div>
              )}
            </div>
          ))}

          {pendingSave && (
            <div className="rounded-xl border border-cyan-400/30 bg-cyan-500/10 p-3">
              <div className="flex items-center gap-2 text-xs font-medium text-cyan-200">
                <Bookmark className="h-4 w-4 shrink-0" />
                Save &ldquo;{pendingSave.name}&rdquo;?
              </div>
              <p className="mt-1 text-[11px] text-slate-300">
                {pendingSave.latitude.toFixed(4)}°, {pendingSave.longitude.toFixed(4)}°
              </p>
              <div className="mt-2.5 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleConfirmSave(true)}
                  className="inline-flex items-center gap-1 rounded-lg bg-cyan-500 px-3 py-1.5 text-[11px] font-semibold text-slate-950 transition hover:bg-cyan-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
                >
                  <Check className="h-3.5 w-3.5" />
                  Save place
                </button>
                <button
                  type="button"
                  onClick={() => void handleConfirmSave(false)}
                  className="rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-[11px] text-slate-200 transition hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendPrompt(input);
          }}
          className="border-t border-cyan-400/15 px-3 py-2.5"
        >
          <div className="flex items-center gap-1.5">
            <input
              ref={inputRef}
              type="text"
              value={input}
              maxLength={statusInfo?.maxMessageChars ?? 1200}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about Earth, weather, satellites…"
              aria-label="Ask GEOXIS Assistant"
              className="h-10 min-w-0 flex-1 rounded-xl border border-cyan-400/20 bg-black/35 px-3 text-xs text-white placeholder-slate-400 focus:border-cyan-400/60 focus:outline-none focus:ring-1 focus:ring-cyan-400"
            />
            {speechSupported && (
              <button
                type="button"
                onClick={toggleVoiceInput}
                aria-label={listening ? 'Stop voice dictation' : 'Start voice dictation'}
                title={listening ? 'Stop listening' : 'Speak prompt'}
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                  listening
                    ? 'border-rose-400/50 bg-rose-500/20 text-rose-200'
                    : 'border-cyan-400/20 bg-white/5 text-slate-200 hover:bg-white/10'
                }`}
              >
                {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
              </button>
            )}
            {streaming ? (
              <button
                type="button"
                onClick={() => abortRef.current?.abort()}
                aria-label="Stop streaming response"
                title="Stop generation"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-rose-400/40 bg-rose-500/20 text-rose-200 transition hover:bg-rose-500/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
              >
                <Square className="h-3.5 w-3.5" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={!input.trim() || offline || statusInfo?.enabled === false}
                aria-label="Send message to assistant"
                title="Send"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-cyan-500 text-slate-950 transition hover:bg-cyan-400 disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
              >
                <Send className="h-4 w-4" />
              </button>
            )}
          </div>
          <p className="mt-1.5 text-center text-[10px] text-slate-400">
            AI can make mistakes. Check important details.
          </p>
        </form>
      </Panel>
    </div>
  );
}
