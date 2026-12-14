import { useEffect, useRef, useState } from 'react';
import type { TableShape } from './feltTexture';
import type { TableLook, TableRenderer, TableStyle } from './tableScene';
import styles from './Table3D.module.css';

interface Table3DProps {
  /** Classes of the flat CSS table; it keeps the layout box and is the fallback without WebGL. */
  className: string;
  shape?: TableShape;
  /** Seat directions in degrees (90 = the viewer's side, 180 = left, 270 = far side, 0 = right). */
  seatAngles?: readonly number[];
  /** classic (tilted, wooden rail) or overhead (from above, leather bumper). Blackjack is always overhead. */
  variant?: TableStyle;
  /** false leaves an overhead table's cloth plain. */
  lettering?: boolean;
}

const THEME_FELTS: Record<string, TableLook['felt']> = {
  klasik: { a: '#2b8a59', b: '#1b6644', c: '#10412d' },
  malam: { a: '#1b6158', b: '#0f3b36', c: '#0a2724' },
  cerah: { a: '#3cbf80', b: '#2fa36b', c: '#22804f' },
};

function supportsWebGL(): boolean {
  if (typeof window === 'undefined' || typeof WebGLRenderingContext === 'undefined') return false;
  try {
    const probe = document.createElement('canvas');
    return Boolean(probe.getContext('webgl2') ?? probe.getContext('webgl'));
  } catch {
    return false;
  }
}

function readLook(el: HTMLElement): TableLook {
  const root = document.documentElement;
  const theme = root.dataset.theme ?? 'klasik';
  const css = getComputedStyle(el);
  const a = css.getPropertyValue('--felt-a').trim();
  const b = css.getPropertyValue('--felt-b').trim();
  const c = css.getPropertyValue('--felt-c').trim();
  const felt = a && b && c ? { a, b, c } : (THEME_FELTS[theme] ?? THEME_FELTS.klasik!);
  return { felt, night: theme === 'malam' };
}

function pixelRatio(): number {
  const zoom = Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--ui-zoom')) || 1;
  return Math.min(3, Math.max(1, (window.devicePixelRatio || 1) * zoom));
}

/**
 * A three.js casino table drawn behind the seats and cards. It sits exactly where the flat CSS
 * table was (same element and classes), so every game layout keeps working; if WebGL is missing
 * or fails, the CSS table simply stays visible.
 */
export function Table3D({ className, shape = 'round', seatAngles = [90, 180, 270, 0], variant = 'classic', lettering = true }: Table3DProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);
  const anglesKey = seatAngles.join(',');

  useEffect(() => {
    const host = hostRef.current;
    const canvas = canvasRef.current;
    if (!host || !canvas || !supportsWebGL()) return;

    let api: TableRenderer | null = null;
    let disposed = false;
    let frame = 0;
    let resize: ResizeObserver | null = null;
    let attrs: MutationObserver | null = null;
    const angles = anglesKey.split(',').map(Number);

    const draw = () => {
      frame = 0;
      if (!api || disposed) return;
      const border = Number.parseFloat(getComputedStyle(host).borderLeftWidth) || 0;
      const layout = api.update(host.offsetWidth, host.offsetHeight, readLook(host), pixelRatio());
      if (!layout) return;
      // The canvas is positioned from the padding box, so step back over the (hidden) border.
      canvas.style.left = `${layout.left - border}px`;
      canvas.style.top = `${layout.top - border}px`;
      canvas.style.width = `${layout.width}px`;
      canvas.style.height = `${layout.height}px`;
      canvas.style.setProperty('--fade', `${Math.round((layout.height - host.offsetHeight + layout.top) * 0.8)}px`);
      // Lets the surrounding table hide things the 3D cloth already prints (e.g. blackjack rules).
      host.parentElement?.setAttribute('data-table3d', 'ready');
      setReady(true);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(draw);
    };

    const onLost = (event: Event) => {
      event.preventDefault();
      host.parentElement?.removeAttribute('data-table3d');
      setReady(false);
    };
    canvas.addEventListener('webglcontextlost', onLost);

    import('./tableScene')
      .then(({ createTableRenderer }) => {
        if (disposed) return;
        api = createTableRenderer(canvas, { shape, seatAngles: angles, style: variant, lettering });
        draw();
        if (typeof ResizeObserver !== 'undefined') {
          resize = new ResizeObserver(schedule);
          resize.observe(host);
        }
        // Theme, felt colour and UI zoom all live on <html>.
        attrs = new MutationObserver(schedule);
        attrs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-felt', 'style'] });
      })
      .catch(() => setReady(false));

    return () => {
      disposed = true;
      if (frame) cancelAnimationFrame(frame);
      resize?.disconnect();
      attrs?.disconnect();
      canvas.removeEventListener('webglcontextlost', onLost);
      api?.dispose();
      host.parentElement?.removeAttribute('data-table3d');
      setReady(false);
    };
  }, [shape, anglesKey, variant, lettering]);

  return (
    <div ref={hostRef} className={`${className} ${ready ? styles.ready : ''}`} aria-hidden="true">
      <canvas ref={canvasRef} className={styles.canvas} />
    </div>
  );
}
