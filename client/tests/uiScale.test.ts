import { describe, expect, it } from 'vitest';
import {
  computeUiZoom,
  UI_BASE_HEIGHT,
  UI_BASE_WIDTH,
  UI_MAX_ZOOM,
  UI_MEDIUM_MIN_ZOOM,
  UI_MIN_ZOOM,
  UI_SHORT_MAX_HEIGHT,
  UI_SHORT_TARGET_HEIGHT,
} from '../src/uiScale';

describe('computeUiZoom', () => {
  it('keeps portrait phones and tablets at their natural size', () => {
    expect(computeUiZoom(320, 568)).toBe(1);
    expect(computeUiZoom(390, 844)).toBe(1);
    expect(computeUiZoom(768, 1024)).toBe(1);
  });

  it('keeps landscape windows tall enough for the design at their natural size', () => {
    expect(computeUiZoom(1280, 900)).toBe(1);
    expect(computeUiZoom(1440, UI_BASE_HEIGHT)).toBe(1);
  });

  it('shrinks laptops a little so the full design height fits', () => {
    for (const [w, h] of [
      [1366, 768],
      [1024, 768],
      [1280, 720],
    ] as const) {
      const zoom = computeUiZoom(w, h);
      expect(zoom).toBeLessThan(1);
      expect(zoom).toBeGreaterThanOrEqual(UI_MEDIUM_MIN_ZOOM);
      expect(h / zoom).toBeGreaterThanOrEqual(UI_BASE_HEIGHT - 1);
    }
  });

  it('never shrinks medium-height landscape screens below the medium minimum', () => {
    expect(computeUiZoom(1000, 600)).toBe(UI_MEDIUM_MIN_ZOOM);
  });

  it('zooms out on short landscape screens so the game fits without scrolling', () => {
    for (const [w, h] of [
      [844, 390],
      [932, 430],
      [740, 360],
    ] as const) {
      const zoom = computeUiZoom(w, h);
      expect(zoom).toBeLessThan(1);
      expect(zoom).toBeGreaterThanOrEqual(UI_MIN_ZOOM);
      // Effective height reaches the target unless the minimum zoom stops it.
      if (zoom > UI_MIN_ZOOM) expect(h / zoom).toBeGreaterThanOrEqual(UI_SHORT_TARGET_HEIGHT - 1);
    }
  });

  it('never zooms out below the readable minimum', () => {
    expect(computeUiZoom(568, 320)).toBe(UI_MIN_ZOOM);
  });

  it('keeps short portrait windows natural and uses the medium rule from the threshold up', () => {
    expect(computeUiZoom(500, 520)).toBe(1);
    expect(computeUiZoom(1200, UI_SHORT_MAX_HEIGHT)).toBe(UI_MEDIUM_MIN_ZOOM);
    // Just below it the compact short-landscape layout takes over, targeting a smaller height.
    expect(computeUiZoom(1200, UI_SHORT_MAX_HEIGHT - 1)).toBe(
      Math.floor(((UI_SHORT_MAX_HEIGHT - 1) / UI_SHORT_TARGET_HEIGHT) * 100) / 100,
    );
  });

  it('stays at 1 exactly at the design size', () => {
    expect(computeUiZoom(UI_BASE_WIDTH, UI_BASE_HEIGHT)).toBe(1);
  });

  it('scales up on large screens, limited by the tighter axis', () => {
    // Each case is height-bound: 1920x1080, a 2560x1300 browser window on a 1440p monitor,
    // and an ultra-wide 3440x1440, so the table never overflows vertically.
    for (const [w, h] of [
      [1920, 1080],
      [2560, 1300],
      [3440, 1440],
    ] as const) {
      const ideal = h / UI_BASE_HEIGHT;
      const zoom = computeUiZoom(w, h);
      expect(zoom).toBeGreaterThan(1);
      expect(zoom).toBeLessThanOrEqual(ideal);
      expect(ideal - zoom).toBeLessThan(0.01);
    }
  });

  it('never lets the effective layout width drop below the design width', () => {
    for (const [w, h] of [
      [1600, 2000],
      [2000, 3000],
      [2560, 1440],
      [3840, 2160],
    ] as const) {
      const zoom = computeUiZoom(w, h);
      expect(w / zoom).toBeGreaterThanOrEqual(UI_BASE_WIDTH - 1);
      expect(h / zoom).toBeGreaterThanOrEqual(UI_BASE_HEIGHT - 1);
    }
  });

  it('caps the zoom on huge displays', () => {
    expect(computeUiZoom(10000, 8000)).toBe(UI_MAX_ZOOM);
  });

  it('falls back to 1 for missing or invalid sizes', () => {
    expect(computeUiZoom(0, 0)).toBe(1);
    expect(computeUiZoom(Number.NaN, 900)).toBe(1);
    expect(computeUiZoom(-5, 900)).toBe(1);
  });
});
