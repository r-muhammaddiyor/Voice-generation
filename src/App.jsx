import { useState, useRef } from 'react';
import { Mic, Square, Send, Trash2, Play, Pause } from 'lucide-react';

export default function VoiceTelegramUI() {
  const [recording, setRecording] = useState(false);
  const [audioBlob, setAudioBlob] = useState(null);
  const [audioUrl, setAudioUrl] = useState(null);
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(false);
  const [playingIndex, setPlayingIndex] = useState(null);

  const mediaRecorderRef = useRef(null);
  const audioChunksRef = useRef([]);
  const analyserRef = useRef(null);
  const animationRef = useRef(null);
  const barsRef = useRef([]);

  function startRecording() {
    navigator.mediaDevices.getUserMedia({ audio: true }).then((stream) => {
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
        stopVisualizer();
      };

      recorder.start();
      setRecording(true);
      startVisualizer(stream);
    });
  }

  function stopRecording() {
    mediaRecorderRef.current.stop();
    setRecording(false);
  }

  function deleteAudio() {
    setAudioBlob(null);
    setAudioUrl(null);
  }

  function sendAudio() {
    if (!audioBlob) return;

    setLoading(true);

    const formData = new FormData();
    formData.append('file', audioBlob);
    formData.append('language', 'uz');

    fetch('https://uzbekvoice.ai/api/v1/stt', {
      method: 'POST',
      headers: {
        Authorization: 'fe2275ab-d408-48b4-a958-07fd07af6a58:9c7a4fa3-9e29-45e9-bcd5-190b24006c52',
      },
      body: formData,
    })
      .then((res) => res.json())
      .then((data) => {
        let text = data.result?.conversation_text || data.text || 'Matn topilmadi';

        text = text.replace(/Speaker \d+:\s*/g, '');

        setMessages((prev) => [...prev, { type: 'user', audio: audioUrl }, { type: 'ai', text }]);

        deleteAudio();
      })
      .finally(() => setLoading(false));
  }

  function startVisualizer(stream) {
    const audioContext = new AudioContext();
    const analyser = audioContext.createAnalyser();
    const source = audioContext.createMediaStreamSource(stream);

    source.connect(analyser);
    analyser.fftSize = 64;

    analyserRef.current = analyser;

    const dataArray = new Uint8Array(analyser.frequencyBinCount);

    function animate() {
      analyser.getByteFrequencyData(dataArray);

      barsRef.current.forEach((bar, i) => {
        const value = dataArray[i] / 255;
        const height = 4 + value * 20;
        if (bar) bar.style.height = height + 'px';
      });

      animationRef.current = requestAnimationFrame(animate);
    }

    animate();
  }

  function stopVisualizer() {
    cancelAnimationFrame(animationRef.current);
    barsRef.current.forEach((bar) => {
      if (bar) bar.style.height = '4px';
    });
  }

  function togglePlay(index, url) {
    const audio = new Audio(url);

    if (playingIndex === index) {
      audio.pause();
      setPlayingIndex(null);
    } else {
      audio.play();
      setPlayingIndex(index);
      audio.onended = () => setPlayingIndex(null);
    }
  }

  return (
    <div className="bg-[#0f172a] min-h-screen flex flex-col items-center p-10 text-white">
      <h1 className="text-2xl font-semibold mb-6">Voice Chat</h1>

      {/* CHAT */}
      <div className="w-[520px] flex flex-col gap-4 mb-8">
        {messages.map((msg, i) => (
          <div key={i} className={`flex ${msg.type === 'user' ? 'justify-end' : 'justify-start'}`}>
            <div
              className={`px-4 py-3 rounded-2xl max-w-[75%] ${
                msg.type === 'user' ? 'bg-blue-600 rounded-br-sm' : 'bg-[#1e293b] rounded-bl-sm'
              }`}
            >
              {msg.audio && (
                <div className="flex items-center gap-3">
                  <button
                    onClick={() => togglePlay(i, msg.audio)}
                    className="w-8 h-8 flex items-center justify-center bg-white text-black rounded-full"
                  >
                    {playingIndex === i ? <Pause size={16} /> : <Play size={16} />}
                  </button>

                  <div className="flex items-end gap-[2px] h-5">
                    {Array.from({ length: 20 }).map((_, j) => (
                      <div
                        key={j}
                        className="w-[3px] bg-white/70 rounded"
                        style={{ height: `${5 + Math.random() * 10}px` }}
                      />
                    ))}
                  </div>
                </div>
              )}

              {msg.text && <p className="text-[15px]">{msg.text}</p>}
            </div>
          </div>
        ))}
      </div>

      {/* PREVIEW */}
      {audioUrl && (
        <div className="flex gap-4 mb-6">
          <button
            onClick={deleteAudio}
            className="px-4 py-2 bg-gray-700 rounded flex items-center gap-2"
          >
            <Trash2 size={16} /> Delete
          </button>

          <button
            onClick={sendAudio}
            className="px-4 py-2 bg-blue-600 rounded flex items-center gap-2"
          >
            <Send size={16} /> Send
          </button>
        </div>
      )}

      {/* RECORD BUTTON */}
      {!audioUrl && (
        <button
          onClick={recording ? stopRecording : startRecording}
          className={`w-20 h-20 rounded-full flex items-center justify-center shadow-lg transition
          ${recording ? 'bg-red-500 animate-pulse' : 'bg-blue-600 hover:bg-blue-700'}`}
        >
          {recording ? <Square /> : <Mic />}
        </button>
      )}

      {/* RECORD VISUALIZER */}
      {recording && (
        <div className="flex items-end gap-[2px] h-8 mt-4">
          {Array.from({ length: 30 }).map((_, i) => (
            <div
              key={i}
              ref={(el) => (barsRef.current[i] = el)}
              className="w-[3px] bg-blue-400 rounded"
              style={{ height: 4 }}
            />
          ))}
        </div>
      )}

      {loading && <p className="mt-4 text-blue-400">Processing voice...</p>}
    </div>
  );
}
