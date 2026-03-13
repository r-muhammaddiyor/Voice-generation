import { useEffect, useRef, useState } from 'react';
import { Mic, Square, Send, Trash2, Play, Pause } from 'lucide-react';

const VISUALIZER_BARS = 28;
const WAVEFORM_BARS = 22;
const STORAGE_KEY = 'voice-telegram-ui-messages';

function buildWaveform() {
  return Array.from({ length: WAVEFORM_BARS }, () => 6 + Math.round(Math.random() * 14));
}

function parseAiResponse(raw) {
  if (!raw) {
    return { type: 'text', text: 'I could not generate a response.' };
  }

  try {
    const parsed = JSON.parse(raw);
    if (typeof parsed === 'string') {
      return { type: 'text', text: parsed };
    }
    if (parsed && typeof parsed === 'object') {
      const candidate =
        parsed.reply ??
        parsed.message ??
        parsed.text ??
        parsed.result ??
        parsed.output ??
        parsed.response;

      if (typeof candidate === 'string') {
        try {
          const nested = JSON.parse(candidate);
          if (nested && typeof nested === 'object') {
            return { type: 'json', jsonText: JSON.stringify(nested, null, 2) };
          }
        } catch {
          // Ignore nested parse errors; fall through to text
        }
        return { type: 'text', text: candidate };
      }

      return { type: 'json', jsonText: JSON.stringify(parsed, null, 2) };
    }
  } catch {
    return { type: 'text', text: raw };
  }

  return { type: 'text', text: raw };
}

function blobToDataURL(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Failed to read audio'));
    reader.readAsDataURL(blob);
  });
}

export default function VoiceTelegramUI() {
  const [recording, setRecording] = useState(false);
  const [audioBlob, setAudioBlob] = useState(null);
  const [audioUrl, setAudioUrl] = useState(null);
  const [previewWaveform, setPreviewWaveform] = useState([]);
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(false);
  const [isTyping, setIsTyping] = useState(false);
  const [playingId, setPlayingId] = useState(null);
  const [copiedId, setCopiedId] = useState(null);
  const [error, setError] = useState('');

  const mediaRecorderRef = useRef(null);
  const audioChunksRef = useRef([]);
  const streamRef = useRef(null);
  const audioContextRef = useRef(null);
  const animationRef = useRef(null);
  const barsRef = useRef([]);
  const activeAudioRef = useRef(null);
  const activeAudioIdRef = useRef(null);
  const chatEndRef = useRef(null);
  const idRef = useRef(1);
  const copyTimerRef = useRef(null);

  const nextId = () => idRef.current++;

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, isTyping]);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        setMessages(parsed);
        const maxId = parsed.reduce((acc, msg) => {
          const value = typeof msg.id === 'number' ? msg.id : acc;
          return Math.max(acc, value);
        }, 0);
        idRef.current = maxId + 1;
      }
    } catch {
      // Ignore localStorage parsing errors
    }
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(messages));
    } catch {
      // Ignore localStorage write errors
    }
  }, [messages]);

  useEffect(() => {
    return () => {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.onstop = null;
        mediaRecorderRef.current.stop();
      }
      stopVisualizer();
      stopStreamTracks();
      if (activeAudioRef.current) {
        activeAudioRef.current.pause();
      }
      if (copyTimerRef.current) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  async function startRecording() {
    if (recording || audioUrl || loading) return;
    setError('');

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const recorder = new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;
      audioChunksRef.current = [];

      recorder.ondataavailable = (e) => {
        audioChunksRef.current.push(e.data);
      };

      recorder.onstop = () => {
        const blob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        const url = URL.createObjectURL(blob);

        setAudioBlob(blob);
        setAudioUrl(url);
        setPreviewWaveform(buildWaveform());
        stopVisualizer();
        stopStreamTracks();
      };

      recorder.start();
      setRecording(true);
      startVisualizer(stream);
    } catch (err) {
      setError('Microphone access is blocked. Please enable it and try again.');
    }
  }

  function stopRecording() {
    if (!mediaRecorderRef.current || mediaRecorderRef.current.state === 'inactive') return;
    mediaRecorderRef.current.stop();
    setRecording(false);
  }

  function stopStreamTracks() {
    if (!streamRef.current) return;
    streamRef.current.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  }

  function deleteAudio() {
    if (audioUrl) URL.revokeObjectURL(audioUrl);
    setAudioBlob(null);
    setAudioUrl(null);
    setPreviewWaveform([]);
    if (activeAudioIdRef.current === 'preview' && activeAudioRef.current) {
      activeAudioRef.current.pause();
      activeAudioRef.current = null;
      activeAudioIdRef.current = null;
      setPlayingId(null);
    }
  }

  async function sendAudio() {
    if (!audioBlob || loading) return;

    if (activeAudioIdRef.current === 'preview' && activeAudioRef.current) {
      activeAudioRef.current.pause();
      activeAudioRef.current = null;
      activeAudioIdRef.current = null;
      setPlayingId(null);
    }

    setLoading(true);
    setError('');

    const localWaveform = previewWaveform;

    try {
      const formData = new FormData();
      formData.append('file', audioBlob);
      formData.append('language', 'uz');

      const sttRes = await fetch('https://uzbekvoice.ai/api/v1/stt', {
        method: 'POST',
        headers: {
          Authorization:
            'fe2275ab-d408-48b4-a958-07fd07af6a58:9c7a4fa3-9e29-45e9-bcd5-190b24006c52',
        },
        body: formData,
      });

      const sttData = await sttRes.json();
      let text = sttData.result?.conversation_text || sttData.text || 'Matn topilmadi';
      text = text.replace(/Speaker \d+:\s*/g, '');

      const audioData = await blobToDataURL(audioBlob);

      setMessages((prev) => [
        ...prev,
        {
          id: nextId(),
          type: 'user',
          audioData,
          waveform: localWaveform,
          createdAt: Date.now(),
        },
      ]);

      setAudioBlob(null);
      setAudioUrl(null);
      setPreviewWaveform([]);

      setIsTyping(true);

      const aiRes = await fetch('https://ai-backend-muhammaddiyor.onrender.com/ai', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          message: text,
        }),
      });

      const raw = await aiRes.text();
      const parsed = parseAiResponse(raw);

      if (parsed.type === 'json') {
        setMessages((prev) => [
          ...prev,
          { id: nextId(), type: 'ai', jsonText: parsed.jsonText, createdAt: Date.now() },
        ]);
      } else {
        setMessages((prev) => [
          ...prev,
          { id: nextId(), type: 'ai', text: parsed.text, createdAt: Date.now() },
        ]);
      }
    } catch (err) {
      setError('Something went wrong while sending the audio.');
    } finally {
      setIsTyping(false);
      setLoading(false);
    }
  }

  function startVisualizer(stream) {
    if (audioContextRef.current) {
      audioContextRef.current.close();
    }

    const audioContext = new AudioContext();
    const analyser = audioContext.createAnalyser();
    const source = audioContext.createMediaStreamSource(stream);

    source.connect(analyser);
    analyser.fftSize = 64;

    audioContextRef.current = audioContext;
    const dataArray = new Uint8Array(analyser.frequencyBinCount);

    function animate() {
      analyser.getByteFrequencyData(dataArray);

      barsRef.current.forEach((bar, i) => {
        const value = dataArray[i] / 255;
        const height = 6 + value * 26;
        if (bar) bar.style.height = height + 'px';
      });

      animationRef.current = requestAnimationFrame(animate);
    }

    animate();
  }

  function stopVisualizer() {
    if (animationRef.current) cancelAnimationFrame(animationRef.current);
    barsRef.current.forEach((bar) => {
      if (bar) bar.style.height = '6px';
    });
    if (audioContextRef.current) {
      audioContextRef.current.close();
      audioContextRef.current = null;
    }
  }

  function togglePlay(message) {
    const audioSource = message.audio || message.audioData;
    if (!audioSource) return;

    const isSame = activeAudioIdRef.current === message.id;

    if (isSame && activeAudioRef.current) {
      activeAudioRef.current.pause();
      activeAudioRef.current.currentTime = 0;
      activeAudioRef.current = null;
      activeAudioIdRef.current = null;
      setPlayingId(null);
      return;
    }

    if (activeAudioRef.current) {
      activeAudioRef.current.pause();
      activeAudioRef.current.currentTime = 0;
    }

    const audio = new Audio(audioSource);
    activeAudioRef.current = audio;
    activeAudioIdRef.current = message.id;
    setPlayingId(message.id);

    audio.onended = () => {
      setPlayingId(null);
      activeAudioIdRef.current = null;
      activeAudioRef.current = null;
    };

    audio.play();
  }

  function deleteMessage(messageId) {
    setMessages((prev) => prev.filter((msg) => msg.id !== messageId));
    if (activeAudioIdRef.current === messageId && activeAudioRef.current) {
      activeAudioRef.current.pause();
      activeAudioRef.current = null;
      activeAudioIdRef.current = null;
      setPlayingId(null);
    }
  }

  function clearChat() {
    setMessages([]);
    if (activeAudioRef.current) {
      activeAudioRef.current.pause();
      activeAudioRef.current = null;
      activeAudioIdRef.current = null;
      setPlayingId(null);
    }
  }

  async function copyJson(messageId, jsonText) {
    if (copyTimerRef.current) {
      window.clearTimeout(copyTimerRef.current);
    }

    try {
      await navigator.clipboard.writeText(jsonText);
      setCopiedId(messageId);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = jsonText;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'absolute';
      textarea.style.left = '-9999px';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setCopiedId(messageId);
    } finally {
      copyTimerRef.current = window.setTimeout(() => setCopiedId(null), 1600);
    }
  }

  return (
    <div
      className="min-h-screen bg-[#0f172a] text-slate-100 font-['Space_Grotesk'] px-4 py-8"
      style={{
        backgroundImage:
          'radial-gradient(900px 360px at 20% -10%, rgba(59,130,246,0.18), transparent 60%), radial-gradient(700px 240px at 90% 0%, rgba(30,41,59,0.35), transparent 55%)',
      }}
    >
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
        <header className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Voice Chat</h1>
            <p className="text-sm text-slate-400">Speak naturally and get instant AI feedback.</p>
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={clearChat}
              className="flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs text-slate-200 transition hover:border-white/20 hover:bg-white/10"
            >
              <Trash2 size={14} /> Clear chat
            </button>
            <span className="rounded-full border border-white/10 px-3 py-1 text-xs text-slate-300">
              Private Session
            </span>
          </div>
        </header>

        <section className="rounded-3xl border border-white/10 bg-[#0b1222]/70 p-4 shadow-[0_24px_60px_-40px_rgba(15,23,42,0.8)] backdrop-blur">
          <div className="max-h-[60vh] min-h-[320px] overflow-y-auto pr-1">
            {messages.length === 0 && !isTyping && (
              <div className="flex h-full flex-col items-center justify-center gap-2 py-12 text-center text-slate-400">
                <div className="text-lg text-slate-300">Start a voice conversation</div>
                <div className="text-sm">
                  Tap the mic below, record your thought, then send it to the assistant.
                </div>
              </div>
            )}

            <div className="flex flex-col gap-4">
              {messages.map((msg) => {
                const isUser = msg.type === 'user';
                const audioSource = msg.audio || msg.audioData;
                return (
                  <div key={msg.id} className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}>
                    <div
                      className={`max-w-[82%] px-4 py-3 shadow-lg ${
                        isUser
                          ? 'rounded-2xl rounded-br-sm bg-[#3b82f6] text-white'
                          : 'rounded-2xl rounded-bl-sm bg-[#1e293b] text-slate-100'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <div className="text-[11px] uppercase tracking-[0.2em] text-white/70">
                          {isUser ? 'You' : 'AI'}
                        </div>
                        <button
                          onClick={() => deleteMessage(msg.id)}
                          className="rounded-full bg-white/10 px-2 py-1 text-[10px] uppercase tracking-[0.15em] text-white/70 transition hover:bg-white/20"
                        >
                          Delete
                        </button>
                      </div>
                      {audioSource && (
                        <div className="mt-3 flex items-center gap-3">
                          <button
                            onClick={() => togglePlay(msg)}
                            className="flex h-9 w-9 items-center justify-center rounded-full bg-white/90 text-slate-900 transition hover:bg-white"
                          >
                            {playingId === msg.id ? <Pause size={16} /> : <Play size={16} />}
                          </button>
                          <div className="flex items-end gap-[2px]">
                            {(msg.waveform || []).map((height, idx) => (
                              <div
                                key={idx}
                                className="w-[3px] rounded-full bg-white/80"
                                style={{ height: `${height}px` }}
                              />
                            ))}
                          </div>
                        </div>
                      )}
                      {msg.text && <p className="mt-3 text-[15px] leading-relaxed">{msg.text}</p>}
                      {msg.jsonText && (
                        <div className="relative mt-3 rounded-xl border border-white/10 bg-[#0f172a]">
                          <button
                            onClick={() => copyJson(msg.id, msg.jsonText)}
                            className="absolute right-3 top-3 rounded-full bg-white/10 px-3 py-1 text-[11px] font-medium text-white transition hover:bg-white/20 active:scale-95"
                          >
                            {copiedId === msg.id ? 'Copied!' : 'Copy'}
                          </button>
                          <div className="border-b border-white/10 px-4 py-2 text-[10px] uppercase tracking-[0.2em] text-white/60">
                            JSON
                          </div>
                          <pre className="max-h-64 overflow-auto px-4 py-3 text-[13px] leading-relaxed">
                            <code className="font-mono text-white/90">{msg.jsonText}</code>
                          </pre>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}

              {isTyping && (
                <div className="flex justify-start">
                  <div className="max-w-[70%] rounded-2xl rounded-bl-sm bg-[#1e293b] px-4 py-3 text-slate-100">
                    <div className="text-[11px] uppercase tracking-[0.2em] text-slate-300">AI</div>
                    <div className="mt-3 flex items-center gap-2 text-sm text-slate-300">
                      AI is typing
                      <span className="flex items-center gap-1">
                        {['0ms', '120ms', '240ms'].map((delay) => (
                          <span
                            key={delay}
                            className="h-1.5 w-1.5 rounded-full bg-slate-300 animate-bounce"
                            style={{ animationDelay: delay }}
                          />
                        ))}
                      </span>
                    </div>
                  </div>
                </div>
              )}
              <div ref={chatEndRef} />
            </div>
          </div>
        </section>

        {audioUrl && (
          <section className="rounded-2xl border border-white/10 bg-[#0b1222]/80 px-4 py-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <button
                  onClick={() =>
                    togglePlay({
                      id: 'preview',
                      audio: audioUrl,
                    })
                  }
                  className="flex h-10 w-10 items-center justify-center rounded-full bg-white/90 text-slate-900 transition hover:bg-white"
                >
                  {playingId === 'preview' ? <Pause size={16} /> : <Play size={16} />}
                </button>
                <div className="flex items-end gap-[2px]">
                  {previewWaveform.map((height, idx) => (
                    <div
                      key={idx}
                      className="w-[3px] rounded-full bg-white/80"
                      style={{ height: `${height}px` }}
                    />
                  ))}
                </div>
              </div>
              <div className="flex items-center gap-3">
                <button
                  onClick={deleteAudio}
                  className="flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-4 py-2 text-sm text-slate-200 transition hover:border-white/20 hover:bg-white/10"
                >
                  <Trash2 size={16} /> Delete
                </button>
                <button
                  onClick={sendAudio}
                  disabled={loading}
                  className="flex items-center gap-2 rounded-full bg-[#3b82f6] px-4 py-2 text-sm font-medium text-white shadow-lg shadow-blue-500/30 transition hover:bg-[#2563eb] disabled:cursor-not-allowed disabled:bg-blue-600/60"
                >
                  <Send size={16} /> Send
                </button>
              </div>
            </div>
          </section>
        )}

        <section className="flex flex-col items-center gap-3">
          <div className="flex h-10 items-end gap-[3px]">
            {Array.from({ length: VISUALIZER_BARS }).map((_, i) => (
              <div
                key={i}
                ref={(el) => (barsRef.current[i] = el)}
                className={`w-[4px] rounded-full transition ${
                  recording ? 'bg-red-400' : 'bg-slate-600'
                }`}
                style={{ height: 6 }}
              />
            ))}
          </div>
          <button
            onClick={recording ? stopRecording : startRecording}
            disabled={loading || !!audioUrl}
            className={`relative flex h-20 w-20 items-center justify-center rounded-full shadow-xl transition ${
              recording
                ? 'bg-red-500 shadow-red-500/40'
                : 'bg-[#3b82f6] shadow-blue-500/40 hover:bg-[#2563eb]'
            } ${loading || audioUrl ? 'cursor-not-allowed opacity-60' : ''}`}
          >
            {recording && (
              <span className="absolute inset-0 rounded-full border border-red-400/60 animate-ping" />
            )}
            {recording ? <Square size={28} /> : <Mic size={28} />}
          </button>
          <div className="text-xs text-slate-400">
            {audioUrl
              ? 'Delete or send the recording to start a new one.'
              : recording
              ? 'Tap to stop recording.'
              : 'Tap to start recording.'}
          </div>
          {loading && <p className="text-sm text-blue-300">Processing voice...</p>}
          {error && <p className="text-sm text-red-300">{error}</p>}
        </section>
      </div>
    </div>
  );
}
