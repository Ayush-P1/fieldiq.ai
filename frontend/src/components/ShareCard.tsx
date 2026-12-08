import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, Download, Share2 } from 'lucide-react';
import { Card, CardHead } from './ui';
import { canvasToBlob, renderShareCard, type ShareCardInput } from '../utils/shareCard';

/** Shareable result image: preview, download, copy to clipboard, native share. */
export function ShareCard({ input }: { input: ShareCardInput }) {
  const previewRef = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<string | null>(null);
  const canCopy = typeof ClipboardItem !== 'undefined' && !!navigator.clipboard?.write;
  const canShare = typeof navigator.share === 'function';

  const canvas = useMemo(() => renderShareCard(input), [input]);

  useEffect(() => {
    const host = previewRef.current;
    if (!host) return;
    canvas.className = 'w-full h-auto rounded-lg border border-slate-800';
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', `Share card: captain score ${input.captainScore} out of 100`);
    host.replaceChildren(canvas);
  }, [canvas, input.captainScore]);

  useEffect(() => {
    if (!status) return;
    const t = window.setTimeout(() => setStatus(null), 2500);
    return () => window.clearTimeout(t);
  }, [status]);

  const filename = `fieldiq-captain-${input.captainScore}.png`;

  const download = async () => {
    const blob = await canvasToBlob(canvas);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
    setStatus('Image saved');
  };

  const copy = async () => {
    try {
      const blob = await canvasToBlob(canvas);
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      setStatus('Copied to clipboard');
    } catch {
      setStatus('Copy blocked — use Download');
    }
  };

  const share = async () => {
    try {
      const blob = await canvasToBlob(canvas);
      const file = new File([blob], filename, { type: 'image/png' });
      const text = `I scored ${input.captainScore}/100 as captain on FieldIQ. Can you beat the AI?`;
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], text });
      } else {
        await navigator.share({ text });
      }
    } catch {
      /* user cancelled */
    }
  };

  return (
    <Card>
      <CardHead
        title="Share your result"
        icon={<Share2 size={13} className="text-emerald-400" />}
        sub="Score card with your field and the AI comparison"
      />
      <div ref={previewRef} />
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" onClick={download} className="btn btn-primary btn-sm">
          <Download size={12} /> Download PNG
        </button>
        {canCopy && (
          <button type="button" onClick={copy} className="btn btn-sm">
            <Copy size={12} /> Copy
          </button>
        )}
        {canShare && (
          <button type="button" onClick={share} className="btn btn-sm">
            <Share2 size={12} /> Share
          </button>
        )}
        <span role="status" aria-live="polite" className="flex items-center gap-1 text-[11px] text-emerald-300">
          {status && (
            <>
              <Check size={11} /> {status}
            </>
          )}
        </span>
      </div>
    </Card>
  );
}
