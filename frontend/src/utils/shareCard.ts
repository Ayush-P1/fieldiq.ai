/** Render a shareable PNG result card with the Canvas API (no dependencies). */
import { SVG_BOUNDARY_R, SVG_CX, SVG_CY, SVG_INNER_R } from '../data/scenarios';

export interface ShareCardInput {
  title: string; // e.g. "Over 18 · Death"
  subtitle: string; // e.g. "J. Bumrah to H. Klaasen · IND vs AUS"
  captainScore: number;
  aiScore: number;
  runs: number;
  wickets: number;
  xrp: number;
  seed: number;
  strikerHand: 'right' | 'left';
  fielders: { id: string; x: number; y: number }[];
}

const W = 1200;
const H = 630;

function scoreColor(score: number) {
  return score >= 75 ? '#fafafa' : score >= 50 ? '#d4d4d8' : '#a1a1aa';
}

function verdict(you: number, ai: number) {
  const d = you - ai;
  if (d > 0) return `${d} point${d === 1 ? '' : 's'} ahead of the AI`;
  if (d === 0) return 'Level with the AI captain';
  return `${-d} point${d === -1 ? '' : 's'} behind the AI`;
}

export function renderShareCard(input: ShareCardInput): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  const sans = "'Inter', -apple-system, 'Segoe UI', Roboto, sans-serif";
  const mono = "'SF Mono', ui-monospace, Menlo, Consolas, monospace";

  // Background
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#09090b');
  bg.addColorStop(1, '#151517');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // ── Left: ground ──────────────────────────────────────────────────────
  const gx = 40;
  const gy = 40;
  const gs = 550; // ground square size
  const scale = gs / 500;
  const px = (x: number) => gx + x * scale;
  const py = (y: number) => gy + y * scale;

  ctx.fillStyle = '#1f1f22';
  ctx.beginPath();
  ctx.arc(px(SVG_CX), py(SVG_CY), SVG_BOUNDARY_R * scale, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.stroke();

  ctx.setLineDash([8, 8]);
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.beginPath();
  ctx.arc(px(SVG_CX), py(SVG_CY), SVG_INNER_R * scale, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Pitch
  ctx.fillStyle = '#d4d4d8';
  ctx.fillRect(px(SVG_CX) - 9, py(SVG_CY) - 55 * scale, 18, 110 * scale);

  // Fielders
  ctx.font = `700 13px ${mono}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const f of input.fielders) {
    ctx.beginPath();
    ctx.arc(px(f.x), py(f.y), 13, 0, Math.PI * 2);
    ctx.fillStyle = '#fafafa';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#09090b';
    ctx.stroke();
    ctx.fillStyle = '#09090b';
    ctx.fillText(f.id.replace(/^f/i, ''), px(f.x), py(f.y) + 1);
  }

  // ── Right: result ─────────────────────────────────────────────────────
  const rx = 640;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  ctx.fillStyle = '#e4e4e7';
  ctx.font = `700 15px ${sans}`;
  ctx.fillText('FIELDIQ · THE AI CRICKET CAPTAIN', rx, 70);

  ctx.fillStyle = '#fafafa';
  ctx.font = `800 34px ${sans}`;
  ctx.fillText(input.title, rx, 118);
  ctx.fillStyle = '#a1a1aa';
  ctx.font = `500 18px ${sans}`;
  ctx.fillText(input.subtitle.slice(0, 54), rx, 148);

  // Score
  ctx.fillStyle = '#a1a1aa';
  ctx.font = `700 14px ${sans}`;
  ctx.fillText('MY CAPTAIN SCORE', rx, 215);
  ctx.fillStyle = scoreColor(input.captainScore);
  ctx.font = `900 150px ${sans}`;
  ctx.fillText(String(input.captainScore), rx, 340);
  const scoreW = ctx.measureText(String(input.captainScore)).width;
  ctx.fillStyle = '#71717a';
  ctx.font = `700 40px ${sans}`;
  ctx.fillText('/100', rx + scoreW + 10, 340);

  // vs AI
  ctx.fillStyle = '#e4e4e7';
  ctx.font = `700 22px ${sans}`;
  ctx.fillText(verdict(input.captainScore, input.aiScore), rx, 385);
  ctx.fillStyle = '#a1a1aa';
  ctx.font = `500 18px ${sans}`;
  ctx.fillText(`AI captain scored ${input.aiScore} on the same six balls`, rx, 413);

  // Stat row
  const stats: [string, string][] = [
    ['RUNS', String(input.runs)],
    ['WICKETS', String(input.wickets)],
    ['RUNS PREVENTED', input.xrp.toFixed(1)],
  ];
  stats.forEach(([label, value], i) => {
    const x = rx + i * 190;
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.beginPath();
    ctx.roundRect(x, 450, 170, 90, 14);
    ctx.fill();
    ctx.fillStyle = '#fafafa';
    ctx.font = `800 36px ${mono}`;
    ctx.fillText(value, x + 18, 500);
    ctx.fillStyle = '#a1a1aa';
    ctx.font = `700 12px ${sans}`;
    ctx.fillText(label, x + 18, 525);
  });

  ctx.fillStyle = '#71717a';
  ctx.font = `500 15px ${sans}`;
  ctx.fillText(
    `Seed ${input.seed} · ${input.strikerHand}-hand striker · can you beat it?`,
    rx,
    585
  );

  return canvas;
}

export function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not create image'))), 'image/png')
  );
}
