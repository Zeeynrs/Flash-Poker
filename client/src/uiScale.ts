/*
 * Whole-UI scaling for large screens.
 *
 * Every screen is laid out for a design size of about 1440x860 CSS px; smaller screens are handled
 * by the responsive CSS. On bigger windows (1080p, 1440p, 4K, ultra-wide) the layout would otherwise
 * sit at its natural pixel size in the middle of a mostly empty screen, so the root element is
 * zoomed until the design size fills the tighter axis.
 *
 * CSS `zoom` also multiplies viewport units (vw / vh / dvh) in browsers with standardized zoom,
 * which would push full-height layouts off screen. Stylesheets therefore use `var(--vw)` and
 * `var(--vh)` (see styles/global.css), and `--vu-div` divides them back by the zoom whenever this
 * browser turns out to scale viewport units.
 */

export const UI_BASE_WIDTH = 1440;
export const UI_BASE_HEIGHT = 860;
export const UI_MAX_ZOOM = 3;

/**
 * Landscape phones are far shorter than any layout here. Below this height (in landscape) the UI
 * is zoomed out until it has UI_SHORT_TARGET_HEIGHT px of room, but never below UI_MIN_ZOOM so
 * text and tap targets stay usable.
 */
export const UI_SHORT_MAX_HEIGHT = 560;
export const UI_SHORT_TARGET_HEIGHT = 640;
export const UI_MIN_ZOOM = 0.6;

/**
 * Landscape screens between the short and the design height (1366x768 and 1280x720 laptops,
 * landscape tablets) shrink just enough to get the design height back, but never below this.
 */
export const UI_MEDIUM_MIN_ZOOM = 0.8;

// Rounding down keeps the effective layout at or above the target size.
const floor2 = (value: number) => Math.floor(value * 100) / 100;

/**
 * Zoom factor for a window of the given size. Portrait screens keep their natural size (the
 * responsive CSS handles them); landscape screens zoom so the design height fits, and large
 * screens zoom up until the design size fills the tighter axis.
 */
export function computeUiZoom(width: number, height: number): number {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return 1;
  const fit = Math.min(width / UI_BASE_WIDTH, height / UI_BASE_HEIGHT);
  if (fit > 1) return Math.min(UI_MAX_ZOOM, floor2(fit));
  if (width <= height) return 1;
  if (height < UI_SHORT_MAX_HEIGHT) {
    return Math.max(UI_MIN_ZOOM, floor2(height / UI_SHORT_TARGET_HEIGHT));
  }
  return Math.max(UI_MEDIUM_MIN_ZOOM, Math.min(1, floor2(height / UI_BASE_HEIGHT)));
}

/**
 * True when this browser multiplies viewport units by the root zoom. A fixed, invisible probe
 * 50vw wide sits at the left edge. Unzoomed it ends at 50% of the screen; with zoomed units it
 * ends at 50% * zoom. Hit-testing halfway between those two edges tells them apart: when zooming
 * in, a hit means the units grew; when zooming out, a miss means they shrank.
 */
function viewportUnitsAreZoomed(root: HTMLElement, zoom: number): boolean {
  const probe = document.createElement('div');
  probe.style.cssText =
    'position:fixed;left:0;top:0;width:50vw;height:4px;opacity:0;pointer-events:auto;z-index:2147483647';
  root.appendChild(probe);
  try {
    const x = window.innerWidth * 0.5 * ((1 + zoom) / 2);
    const hit = document.elementFromPoint(x, 1) === probe;
    return zoom > 1 ? hit : !hit;
  } finally {
    probe.remove();
  }
}

function applyUiZoom(root: HTMLElement): void {
  const zoom = computeUiZoom(window.innerWidth, window.innerHeight);
  root.style.setProperty('--ui-zoom', String(zoom));
  if (zoom === 1) {
    root.style.removeProperty('zoom');
    root.style.setProperty('--vu-div', '1');
    return;
  }
  root.style.setProperty('zoom', String(zoom));
  root.style.setProperty('--vu-div', viewportUnitsAreZoomed(root, zoom) ? String(zoom) : '1');
}

/** Scales the UI to the current window now and on every resize or rotation. */
export function installUiScale(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const root = document.documentElement;
  let frame = 0;
  const schedule = () => {
    if (frame) return;
    frame = window.requestAnimationFrame(() => {
      frame = 0;
      applyUiZoom(root);
    });
  };
  applyUiZoom(root);
  window.addEventListener('resize', schedule);
  window.addEventListener('orientationchange', schedule);
}
