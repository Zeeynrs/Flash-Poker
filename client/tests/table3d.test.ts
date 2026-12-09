import { describe, expect, it } from 'vitest';
import { between, paintFelt } from '../src/components/table3d/feltTexture';

describe('3D table felt layout', () => {
  it('puts dividers and cup holders halfway between seats, wrapping past 360°', () => {
    expect(between([90, 180, 270, 0])).toEqual([45, 135, 225, 315]);
    expect(between([90, 180, 238, 270, 302, 0])).toEqual([45, 135, 209, 254, 286, 331]);
    expect(between([90])).toEqual([]);
    expect(between([])).toEqual([]);
  });

  it('paints a numbered round layout and a blackjack layout with the rules printed on an arc', () => {
    const calls: Array<[string, unknown[]]> = [];
    const ctx = new Proxy(
      {},
      {
        get(target: Record<string, unknown>, key: string) {
          if (key in target) return target[key];
          if (key === 'createRadialGradient') return () => ({ addColorStop: () => undefined });
          return (...args: unknown[]) => calls.push([key, args]);
        },
        set(target: Record<string, unknown>, key: string, value: unknown) {
          target[key] = value;
          return true;
        },
      },
    ) as unknown as CanvasRenderingContext2D;
    const colors = { a: '#2b8a59', b: '#1b6644', c: '#10412d' };

    paintFelt(ctx, { shape: 'round', colors, seatAngles: [90, 180, 270, 0], width: 800, height: 500 });
    const labels = calls.filter(([name]) => name === 'fillText').map(([, args]) => args[0]);
    expect(labels).toEqual(expect.arrayContaining(['1', '2', '3', '4', '♠', '♥', '♣', '♦']));

    calls.length = 0;
    const pipe = [[10, 10], [790, 10], [400, 390]] as const;
    paintFelt(ctx, { shape: 'half', colors, seatAngles: [], width: 800, height: 400, pipe });
    // Arc text is drawn one letter at a time.
    const letters = calls.filter(([name]) => name === 'fillText').map(([, args]) => String(args[0])).join('');
    expect(letters).toContain('BBLLAACCKKJJAACCKK'); // each letter twice: light edge + print
    expect(calls.filter(([name]) => name === 'lineTo').length).toBeGreaterThanOrEqual(pipe.length - 1);

    // Overhead Hold'em: no seat numbers or suits, the game name pressed in instead.
    calls.length = 0;
    paintFelt(ctx, { shape: 'round', style: 'overhead', colors, seatAngles: [90, 180, 270, 0], width: 900, height: 500, pipe, betLine: pipe });
    const holdem = calls.filter(([name]) => name === 'fillText').map(([, args]) => String(args[0]));
    expect(holdem.join('')).toContain('TTEEXXAASS');
    expect(holdem).not.toContain('♠');
    expect(holdem).not.toContain('1');
  });
});
