import {
  Box,
  Check,
  CheckCheck,
  CloudSun,
  LayoutGrid,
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
import { MotionConfig, motion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import { api, getStoredToken, setStoredToken } from './api';
import { firebaseLogout } from './firebase';
import { AuthModal } from './components/AuthModal';
import { GenieMascotAvatar, UserGenderAvatar } from './components/Avatars';
import { CartAndOrdersPanel } from './components/CartAndOrdersPanel';
import { DiscoverTab } from './components/DiscoverTab';
import { GroupJoinView } from './components/GroupJoinView';
import { McpAndGroupTab } from './components/McpAndGroupTab';
import { SketchfabShowcase } from './components/SketchfabShowcase';
import { ToolTraceList } from './components/ToolTraceList';
import { VismeCravingWizard } from './components/VismeCravingWizard';
import type { CartView, ChatMessage, OrderRecord, SuggestionsData, ToolTraceItem, UserProfile } from './types';

function formatBubbleTime(id: string): string {
  const parts = id.split('-');
  const ms = Number(parts[1]);
  const d = Number.isFinite(ms) && ms > 1e12 ? new Date(ms) : new Date();
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function renderInlineMarkdown(line: string) {
  const parts = line.split(/(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g);
  return parts.map((part, j) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return <strong key={j} className="font-semibold text-[#F3BF4C]">{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return <span key={j} className="text-[#CFC9D8]">{part.slice(1, -1)}</span>;
    }
    if (part.startsWith('`') && part.endsWith('`')) {
      return <code key={j} className="rounded bg-[#1E1A22] px-1.5 py-0.5 font-mono text-[11px] text-[#F3BF4C]">{part.slice(1, -1)}</code>;
    }
    return <span key={j}>{part}</span>;
  });
}

function renderFormattedText(text: string) {
  const lines = text.split('\n');
  const nodes: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    // Parse Markdown table blocks cleanly if an LLM emits them
    if (trimmed.startsWith('|') && trimmed.endsWith('|')) {
      const tableLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('|') && lines[i].trim().endsWith('|')) {
        tableLines.push(lines[i].trim());
        i++;
      }
      const rows = tableLines
        .filter((l) => !/^\|[\s:-]+(\|[\s:-]+)*\|$/.test(l))
        .map((l) => l.slice(1, -1).split('|').map((c) => c.trim()));
      if (rows.length > 0) {
        const [header, ...body] = rows;
        nodes.push(
          <div key={`tbl-${i}`} className="my-2 overflow-x-auto rounded-xl border border-white/10 bg-[#1B1721]">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-white/10 bg-[#24202B] text-[11px] uppercase tracking-wider text-[#F3BF4C]">
                <tr>
                  {header.map((h, idx) => (
                    <th key={idx} className="px-3 py-2 font-semibold">{renderInlineMarkdown(h)}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5 text-[#E8E3F0]">
                {body.map((r, rIdx) => (
                  <tr key={rIdx}>
                    {r.map((cell, cIdx) => (
                      <td key={cIdx} className="px-3 py-2">{renderInlineMarkdown(cell)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
        continue;
      }
    }

    if (trimmed === '') {
      nodes.push(<div key={`sp-${i}`} className="h-1.5" />);
    } else if (/^[-•*]\s+/.test(trimmed)) {
      nodes.push(
        <div key={`li-${i}`} className="flex items-start gap-2 pl-1 leading-relaxed">
          <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#F3BF4C]" />
          <span>{renderInlineMarkdown(trimmed.replace(/^[-•*]\s+/, ''))}</span>
        </div>
      );
    } else {
      nodes.push(
        <p key={`p-${i}`} className="leading-relaxed">
          {renderInlineMarkdown(line)}
        </p>
      );
    }
    i++;
  }

  return nodes;
}

export function App() {
  const groupParam = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('group') : null;
  if (groupParam) {
    return <GroupJoinView groupId={groupParam} />;
  }

  const [token, setToken] = useState<string | null>(() => getStoredToken());
  const [user, setUser] = useState<UserProfile | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [tab, setTab] = useState<'discover' | 'chat' | 'studio3d' | 'mcp'>('discover');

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
  const [voiceLang, setVoiceLang] = useState<'en-IN' | 'hi-IN'>('en-IN');
  const [avatarGender, setAvatarGender] = useState<'male' | 'female'>(() => {
    if (typeof window !== 'undefined') {
      const saved = window.localStorage.getItem('twiggy_avatar_gender');
      if (saved === 'female' || saved === 'male') return saved;
    }
    return 'male';
  });
  const [listening, setListening] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState<string | null>(null);
  const [llmConfig, setLlmConfig] = useState({ provider: 'gemini', apiKey: '', model: '' });

  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const voiceStopRef = useRef<(() => void) | null>(null);
  const voiceAbortRef = useRef<(() => void) | null>(null);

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
      if (window.localStorage.getItem('twiggy_logged_out') === '1') {
        setAuthModalOpen(true);
        return;
      }
      // Auto-login demo user for instant zero-friction preview on fresh/incognito visit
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
    utter.lang = /[\u0900-\u097F]/.test(clean) ? 'hi-IN' : 'en-IN';
    window.speechSynthesis.speak(utter);
  };

  const sendMessage = async (textOverride?: string) => {
    const msg = (textOverride ?? input).trim();
    if (!msg || !token || sending) return;
    if (!textOverride) {
      // If mic is still listening when user clicks Send, turn it off without double-sending
      voiceAbortRef.current?.();
      setVoiceStatus(null);
      setInput('');
    }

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

    const finishSession = async (
      allowWhisperFallback: boolean,
      speechErrCode?: string,
      cancelSend = false
    ) => {
      if (finished) return;
      finished = true;
      voiceStopRef.current = null;
      voiceAbortRef.current = null;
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

      if (cancelSend) {
        return;
      }

      if (transcriptFromSpeech) {
        setInput(transcriptFromSpeech);
        setVoiceStatus(`Heard: "${transcriptFromSpeech}" — click Send when ready`);
        return;
      }

      if (allowWhisperFallback && peakLevel > 2) {
        const whisperText = await transcribeRecordedAudio();
        if (whisperText) {
          setInput(whisperText);
          setVoiceStatus(`Heard: "${whisperText}" — click Send when ready`);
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
        setVoiceStatus('Mic stopped — click Send to submit or tap mic again.');
      }
    };

    voiceStopRef.current = () => {
      void finishSession(true);
    };
    voiceAbortRef.current = () => {
      void finishSession(false, undefined, true);
    };

    setListening(true);
    setVoiceStatus(`Listening (${voiceLang === 'hi-IN' ? 'हिन्दी' : 'English'}) on ${micLabel}... click Send to submit`);

    if (SpeechRec) {
      const instance = new SpeechRec() as SpeechRecognitionLike;
      rec = instance;
      instance.lang = voiceLang;
      instance.continuous = true;
      instance.interimResults = true;
      instance.maxAlternatives = 1;

      instance.onresult = (event) => {
        let combined = '';
        for (let i = 0; i < event.results.length; i++) {
          const r = event.results[i];
          combined += (r?.[0]?.transcript || '') + ' ';
        }
        const cleaned = combined.trim();
        if (!cleaned) return;
        transcriptFromSpeech = cleaned;
        setInput(cleaned);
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

  const navItems: Array<{ id: 'discover' | 'chat' | 'studio3d' | 'mcp'; label: string; icon: typeof Sparkles }> = [
    { id: 'discover', label: 'Discover', icon: LayoutGrid },
    { id: 'chat', label: 'Genie Chat', icon: Sparkles },
    { id: 'studio3d', label: '3D Studio', icon: Box },
    { id: 'mcp', label: 'MCP & Group', icon: PlugZap },
  ];

  return (
    <MotionConfig reducedMotion="user">
      <div className="relative flex h-screen flex-col bg-[#141118] text-[#F5F3F9] overflow-hidden">
        {/* Top Bar — Full-Width Rounded Bottom Gold-Rimmed Navbar */}
        <header className="neu-navbar relative z-20 shrink-0 px-4 py-2.5 lg:px-6">
          <div className="flex w-full items-center justify-between gap-3 flex-nowrap">
            {/* Left: Twiggy Genie Mascot & Title */}
            <div className="flex items-center gap-2.5 shrink-0">
              <img src="/genie-logo.png" alt="Twiggy Genie" className="h-10 w-10 shrink-0 object-contain drop-shadow-[0_0_12px_rgba(243,191,76,0.3)]" />
              <div className="whitespace-nowrap">
                <div className="flex items-center gap-2">
                  <h1 className="font-display text-base lg:text-lg font-bold tracking-tight text-[#F8F5FC]">Twiggy Genie</h1>
                  <span className="rounded-full border border-[#8B6CFF]/40 bg-[#6D4AFF]/25 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#C9B8FF]">
                    MCP v1
                  </span>
                </div>
                <p className="hidden xl:block text-[11px] text-[#A8A0B5]">AI Food Ordering over Streamable HTTP MCP</p>
              </div>
            </div>

            {/* Center: Navigation Tabs */}
            <div className="flex flex-1 justify-center min-w-0">
              <nav className="neu-inset flex items-center gap-1 rounded-2xl p-1 text-xs font-semibold overflow-x-auto whitespace-nowrap">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const active = tab === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => setTab(item.id)}
                      className={`relative flex shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-1.5 transition ${
                        active ? 'text-white' : 'text-[#B6B0BF] hover:text-[#F4F1F8]'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="activeNavTab"
                          transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                          className="neu-cta-purple absolute inset-0 rounded-xl"
                        />
                      )}
                      <Icon className={`relative z-10 h-3.5 w-3.5 ${active ? 'text-white' : ''}`} />
                      <span className="relative z-10">{item.label}</span>
                    </button>
                  );
                })}
              </nav>
            </div>

            {/* Right: Cart + Account + Sound + Settings + Logout in ONE single line */}
            <div className="flex items-center gap-2 shrink-0 flex-nowrap">
              {cart && cart.item_count > 0 && (
                <motion.button
                  whileTap={{ scale: 0.97 }}
                  onClick={() => setTab('chat')}
                  className="neu-button hidden sm:inline-flex shrink-0 items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-semibold text-[#F3BF4C] whitespace-nowrap"
                  title="View Live Cart in Genie Chat"
                >
                  <ShoppingBag className="h-3.5 w-3.5" />
                  <span>({cart.item_count})</span>
                  <span className="font-mono text-[#F8F5FC]">₹{cart.total}</span>
                </motion.button>
              )}

              {user && (
                <button
                  onClick={() => setAuthModalOpen(true)}
                  className="neu-button flex shrink-0 items-center gap-2 rounded-xl px-2.5 py-1 text-left text-xs whitespace-nowrap"
                >
                  <UserGenderAvatar gender={avatarGender} className="h-7 w-7" />
                  <div className="max-w-[165px] truncate">
                    <div className="truncate font-semibold text-[#F4F1F8]">
                      {user.name} • {user.city}
                    </div>
                    <div className="flex items-center gap-1 text-[10px] text-[#B6B0BF]">
                      <ShieldCheck className="h-3 w-3 shrink-0 text-emerald-400" />
                      <span className="uppercase font-semibold text-emerald-400">{user.diet}</span>
                      <span>• ₹{user.budget}</span>
                    </div>
                  </div>
                </button>
              )}

              <button
                onClick={() => setVoiceOutput((v) => !v)}
                title="Toggle Voice Readout (TTS)"
                className={`neu-button shrink-0 rounded-xl p-2 ${
                  voiceOutput ? 'text-[#F3BF4C]' : 'text-[#B6B0BF] hover:text-[#F4F1F8]'
                }`}
              >
                {voiceOutput ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
              </button>

              <button
                onClick={() => setAuthModalOpen(true)}
                title="Profile & Settings"
                className="neu-button shrink-0 rounded-xl p-2 text-[#B6B0BF] hover:text-[#F3BF4C]"
              >
                <Settings className="h-4 w-4" />
              </button>

              {user && (
                <button
                  onClick={() => {
                    void firebaseLogout();
                    window.localStorage.setItem('twiggy_logged_out', '1');
                    setStoredToken(null);
                    setToken(null);
                    setUser(null);
                    setCart(null);
                    setOrders([]);
                    setMessages([
                      {
                        id: 'welcome',
                        role: 'assistant',
                        content:
                          'Namaste! I am **Genie**, your Twiggy MCP assistant. Tell me what you are craving (English or Hinglish), and I will safely filter by your diet & allergens, verify ETA, and always confirm before placing your order.',
                      },
                    ]);
                    setAuthModalOpen(true);
                  }}
                  title="Log out"
                  className="neu-button shrink-0 rounded-xl p-2 text-[#B6B0BF] hover:text-red-400"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
        </header>

        {/* Main Content */}
        <main className="relative z-10 mx-auto flex w-full max-w-7xl flex-1 flex-col overflow-hidden p-4 lg:p-5">
          {tab === 'discover' && (
            token && user ? (
              <div className="h-full w-full overflow-hidden">
                <DiscoverTab
                  token={token}
                  user={user}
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
                  onAskGenie={(prompt) => {
                    setTab('chat');
                    void sendMessage(prompt);
                  }}
                />
              </div>
            ) : (
              <div className="flex h-full w-full items-center justify-center">
                <div className="neu-surface max-w-md rounded-3xl p-8 text-center">
                  <img src="/genie-logo.png" alt="Twiggy Genie" className="mx-auto h-16 w-16 object-contain" />
                  <h2 className="mt-4 font-display text-xl font-bold text-[#F8F5FC]">Discover Safe Dishes</h2>
                  <p className="mt-2 text-sm text-[#B6B0BF]">
                    Sign in to explore spotlight dishes and restaurants filtered for your diet, allergens, and city.
                  </p>
                  <button
                    onClick={() => setAuthModalOpen(true)}
                    className="neu-cta-purple mt-5 rounded-xl px-6 py-2.5 text-sm font-semibold text-white"
                  >
                    Sign In to Discover
                  </button>
                </div>
              </div>
            )
          )}

          {tab === 'chat' && (
            <div className="grid flex-1 min-h-0 w-full grid-cols-1 gap-5 lg:grid-cols-12 overflow-hidden">
              {/* Chat Column — Charcoal & Gold Neumorphic */}
              <section className="neu-surface flex h-full flex-col rounded-3xl lg:col-span-7 xl:col-span-8 overflow-hidden">
                {/* Chat Header */}
                <div className="flex items-center justify-between gap-3 border-b border-white/8 bg-[#242029] px-5 py-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <GenieMascotAvatar className="h-11 w-11" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <h2 className="font-display text-base font-bold text-[#F8F5FC] truncate">
                          Twiggy Genie
                        </h2>
                        <span className="hidden sm:inline-flex rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
                          {user?.diet?.toUpperCase() || 'VEG'} Safe
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 text-xs text-[#B6B0BF]">
                        <span className={`h-2 w-2 rounded-full ${sending ? 'bg-[#F3BF4C] animate-ping' : 'bg-emerald-400'}`} />
                        <span>{sending ? 'Thinking...' : 'Online'}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {/* Read-only Gender Avatar Badge (set via Sign Up / Profile) */}
                    <div
                      title="Profile gender (change in Sign Up or Safety Profile)"
                      className="neu-button inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-[11px] font-semibold text-[#E8E3F0]"
                    >
                      <UserGenderAvatar gender={avatarGender} className="h-5 w-5" />
                      <span>{avatarGender === 'male' ? 'Male' : 'Female'}</span>
                    </div>

                    <button
                      onClick={() => void handleResetChat()}
                      title="Reset chat & cart"
                      className="neu-button inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-semibold text-[#E8E3F0] hover:text-[#F3BF4C]"
                    >
                      <RotateCcw className="h-3.5 w-3.5" /> New Chat
                    </button>
                  </div>
                </div>

                {/* Suggestion Bar directly below Chat Header */}
                <div className="flex items-center gap-2 border-b border-white/8 bg-[#201C25] px-4 py-2 overflow-x-auto">
                  <VismeCravingWizard
                    defaultBudget={user?.budget || 500}
                    onSubmitPrompt={(p) => void sendMessage(p)}
                  />
                  {suggestions && (
                    <span className="neu-button inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium text-[#D6D0DF]">
                      <CloudSun className="h-3.5 w-3.5 text-[#F3BF4C]" />
                      {suggestions.time_of_day} • {suggestions.weather_context}
                    </span>
                  )}
                  {suggestions?.prompts.slice(0, 3).map((p, idx) => (
                    <button
                      key={idx}
                      onClick={() => void sendMessage(p)}
                      className="neu-button shrink-0 rounded-full px-3 py-1 text-[11px] font-semibold text-[#F4F1F8] hover:text-[#F3BF4C]"
                    >
                      {p}
                    </button>
                  ))}
                  <button
                    onClick={() => void sendMessage('Order something spicy under 300 in 30 mins')}
                    className="neu-button shrink-0 rounded-full px-3 py-1 text-[11px] font-medium text-[#D6D0DF] hover:text-[#F3BF4C]"
                  >
                    Spicy &lt;₹300 • 30m
                  </button>
                </div>

                {/* Message Feed */}
                <div className="flex-1 space-y-4 overflow-y-auto bg-[#1C1821] p-4 lg:p-5">
                  <div className="flex items-center gap-3 px-2">
                    <div className="gold-divider-line flex-1" />
                    <span className="neu-button rounded-full border border-[#F3BF4C]/35 px-3.5 py-1 text-[11px] font-semibold text-[#F4F1F8]">
                      Today
                    </span>
                    <div className="gold-divider-line flex-1" />
                  </div>

                  {messages.map((m) => {
                    const isUser = m.role === 'user';
                    return (
                      <motion.div
                        key={m.id}
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.2 }}
                        className={`flex items-end gap-2.5 ${isUser ? 'justify-end' : 'justify-start'}`}
                      >
                        {!isUser && <GenieMascotAvatar className="h-9 w-9 mb-0.5" />}

                        <div
                          className={`max-w-[80%] rounded-2xl px-4 py-3 text-sm ${
                            isUser
                              ? 'neu-bubble-user rounded-br-xs'
                              : 'neu-bubble-assistant rounded-bl-xs'
                          }`}
                        >
                          {!isUser && (
                            <ToolTraceList
                              traces={m.tool_calls ?? []}
                              pendingTool={m.streaming ? pendingTool : null}
                            />
                          )}
                          <div className="space-y-1 text-[13.5px]">
                            {m.content ? (
                              renderFormattedText(m.content)
                            ) : (
                              <span className="text-xs text-[#F3BF4C] animate-pulse font-mono">
                                Thinking &amp; calling MCP tools...
                              </span>
                            )}
                          </div>
                          <div className={`mt-1.5 flex items-center gap-1 text-[10px] ${isUser ? 'justify-end text-white/80' : 'justify-end text-[#A39CB0]'}`}>
                            <span>{formatBubbleTime(m.id)}</span>
                            {isUser && <CheckCheck className="h-3 w-3 text-[#F3BF4C]" />}
                          </div>
                        </div>

                        {isUser && <UserGenderAvatar gender={avatarGender} className="h-9 w-9 mb-0.5" />}
                      </motion.div>
                    );
                  })}
                  <div ref={chatEndRef} />
                </div>

                {/* Quick Confirm Action Bar when preview is awaiting "yes" */}
                {lastAssistant?.awaiting_confirmation && !sending && (
                  <motion.div
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="flex items-center justify-between gap-2 border-t border-[#F3BF4C]/30 bg-[#322C38] px-4 py-2.5"
                  >
                    <span className="text-xs font-semibold text-[#F3BF4C]">
                      {lastAssistant.awaiting_high_value_reconfirmation
                        ? 'High-value order (>₹2,000) requires final confirmation:'
                        : 'Ready to place this order?'}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => void sendMessage('cancel')}
                        className="neu-button rounded-xl px-3 py-1.5 text-xs font-semibold text-[#E8E3F0]"
                      >
                        Cancel
                      </button>
                      <button
                        onClick={() => void sendMessage('yes')}
                        className="neu-cta-purple inline-flex items-center gap-1 rounded-xl px-3.5 py-1.5 text-xs font-semibold"
                      >
                        <Check className="h-3.5 w-3.5" />
                        {lastAssistant.awaiting_high_value_reconfirmation ? 'Yes, Final Confirm' : 'Yes, Confirm'}
                      </button>
                    </div>
                  </motion.div>
                )}

                {voiceStatus && (
                  <div className="flex items-center justify-between border-t border-white/8 bg-[#28242D] px-4 py-1.5 text-xs text-[#D6D0DF]">
                    <span>{voiceStatus}</span>
                    <button
                      type="button"
                      onClick={() => setVoiceStatus(null)}
                      className="text-[#F3BF4C] hover:underline font-semibold"
                    >
                      Dismiss
                    </button>
                  </div>
                )}

                {/* Charcoal & Gold Neumorphic Composer */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void sendMessage();
                  }}
                  className="flex items-center gap-2.5 border-t border-white/8 bg-[#211D26] px-4 py-3"
                >
                  <button
                    type="button"
                    onClick={() => setVoiceLang((l) => (l === 'en-IN' ? 'hi-IN' : 'en-IN'))}
                    disabled={listening}
                    title="Switch voice recognition language (English / हिन्दी)"
                    className="neu-button rounded-full px-3 py-2 font-mono text-[11px] font-bold text-[#F4F1F8] disabled:opacity-40"
                  >
                    {voiceLang === 'hi-IN' ? 'हिं' : 'EN'}
                  </button>
                  <button
                    type="button"
                    onClick={toggleVoiceInput}
                    title={`Voice ordering (${voiceLang === 'hi-IN' ? 'हिन्दी' : 'English'})`}
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition ${
                      listening
                        ? 'bg-red-500 text-white animate-pulse shadow-[0_0_16px_rgba(239,68,68,0.55)]'
                        : 'neu-cta-purple hover:brightness-110'
                    }`}
                  >
                    {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                  </button>
                  <input
                    type="text"
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    placeholder='Type a message... (e.g. "spicy under 300 in 30 min" or "दो प्लेट बिरयानी")'
                    className="visme-input flex-1 rounded-full px-4 py-2.5 text-sm"
                  />
                  <button
                    type="submit"
                    disabled={!input.trim() || sending || !token}
                    title="Send message"
                    className="neu-cta-purple flex h-10 w-10 shrink-0 items-center justify-center rounded-full hover:brightness-110 disabled:opacity-40 transition"
                  >
                    <Send className="h-4 w-4" />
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

          {tab === 'studio3d' && (
            <div className="h-full w-full overflow-hidden">
              <SketchfabShowcase
                onOrderViaGenie={(prompt) => {
                  setTab('chat');
                  void sendMessage(prompt);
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
          avatarGender={avatarGender}
          onChangeAvatarGender={(g) => {
            setAvatarGender(g);
            window.localStorage.setItem('twiggy_avatar_gender', g);
          }}
          onClose={() => setAuthModalOpen(false)}
          onAuthSuccess={(u, t) => {
            window.localStorage.removeItem('twiggy_logged_out');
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
    </MotionConfig>
  );
}

export default App;
