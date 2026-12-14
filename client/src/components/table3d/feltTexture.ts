/**
 * Paints the table cloth for the 3D table onto a 2D canvas: felt colour, a fine grain, gold
 * betting lines, seat numbers and the four suits in the middle (like a casino round table).
 *
 * The canvas maps the felt's bounding box: canvas x → world x, canvas y → world z (back of the
 * table at the top, the viewer's side at the bottom).
 */

export type TableShape = 'round' | 'half';
export type FeltStyle = 'classic' | 'overhead';

export interface FeltColors {
  a: string;
  b: string;
  c: string;
}

export interface FeltPaintOptions {
  shape: TableShape;
  /** overhead: plain cloth with gold piping and printed lettering (no seat numbers). */
  style?: FeltStyle;
  colors: FeltColors;
  /** Seat directions in degrees: 90 = towards the viewer, 180 = left, 270 = far side, 0 = right. */
  seatAngles: readonly number[];
  /** Overhead poker table: false leaves the cloth plain (dominoes cover it). */
  lettering?: boolean;
  /** Canvas size in pixels. */
  width: number;
  height: number;
  /** Blackjack only: the gold piping line along the rail, in canvas pixels. */
  pipe?: ReadonlyArray<readonly [number, number]>;
  /** Overhead poker table: the inner betting line, in canvas pixels. */
  betLine?: ReadonlyArray<readonly [number, number]>;
}

type Polygon = ReadonlyArray<readonly [number, number]>;

function strokePolygon(ctx: CanvasRenderingContext2D, points: Polygon, width: number, color: string): void {
  if (points.length < 3) return;
  ctx.lineWidth = width;
  ctx.strokeStyle = color;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.closePath();
  ctx.stroke();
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

  if (shape === 'round' && opts.style === 'overhead') {
    paintOverheadPoker(ctx, opts);
    return;
  }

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

  // Blackjack (top-down kidney table): gold piping along the rail and the house rules printed
  // into the cloth on an arc, with a ribbon banner, like a casino layout.
  const cx = w / 2;
  const grad = ctx.createRadialGradient(cx, h * 0.42, 0, cx, h * 0.45, Math.max(w, h) * 0.75);
  grad.addColorStop(0, colors.a);
  grad.addColorStop(0.6, colors.b);
  grad.addColorStop(1, colors.c);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  paintGrain(ctx, w, h);

  if (opts.pipe) strokePolygon(ctx, opts.pipe, Math.max(2, Math.round(w * 0.0045)), GOLD);

  paintRules(ctx, w, h);
}

/** Overhead Texas Hold'em table: cloth, gold piping, a betting line and the game name pressed in. */
function paintOverheadPoker(ctx: CanvasRenderingContext2D, opts: FeltPaintOptions): void {
  const { width: w, height: h, colors } = opts;
  const cx = w / 2;
  const grad = ctx.createRadialGradient(cx, h * 0.45, 0, cx, h / 2, Math.max(w, h) * 0.6);
  grad.addColorStop(0, colors.a);
  grad.addColorStop(0.62, colors.b);
  grad.addColorStop(1, colors.c);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  paintGrain(ctx, w, h);

  const line = Math.max(2, Math.round(Math.min(w, h) * 0.006));
  if (opts.pipe) strokePolygon(ctx, opts.pipe, line, GOLD);
  if (opts.lettering === false) return;
  if (opts.betLine) strokePolygon(ctx, opts.betLine, Math.max(1.5, line * 0.7), GOLD_SOFT);

  // Lettering pressed into the cloth where the cards never go: arched over the pot on a wide
  // table, and along the bottom on a tall (phone) table where the board sits higher up.
  const big = Math.round(Math.min(w * 0.04, h * 0.07));
  const small = Math.round(big * 0.55);
  const r = w * 0.9;
  const bigFont = `800 ${big}px Georgia, "Times New Roman", serif`;
  const smallFont = `700 ${small}px Georgia, "Times New Roman", serif`;
  if (h > w * 0.75) {
    const textY = h * 0.78;
    const cy = textY - r;
    arcText(ctx, "TEXAS HOLD'EM", cx, cy, r, bigFont, 'smile');
    arcText(ctx, 'TANPA BATAS', cx, cy, r + big * 1.05, smallFont, 'smile');
  } else {
    const textY = h * 0.3;
    const cy = textY + r;
    arcText(ctx, "TEXAS HOLD'EM", cx, cy, r, bigFont, 'frown');
    arcText(ctx, 'TANPA BATAS', cx, cy, r - big * 1.05, smallFont, 'frown');
  }
}

const PRINT = 'rgba(0, 0, 0, 0.3)';
const PRINT_EDGE = 'rgba(0, 0, 0, 0.34)';
const PRINT_LIGHT = 'rgba(255, 255, 255, 0.09)';

/**
 * Text laid along a circle: "smile" runs along the bottom of the circle (centre above the text),
 * "frown" along the top (centre below the text).
 */
function arcText(
  ctx: CanvasRenderingContext2D,
  text: string,
  cx: number,
  cy: number,
  r: number,
  font: string,
  bend: 'smile' | 'frown' = 'smile',
): number {
  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const widths = [...text].map((ch) => ctx.measureText(ch).width);
  const total = widths.reduce((sum, v) => sum + v, 0);
  const span = total / r;
  let acc = 0;
  [...text].forEach((ch, i) => {
    const cw = widths[i]!;
    const along = (acc + cw / 2) / r;
    const theta = bend === 'smile' ? Math.PI / 2 + span / 2 - along : -Math.PI / 2 - span / 2 + along;
    acc += cw;
    const x = cx + r * Math.cos(theta);
    const y = cy + r * Math.sin(theta);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(bend === 'smile' ? theta - Math.PI / 2 : theta + Math.PI / 2);
    // Pressed-in look: a faint light edge under a darker print.
    ctx.fillStyle = PRINT_LIGHT;
    ctx.fillText(ch, 0, 1.5);
    ctx.fillStyle = PRINT;
    ctx.fillText(ch, 0, 0);
    ctx.restore();
  });
  return span;
}

function paintRules(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const cx = w / 2;
  const bannerY = h * 0.5;
  const r = w * 0.95;
  const cy = bannerY - r;
  const big = Math.round(w * 0.034);
  const small = Math.round(w * 0.022);
  const thick = big * 1.75;

  // Ribbon banner behind "BLACKJACK MEMBAYAR 3 : 2".
  ctx.font = `800 ${big}px Georgia, "Times New Roman", serif`;
  const label = 'BLACKJACK MEMBAYAR 3 : 2';
  const textW = [...label].reduce((sum, ch) => sum + ctx.measureText(ch).width, 0);
  const half = (textW / 2 + big * 1.1) / r;
  const left = Math.PI / 2 + half;
  const right = Math.PI / 2 - half;
  const rOut = r + thick / 2;
  const rIn = r - thick / 2;
  const tail = (big * 2.2) / r;
  const notch = (big * 0.8) / r;
  const drop = thick * 0.38;

  ctx.lineWidth = Math.max(1.5, w * 0.0028);
  ctx.strokeStyle = PRINT_EDGE;
  for (const side of [-1, 1] as const) {
    const end = side === 1 ? right : left;
    const far = end - side * tail;
    ctx.beginPath();
    ctx.arc(cx, cy, rOut + drop, end, far, side === 1);
    ctx.lineTo(cx + (r + drop) * Math.cos(far + side * notch), cy + (r + drop) * Math.sin(far + side * notch));
    ctx.lineTo(cx + (rIn + drop) * Math.cos(far), cy + (rIn + drop) * Math.sin(far));
    ctx.arc(cx, cy, rIn + drop, far, end, side !== 1);
    ctx.closePath();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.16)';
    ctx.fill();
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(cx, cy, rOut, right, left, false);
  ctx.arc(cx, cy, rIn, left, right, true);
  ctx.closePath();
  ctx.fillStyle = 'rgba(0, 0, 0, 0.1)';
  ctx.fill();
  ctx.stroke();
  arcText(ctx, label, cx, cy, r, `800 ${big}px Georgia, "Times New Roman", serif`);

  // The dealer rule on a smaller arc just above the banner.
  arcText(ctx, 'BANDAR AMBIL SAMPAI 16 DAN BERHENTI DI 17', cx, cy, rIn - small * 1.3, `700 ${small}px Georgia, "Times New Roman", serif`);
}
