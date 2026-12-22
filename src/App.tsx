import {
  Check,
  CloudSun,
  Compass,
  LogOut,
  MapPin,
  Mic,
  MicOff,
  PlugZap,
  RotateCcw,
  Send,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { api, getStoredToken, setStoredToken } from './api';
import { firebaseLogout } from './firebase';
import { AuthModal } from './components/AuthModal';
import { CartAndOrdersPanel } from './components/CartAndOrdersPanel';
import { ExploreMenuTab } from './components/ExploreMenuTab';
import { GroupJoinView } from './components/GroupJoinView';
import { McpAndGroupTab } from './components/McpAndGroupTab';
import { ToolTraceList } from './components/ToolTraceList';
import type { CartView, ChatMessage, OrderRecord, SuggestionsData, ToolTraceItem, UserProfile } from './types';

function renderFormattedText(text: string) {
  return text.split('\n').map((line, i) => {
    const parts = line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
    return (
      <p key={i} className={line.trim() === '' ? 'h-2' : 'leading-relaxed'}>
        {parts.map((part, j) => {
          if (part.startsWith('**') && part.endsWith('**')) {
            return <strong key={j} className="font-semibold text-stone-950">{part.slice(2, -2)}</strong>;
          }
          if (part.startsWith('`') && part.endsWith('`')) {
            return <code key={j} className="rounded bg-stone-100 px-1 py-0.5 font-mono text-[11px]">{part.slice(1, -1)}</code>;
          }
          return <span key={j}>{part}</span>;
        })}
      </p>
    );
  });
}

export function App() {
  const groupParam = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('group') : null;
  if (groupParam) {
    return <GroupJoinView groupId={groupParam} />;
  }

  const [token, setToken] = useState<string | null>(() => getStoredToken());
  const [user, setUser] = useState<UserProfile | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [tab, setTab] = useState<'chat' | 'explore' | 'mcp'>('chat');

  const [cart, setCart] = useState<CartView | null>(null);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [suggestions, setSuggestions] = useState<SuggestionsData | null>(null);

  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      content:
        'Namaste! I am **Genie**, your Twiggy MCP assistant. Tell me what you are craving (English or Hinglish), and I will safely filter by your diet & allergens, verify ETA, and always confirm before placing your order.',
    },
  ]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [pendingTool, setPendingTool] = useState<string | null>(null);
  const [voiceOutput, setVoiceOutput] = useState(false);
  const [listening, setListening] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState<string | null>(null);
  const [llmConfig, setLlmConfig] = useState({ provider: 'gemini', apiKey: '', model: '' });

  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const voiceStopRef = useRef<(() => void) | null>(null);

  const refreshWorkspace = async (t: string) => {
    const [meRes, cartRes, ordersRes, sugRes] = await Promise.all([
      api.me(t),
      api.getCart(t),
      api.getOrders(t),
      api.getSuggestions(t),
    ]);
    setUser(meRes.user);
    setCart(cartRes);
    setOrders(ordersRes.orders);
    setSuggestions(sugRes);
  };

  // Auto-login with stored token or demo account on first load
  useEffect(() => {
    const boot = async () => {
      const existing = getStoredToken();
      if (existing) {
        try {
          await refreshWorkspace(existing);
          setToken(existing);
          return;
        } catch {
          setStoredToken(null);
        }
      }
      // Auto-login demo user for instant zero-friction preview
      try {
        const res = await api.login('demo@twiggy.in', 'twiggy123');
        setStoredToken(res.token);
        setToken(res.token);
        await refreshWorkspace(res.token);
      } catch {
        setAuthModalOpen(true);
      }
    };
    void boot();
  }, []);

  // SSE Live Order Status Listener (G3)
  useEffect(() => {
    if (!token) return;
    const es = new EventSource(`/api/events?token=${encodeURIComponent(token)}`);
    es.onmessage = (ev) => {
      try {
        const data = JSON.parse(ev.data);
        if (data.type === 'connected' && Array.isArray(data.orders)) {
          setOrders(data.orders);
        } else if (data.type === 'order_status' && data.order) {
          setOrders((prev) => {
            const others = prev.filter((o) => o.id !== data.order.id);
            return [data.order, ...others];
          });
        }
      } catch {
        // ignore
      }
    };
    return () => es.close();
  }, [token]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, pendingTool]);

  const speak = (text: string) => {
    if (!voiceOutput || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const clean = text.replace(/\*\*|`/g, '').replace(/\n+/g, '. ');
    const utter = new SpeechSynthesisUtterance(clean);
    utter.lang = 'en-IN';
    window.speechSynthesis.speak(utter);
  };

  const sendMessage = async (textOverride?: string) => {
    const msg = (textOverride ?? input).trim();
    if (!msg || !token || sending) return;
    if (!textOverride) setInput('');

    const userMsg: ChatMessage = { id: 'u-' + Date.now(), role: 'user', content: msg };
    const assistantId = 'a-' + Date.now();
    const assistantPlaceholder: ChatMessage = {
      id: assistantId,
      role: 'assistant',
      content: '',
      tool_calls: [],
      streaming: true,
    };

    setMessages((prev) => [...prev, userMsg, assistantPlaceholder]);
    setSending(true);
    setPendingTool(null);

    try {
      await api.streamChat(
        token,
        {
          message: msg,
          session_id: 'default',
          llm_config: llmConfig.apiKey ? llmConfig : undefined,
        },
        {
          onToolStart: (tool) => setPendingTool(tool),
          onToolEnd: (trace: ToolTraceItem) => {
            setPendingTool(null);
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId ? { ...m, tool_calls: [...(m.tool_calls ?? []), trace] } : m
              )
            );
          },
          onToken: (chunk) => {
            setMessages((prev) =>
              prev.map((m) => (m.id === assistantId ? { ...m, content: m.content + chunk } : m))
            );
          },
          onDone: (done) => {
            setPendingTool(null);
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? {
                      ...m,
                      content: done.reply,
                      tool_calls: done.tool_calls,
                      awaiting_confirmation: done.awaiting_confirmation,
                      awaiting_high_value_reconfirmation: done.awaiting_high_value_reconfirmation,
                      streaming: false,
                    }
                  : m
              )
            );
            setCart(done.cart);
            if (done.placed_order_id) {
              void api.getOrders(token).then((r) => setOrders(r.orders));
            }
            speak(done.reply);
          },
          onError: (err) => {
            setPendingTool(null);
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId ? { ...m, content: `Error: ${err}`, streaming: false } : m
              )
            );
          },
        }
      );
    } catch (err) {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId
            ? { ...m, content: err instanceof Error ? err.message : 'Failed to reach Genie', streaming: false }
            : m
        )
      );
    } finally {
      setSending(false);
      setPendingTool(null);
    }
  };

  const toggleVoiceInput = async () => {
    if (listening && voiceStopRef.current) {
      voiceStopRef.current();
      return;
    }

    if (typeof window !== 'undefined' && !window.isSecureContext) {
      setVoiceStatus('Microphone requires a secure context — open http://localhost:3000.');
      return;
    }

    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => unknown; webkitSpeechRecognition?: new () => unknown })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;

    let stream: MediaStream | null = null;
    let mediaRecorder: MediaRecorder | null = null;
    let audioCtx: AudioContext | null = null;
    let levelTimer: number | null = null;
    let peakLevel = 0;
    let micLabel = 'Default microphone';
    const audioChunks: BlobPart[] = [];

    // 1. Open mic stream to measure real audio level & record fallback audio for Whisper
    if (navigator.mediaDevices?.getUserMedia) {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        micLabel = stream.getAudioTracks()[0]?.label || 'Default microphone';

        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          audioCtx = new AudioCtx();
          const source = audioCtx.createMediaStreamSource(stream);
          const analyser = audioCtx.createAnalyser();
          analyser.fftSize = 256;
          source.connect(analyser);
          const data = new Uint8Array(analyser.frequencyBinCount);
          levelTimer = window.setInterval(() => {
            analyser.getByteTimeDomainData(data);
            let maxDev = 0;
            for (let i = 0; i < data.length; i++) {
              const dev = Math.abs(data[i] - 128);
              if (dev > maxDev) maxDev = dev;
            }
            if (maxDev > peakLevel) peakLevel = maxDev;
            setVoiceStatus(
              maxDev > 3
                ? `Listening on ${micLabel} (voice detected ✓) — click mic to send`
                : `Listening on ${micLabel} — speak now (click mic to stop)`
            );
          }, 200);
        }

        if (typeof MediaRecorder !== 'undefined') {
          mediaRecorder = new MediaRecorder(stream);
          mediaRecorder.ondataavailable = (e) => {
            if (e.data && e.data.size > 0) audioChunks.push(e.data);
          };
          mediaRecorder.start(250);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Microphone access denied';
        setVoiceStatus(`Cannot access microphone: ${msg}`);
        return;
      }
    }

    if (!SpeechRec && !mediaRecorder) {
      setVoiceStatus('Voice input requires Chrome or Edge Web Speech API / MediaRecorder.');
      return;
    }

    type SpeechResultEvent = {
      results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal?: boolean }>;
    };
    interface SpeechRecognitionLike {
      lang: string;
      continuous: boolean;
      interimResults: boolean;
      maxAlternatives: number;
      onresult: (e: SpeechResultEvent) => void;
      onerror: (e: { error?: string }) => void;
      onend: () => void;
      start: () => void;
      stop: () => void;
    }
    let rec: SpeechRecognitionLike | null = null;

    let finished = false;
    let transcriptFromSpeech = '';

    const cleanupMedia = () => {
      if (levelTimer !== null) {
        clearInterval(levelTimer);
        levelTimer = null;
      }
      if (audioCtx) {
        void audioCtx.close().catch(() => {});
        audioCtx = null;
      }
      if (stream) {
        stream.getTracks().forEach((t) => t.stop());
        stream = null;
      }
    };

    const transcribeRecordedAudio = async (): Promise<string | null> => {
      if (!token || audioChunks.length === 0) return null;
      const blob = new Blob(audioChunks, { type: mediaRecorder?.mimeType || 'audio/webm' });
      if (blob.size < 800) return null;
      setVoiceStatus('Transcribing voice audio...');
      try {
        const headers: Record<string, string> = {
          Authorization: `Bearer ${token}`,
          'Content-Type': blob.type || 'audio/webm',
        };
        if (llmConfig.apiKey) {
          headers['x-llm-key'] = llmConfig.apiKey;
          headers['x-llm-provider'] = llmConfig.provider;
        }
        const resp = await fetch('/api/voice/transcribe', {
          method: 'POST',
          headers,
          body: blob,
        });
        if (!resp.ok) return null;
        const json = (await resp.json()) as { text?: string };
        return json.text?.trim() || null;
      } catch {
        return null;
      }
    };

    const finishSession = async (allowWhisperFallback: boolean, speechErrCode?: string) => {
      if (finished) return;
      finished = true;
      voiceStopRef.current = null;
      setListening(false);
      try {
        rec?.stop();
      } catch {
        // ignore
      }
      if (mediaRecorder && mediaRecorder.state !== 'inactive') {
        await new Promise<void>((resolve) => {
          mediaRecorder!.onstop = () => resolve();
          mediaRecorder!.stop();
        });
      }
      cleanupMedia();

      if (transcriptFromSpeech) {
        setVoiceStatus(null);
        setInput(transcriptFromSpeech);
        void sendMessage(transcriptFromSpeech);
        return;
      }

      if (allowWhisperFallback && peakLevel > 2) {
        const whisperText = await transcribeRecordedAudio();
        if (whisperText) {
          setVoiceStatus(null);
          setInput(whisperText);
          void sendMessage(whisperText);
          return;
        }
      }

      if (peakLevel <= 2) {
        setVoiceStatus(
          `No audio signal from "${micLabel}" — check if mic is muted or select the active mic in Windows Sound settings.`
        );
      } else if (speechErrCode === 'network') {
        setVoiceStatus('Web Speech network error and Whisper fallback unavailable.');
      } else {
        setVoiceStatus('No speech detected — try speaking a bit longer and click the mic icon to send.');
      }
    };

    voiceStopRef.current = () => {
      void finishSession(true);
    };

    setListening(true);
    setVoiceStatus(`Listening on ${micLabel}... speak now`);

    if (SpeechRec) {
      const instance = new SpeechRec() as SpeechRecognitionLike;
      rec = instance;
      instance.lang = 'en-IN';
      instance.continuous = true;
      instance.interimResults = true;
      instance.maxAlternatives = 1;

      instance.onresult = (event) => {
        let combined = '';
        let hasFinal = false;
        for (let i = 0; i < event.results.length; i++) {
          const r = event.results[i];
          combined += (r?.[0]?.transcript || '') + ' ';
          if (r?.isFinal) hasFinal = true;
        }
        const cleaned = combined.trim();
        if (!cleaned) return;
        transcriptFromSpeech = cleaned;
        setInput(cleaned);
        if (hasFinal) {
          void finishSession(false);
        }
      };

      instance.onerror = (event) => {
        const code = event?.error || 'unknown';
        if (code === 'not-allowed' || code === 'service-not-allowed') {
          transcriptFromSpeech = '';
          void finishSession(false, code);
          setVoiceStatus('Microphone permission blocked — allow Microphone in Chrome site settings.');
        } else if (code === 'no-speech' || code === 'network') {
          void finishSession(true, code);
        } else if (code !== 'aborted') {
          void finishSession(true, code);
        }
      };

      instance.onend = () => {
        if (!finished) {
          void finishSession(true);
        }
      };

      try {
        instance.start();
      } catch {
        // MediaRecorder + Whisper fallback still active
      }
    }
  };

  const handleResetChat = async () => {
    if (!token) return;
    await api.resetChat(token, 'default');
    setCart(await api.getCart(token));
    setMessages([
      {
        id: 'welcome-' + Date.now(),
        role: 'assistant',
        content: `Fresh session started for **${user?.city || 'Bengaluru'}** (${user?.diet || 'veg'} diet). What can I order for you?`,
      },
    ]);
  };

  const lastAssistant = [...messages].reverse().find((m) => m.role === 'assistant');

  return (
    <div className="flex h-screen flex-col bg-[#FAF7F2] text-stone-900">
      {/* Top Bar */}
      <header className="shrink-0 border-b border-stone-200 bg-white/90 px-4 py-2.5 backdrop-blur-xs lg:px-6">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-600 text-white shadow-xs">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="font-display text-lg font-bold tracking-tight text-stone-950">Twiggy Genie</h1>
                <span className="rounded-full bg-orange-100 px-2 py-0.5 font-mono text-[10px] font-semibold text-orange-700">
                  MCP v1
                </span>
              </div>
              <p className="text-[11px] text-stone-500">AI food ordering over Streamable HTTP MCP</p>
            </div>
          </div>

          {/* Nav Tabs */}
          <nav className="flex items-center gap-1 rounded-xl border border-stone-200 bg-stone-50 p-1 text-xs font-semibold">
            <button
              onClick={() => setTab('chat')}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
                tab === 'chat' ? 'bg-white text-orange-600 shadow-xs' : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" /> Genie Chat
            </button>
            <button
              onClick={() => setTab('explore')}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
                tab === 'explore' ? 'bg-white text-orange-600 shadow-xs' : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <Compass className="h-3.5 w-3.5" /> Explore Menu
            </button>
            <button
              onClick={() => setTab('mcp')}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
                tab === 'mcp' ? 'bg-white text-orange-600 shadow-xs' : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <PlugZap className="h-3.5 w-3.5" /> MCP &amp; Group
            </button>
          </nav>

          {cart && cart.item_count > 0 && (
            <button
              onClick={() => setTab('chat')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-orange-200 bg-orange-50 px-3 py-1.5 text-xs font-semibold text-orange-800 hover:bg-orange-100 transition"
              title="View Live Cart in Genie Chat"
            >
              <ShoppingBag className="h-3.5 w-3.5 text-orange-600" />
              <span>Cart ({cart.item_count})</span>
              <span className="font-mono">₹{cart.total}</span>
            </button>
          )}

          {/* Profile & Controls */}
          <div className="flex items-center gap-2">
            {user && (
              <button
                onClick={() => setAuthModalOpen(true)}
                className="flex items-center gap-2 rounded-xl border border-stone-200 bg-stone-50 px-3 py-1.5 text-left text-xs hover:border-orange-300 transition"
              >
                <MapPin className="h-3.5 w-3.5 text-orange-600" />
                <div>
                  <div className="font-semibold text-stone-900">
                    {user.name} • {user.city}
                  </div>
                  <div className="flex items-center gap-1 text-[10px] text-stone-500">
                    <ShieldCheck className="h-3 w-3 text-emerald-600" />
                    <span className="uppercase font-semibold text-emerald-700">{user.diet}</span>
                    {user.allergens.length > 0 && <span>• No {user.allergens.join(', ')}</span>}
                    <span>• ₹{user.budget}</span>
                  </div>
                </div>
              </button>
            )}

            <button
              onClick={() => setVoiceOutput((v) => !v)}
              title="Toggle Voice Readout (TTS)"
              className={`rounded-xl border p-2 transition ${
                voiceOutput
                  ? 'border-orange-300 bg-orange-50 text-orange-600'
                  : 'border-stone-200 bg-white text-stone-500 hover:text-stone-800'
              }`}
            >
              {voiceOutput ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
            </button>

            <button
              onClick={() => setAuthModalOpen(true)}
              title="Profile & Settings"
              className="rounded-xl border border-stone-200 bg-white p-2 text-stone-600 hover:bg-stone-50"
            >
              <Settings className="h-4 w-4" />
            </button>

            {user && (
              <button
                onClick={() => {
                  void firebaseLogout();
                  setStoredToken(null);
                  setToken(null);
                  setUser(null);
                  setAuthModalOpen(true);
                }}
                title="Log out"
                className="rounded-xl border border-stone-200 bg-white p-2 text-stone-500 hover:text-red-600"
              >
                <LogOut className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto flex w-full max-w-7xl flex-1 overflow-hidden p-4 lg:p-5">
        {tab === 'chat' && (
          <div className="grid h-full w-full grid-cols-1 gap-4 lg:grid-cols-12 overflow-hidden">
            {/* Chat Column */}
            <section className="flex h-full flex-col rounded-2xl border border-stone-200 bg-white shadow-xs lg:col-span-7 xl:col-span-8 overflow-hidden">
              {/* Contextual Suggestions Bar (G2 + Bonus) */}
              <div className="flex items-center justify-between gap-2 border-b border-stone-100 bg-stone-50/70 px-4 py-2">
                <div className="flex items-center gap-2 overflow-x-auto py-0.5">
                  {suggestions && (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white border border-stone-200 px-2.5 py-1 text-[11px] font-medium text-stone-600">
                      <CloudSun className="h-3.5 w-3.5 text-orange-500" />
                      {suggestions.time_of_day} • {suggestions.weather_context}
                    </span>
                  )}
                  {suggestions?.prompts.slice(0, 3).map((p, idx) => (
                    <button
                      key={idx}
                      onClick={() => void sendMessage(p)}
                      className="shrink-0 rounded-full border border-orange-200 bg-orange-50/70 px-3 py-1 text-[11px] font-medium text-orange-800 hover:bg-orange-100 transition"
                    >
                      {p}
                    </button>
                  ))}
                  <button
                    onClick={() => void sendMessage('Order something spicy under 300 in 30 mins')}
                    className="shrink-0 rounded-full border border-stone-200 bg-white px-3 py-1 text-[11px] font-medium text-stone-700 hover:bg-stone-100"
                  >
                    Spicy &lt;₹300 • 30m
                  </button>
                </div>
                <button
                  onClick={() => void handleResetChat()}
                  title="Reset chat & cart"
                  className="shrink-0 inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-stone-500 hover:bg-stone-200/60"
                >
                  <RotateCcw className="h-3 w-3" /> New
                </button>
              </div>

              {/* Message Feed */}
              <div className="flex-1 space-y-4 overflow-y-auto p-4">
                {messages.map((m) => (
                  <div key={m.id} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                    <div
                      className={`max-w-[88%] rounded-2xl px-4 py-3 text-sm ${
                        m.role === 'user'
                          ? 'bg-stone-900 text-white'
                          : 'border border-stone-200 bg-[#FAF7F2]/60 text-stone-800'
                      }`}
                    >
                      {m.role === 'assistant' && (
                        <ToolTraceList
                          traces={m.tool_calls ?? []}
                          pendingTool={m.streaming ? pendingTool : null}
                        />
                      )}
                      <div className="space-y-1 text-[13.5px]">
                        {m.content ? (
                          renderFormattedText(m.content)
                        ) : (
                          <span className="text-xs text-stone-400 animate-pulse">Thinking &amp; calling MCP tools...</span>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
                <div ref={chatEndRef} />
              </div>

              {/* Quick Confirm Action Bar when preview is awaiting "yes" */}
              {lastAssistant?.awaiting_confirmation && !sending && (
                <div className="flex items-center justify-between gap-2 border-t border-orange-100 bg-orange-50/70 px-4 py-2.5">
                  <span className="text-xs font-medium text-orange-900">
                    {lastAssistant.awaiting_high_value_reconfirmation
                      ? 'High-value order (>₹2,000) requires final confirmation:'
                      : 'Ready to place this order?'}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => void sendMessage('cancel')}
                      className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50"
                    >
                      Cancel
                    </button>
                    <button
                      onClick={() => void sendMessage('yes')}
                      className="inline-flex items-center gap-1 rounded-lg bg-orange-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-orange-700 shadow-xs"
                    >
                      <Check className="h-3.5 w-3.5" />
                      {lastAssistant.awaiting_high_value_reconfirmation ? 'Yes, Final Confirm' : 'Yes, Confirm'}
                    </button>
                  </div>
                </div>
              )}

              {voiceStatus && (
                <div className="flex items-center justify-between border-t border-stone-200 bg-stone-50 px-4 py-1.5 text-xs text-stone-700">
                  <span>{voiceStatus}</span>
                  <button
                    type="button"
                    onClick={() => setVoiceStatus(null)}
                    className="text-stone-400 hover:text-stone-700 font-semibold"
                  >
                    Dismiss
                  </button>
                </div>
              )}

              {/* Composer */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void sendMessage();
                }}
                className="flex items-center gap-2 border-t border-stone-200 bg-white p-3"
              >
                <button
                  type="button"
                  onClick={toggleVoiceInput}
                  title="Voice ordering (Speech-to-Text)"
                  className={`rounded-xl border p-2.5 transition ${
                    listening
                      ? 'border-red-400 bg-red-50 text-red-600 animate-pulse'
                      : 'border-stone-200 bg-stone-50 text-stone-600 hover:bg-stone-100'
                  }`}
                >
                  {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                </button>
                <input
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder='Try: "spicy under 300 in 30 min", "make it two", or "do plate biryani bhejo"'
                  className="flex-1 rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2.5 text-sm focus:border-orange-500 focus:bg-white focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={!input.trim() || sending || !token}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-orange-700 disabled:opacity-40 transition"
                >
                  <Send className="h-4 w-4" />
                  <span className="hidden sm:inline">Send</span>
                </button>
              </form>
            </section>

            {/* Right Live Cart & Order Tracker */}
            <aside className="h-full lg:col-span-5 xl:col-span-4 overflow-hidden">
              <CartAndOrdersPanel
                cart={cart}
                orders={orders}
                onSetQty={async (dishId, qty) => {
                  if (!token) return;
                  const res = await api.setCartQuantity(token, dishId, qty);
                  setCart(res.cart);
                }}
                onClearCart={async () => {
                  if (!token) return;
                  const res = await api.clearCart(token);
                  setCart(res.cart);
                }}
                onQuickConfirm={() => {
                  if (lastAssistant?.awaiting_confirmation) {
                    void sendMessage('yes');
                  } else {
                    void sendMessage('Preview my current cart so I can confirm and place the order');
                  }
                }}
                onCancelOrder={async (orderId) => {
                  if (!token) return;
                  const res = await api.cancelOrder(token, orderId);
                  setOrders((prev) => [res.order, ...prev.filter((o) => o.id !== res.order.id)]);
                }}
              />
            </aside>
          </div>
        )}

        {tab === 'explore' && token && user && (
          <div className="h-full w-full overflow-hidden">
            <ExploreMenuTab
              token={token}
              user={user}
              onOpenCart={() => setTab('chat')}
              onAddDish={async (dishId) => {
                try {
                  const res = await api.addToCart(token, dishId, 1, false);
                  setCart(res.cart);
                  return true;
                } catch (err) {
                  alert(err instanceof Error ? err.message : 'Cannot add dish');
                  return false;
                }
              }}
            />
          </div>
        )}

        {tab === 'mcp' && token && user && (
          <div className="h-full w-full overflow-hidden">
            <McpAndGroupTab
              token={token}
              user={user}
              onGroupImported={() => {
                void api.getCart(token).then(setCart);
              }}
            />
          </div>
        )}
      </main>

      <AuthModal
        open={authModalOpen}
        user={user}
        token={token}
        onClose={() => setAuthModalOpen(false)}
        onAuthSuccess={(u, t) => {
          setStoredToken(t);
          setToken(t);
          setUser(u);
          void refreshWorkspace(t);
        }}
        onProfileUpdated={(u) => {
          setUser(u);
          if (token) void refreshWorkspace(token);
        }}
        llmConfig={llmConfig}
        onSaveLlmConfig={setLlmConfig}
      />
    </div>
  );
}

export default App;
