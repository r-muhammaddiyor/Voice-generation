import { useMemo, useRef, useState } from 'react';

export default function JsonCopyBubble({ data }) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef(null);

  const jsonText = useMemo(() => JSON.stringify(data ?? {}, null, 2), [data]);

  async function copyToClipboard() {
    if (timerRef.current) window.clearTimeout(timerRef.current);

    try {
      await navigator.clipboard.writeText(jsonText);
      setCopied(true);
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
      setCopied(true);
    } finally {
      timerRef.current = window.setTimeout(() => setCopied(false), 1600);
    }
  }

  return (
    <div className="w-full bg-[#0f172a] p-4 text-white">
      <div className="relative w-full max-w-3xl rounded-2xl bg-[#1e293b] shadow-lg">
        <button
          onClick={copyToClipboard}
          className="absolute right-3 top-3 rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-white transition hover:bg-white/20 active:scale-95"
        >
          {copied ? 'Copied!' : 'Copy'}
        </button>
        <div className="border-b border-white/10 px-4 py-3 text-xs uppercase tracking-[0.2em] text-white/60">
          JSON
        </div>
        <pre className="max-h-80 overflow-auto px-4 py-3 text-sm leading-relaxed">
          <code className="font-mono">{jsonText}</code>
        </pre>
      </div>
    </div>
  );
}
