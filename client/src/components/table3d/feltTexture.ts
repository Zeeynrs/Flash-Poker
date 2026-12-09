/**
 * Paints the table cloth for the 3D table onto a 2D canvas: felt colour, a fine grain, gold
 * betting lines, seat numbers and the four suits in the middle (like a casino round table).
 *
 * The canvas maps the felt's bounding box: canvas x → world x, canvas y → world z (back of the
 * table at the top, the viewer's side at the bottom).
 */

export type TableShape = 'round' | 'half';

export interface FeltColors {
  a: string;
  b: string;
  c: string;
}

export interface FeltPaintOptions {
  shape: TableShape;
  colors: FeltColors;
  /** Seat directions in degrees: 90 = towards the viewer, 180 = left, 270 = far side, 0 = right. */
  seatAngles: readonly number[];
  /** Canvas size in pixels. */
  width: number;
  height: number;
}

const GOLD = 'rgba(236, 200, 74, 0.9)';
const GOLD_SOFT = 'rgba(236, 200, 74, 0.55)';

/** Small deterministic PRNG so the grain is identical on every render. */
function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rad = (deg: number) => (deg * Math.PI) / 180;

function paintGrain(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const rand = mulberry32(7);
  const dots = Math.round((w * h) / 90);
  for (let i = 0; i < dots; i++) {
    const light = rand() > 0.5;
    ctx.fillStyle = light ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.06)';
    ctx.fillRect(rand() * w, rand() * h, 1.4, 1.4);
  }
}

function suitRow(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number): void {
  const suits: Array<[string, string]> = [
    ['♠', 'rgba(8, 20, 14, 0.78)'],
    ['♥', 'rgba(214, 38, 58, 0.92)'],
    ['♣', 'rgba(8, 20, 14, 0.78)'],
    ['♦', 'rgba(214, 38, 58, 0.92)'],
  ];
  ctx.font = `${size}px "Segoe UI Symbol", "Noto Sans Symbols 2", "DejaVu Sans", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const gap = size * 1.25;
  suits.forEach(([glyph, color], i) => {
    ctx.fillStyle = color;
    ctx.fillText(glyph, cx + (i - 1.5) * gap, cy);
  });
}

function seatNumber(ctx: CanvasRenderingContext2D, x: number, y: number, angleDeg: number, label: string, size: number): void {
  ctx.save();
  ctx.translate(x, y);
  // Face the player sitting at that edge, like the printed numbers on a real table.
  ctx.rotate(rad(angleDeg - 90));
  ctx.font = `700 ${size}px Georgia, "Times New Roman", serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = GOLD;
  ctx.fillText(label, 0, 0);
  ctx.restore();
}

/** Angles halfway between neighbouring seats (where the divider lines and cup holders go). */
export function between(angles: readonly number[]): number[] {
  if (angles.length < 2) return [];
  const sorted = [...angles].map((a) => ((a % 360) + 360) % 360).sort((x, y) => x - y);
  return sorted.map((a, i) => {
    const next = i === sorted.length - 1 ? sorted[0]! + 360 : sorted[i + 1]!;
    return ((a + next) / 2) % 360;
  });
}

export function paintFelt(ctx: CanvasRenderingContext2D, opts: FeltPaintOptions): void {
  const { width: w, height: h, colors, shape, seatAngles } = opts;
  const line = Math.max(2, Math.round(Math.min(w, h) * 0.006));

  if (shape === 'round') {
    const cx = w / 2;
    const cy = h / 2;
    const rx = w / 2;
    const ry = h / 2;

    const grad = ctx.createRadialGradient(cx, cy * 0.92, 0, cx, cy, Math.max(rx, ry));
    grad.addColorStop(0, colors.a);
    grad.addColorStop(0.62, colors.b);
    grad.addColorStop(1, colors.c);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    paintGrain(ctx, w, h);

    ctx.lineWidth = line;
    ctx.strokeStyle = GOLD;
    const outer = 0.9;
    const inner = 0.44;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx * outer, ry * outer, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx * inner, ry * inner, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Dividers between seats, from the inner ring out to the outer ring.
    for (const angle of between(seatAngles)) {
      const c = Math.cos(rad(angle));
      const s = Math.sin(rad(angle));
      ctx.beginPath();
      ctx.moveTo(cx + c * rx * inner, cy + s * ry * inner);
      ctx.lineTo(cx + c * rx * outer, cy + s * ry * outer);
      ctx.stroke();
    }

    const numberSize = Math.round(Math.min(rx, ry) * 0.13);
    seatAngles.forEach((angle, i) => {
      const c = Math.cos(rad(angle));
      const s = Math.sin(rad(angle));
      const r = (outer + inner) / 2 + 0.06;
      seatNumber(ctx, cx + c * rx * r, cy + s * ry * r, angle, String(i + 1), numberSize);
    });

    // A thin second ring just inside the outer line, as on printed layouts.
    ctx.lineWidth = Math.max(1, line * 0.5);
    ctx.strokeStyle = GOLD_SOFT;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx * (outer - 0.035), ry * (outer - 0.035), 0, 0, Math.PI * 2);
    ctx.stroke();

    suitRow(ctx, cx, cy, Math.round(Math.min(rx, ry) * 0.17));
    return;
  }

  // Half-round (blackjack): the dealer's straight edge is at the top of the canvas.
  const cx = w / 2;
  const top = 0;
  const rx = w / 2;
  const ry = h;
  const grad = ctx.createRadialGradient(cx, h * 0.35, 0, cx, h * 0.4, Math.max(rx, ry));
  grad.addColorStop(0, colors.a);
  grad.addColorStop(0.6, colors.b);
  grad.addColorStop(1, colors.c);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  paintGrain(ctx, w, h);

  // Several seats get a numbered band; a single (solo) seat just gets the outer lines.
  const band = seatAngles.length > 1;
  ctx.lineWidth = line;
  ctx.strokeStyle = GOLD;
  for (const k of band ? [0.9, 0.58] : [0.9]) {
    ctx.beginPath();
    ctx.ellipse(cx, top, rx * k, ry * k, 0, 0, Math.PI);
    ctx.stroke();
  }
  ctx.lineWidth = Math.max(1, line * 0.5);
  ctx.strokeStyle = GOLD_SOFT;
  ctx.beginPath();
  ctx.ellipse(cx, top, rx * 0.865, ry * 0.865, 0, 0, Math.PI);
  ctx.stroke();

  if (!band) return;

  // Seat dividers inside the outer band.
  ctx.lineWidth = line;
  ctx.strokeStyle = GOLD;
  for (const angle of between(seatAngles)) {
    if (angle <= 5 || angle >= 175) continue;
    const c = Math.cos(rad(angle));
    const s = Math.sin(rad(angle));
    ctx.beginPath();
    ctx.moveTo(cx + c * rx * 0.58, top + s * ry * 0.58);
    ctx.lineTo(cx + c * rx * 0.9, top + s * ry * 0.9);
    ctx.stroke();
  }
  const numberSize = Math.round(Math.min(rx, ry) * 0.11);
  seatAngles.forEach((angle, i) => {
    const c = Math.cos(rad(angle));
    const s = Math.sin(rad(angle));
    seatNumber(ctx, cx + c * rx * 0.78, top + s * ry * 0.78, angle, String(i + 1), numberSize);
  });
  // No suits here: the blackjack rules are printed in the middle of this table.
}
