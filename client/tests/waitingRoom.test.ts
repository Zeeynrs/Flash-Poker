import { describe, expect, it } from 'vitest';
import { resolveShareOrigin } from '../src/components/WaitingRoom';

describe('resolveShareOrigin', () => {
  it('preserves HTTPS tunnel and PaaS origins without substituting LAN URLs', () => {
    const origins = [
      {
        protocol: 'https:',
        hostname: 'capsa-demo.trycloudflare.com',
        origin: 'https://capsa-demo.trycloudflare.com',
      },
      {
        protocol: 'https:',
        hostname: 'capsa-banting.up.railway.app',
        origin: 'https://capsa-banting.up.railway.app',
      },
      {
        protocol: 'https:',
        hostname: 'capsa-banting.onrender.com',
        origin: 'https://capsa-banting.onrender.com',
      },
      {
        protocol: 'https:',
        hostname: 'capsa-banting.fly.dev',
        origin: 'https://capsa-banting.fly.dev',
      },
    ];

    for (const loc of origins) {
      expect(
        resolveShareOrigin(loc, ['http://192.168.1.42:3000', 'http://10.0.0.8:3000']),
      ).toEqual({
        primaryOrigin: loc.origin,
        availableLanUrls: [],
      });
    }
  });

  it('preserves non-loopback HTTP LAN origins when already opened from a LAN IP', () => {
    const result = resolveShareOrigin(
      {
        protocol: 'http:',
        hostname: '192.168.1.42',
        origin: 'http://192.168.1.42:3000',
      },
      ['http://10.0.0.8:3000', 'http://192.168.1.42:3000'],
    );

    expect(result).toEqual({
      primaryOrigin: 'http://192.168.1.42:3000',
      availableLanUrls: [],
    });
  });

  it('prioritizes RFC1918 LAN URLs over virtual bridges on HTTP loopback with multiple NICs', () => {
    const result = resolveShareOrigin(
      {
        protocol: 'http:',
        hostname: 'localhost',
        origin: 'http://localhost:3000',
      },
      [
        'http://169.254.10.20:3000/',
        'http://100.64.0.12:3000',
        'http://172.17.0.1:3000',
        'http://172.20.10.2:3000',
        'http://10.1.14.246:3000',
        'http://192.168.1.42:3000',
        'http://192.168.1.42:3000/',
      ],
    );

    expect(result).toEqual({
      primaryOrigin: 'http://192.168.1.42:3000',
      availableLanUrls: [
        'http://192.168.1.42:3000',
        'http://10.1.14.246:3000',
        'http://172.20.10.2:3000',
        'http://172.17.0.1:3000',
        'http://169.254.10.20:3000',
        'http://100.64.0.12:3000',
      ],
    });
  });

  it('supports 127.0.0.1, [::1], and ::1 loopback hostnames and falls back when lanUrls is empty', () => {
    for (const host of ['127.0.0.1', '[::1]', '::1']) {
      const origin = `http://${host}:3000`;
      expect(
        resolveShareOrigin({ protocol: 'http:', hostname: host, origin }, ['http://10.0.0.5:3000']),
      ).toEqual({
        primaryOrigin: 'http://10.0.0.5:3000',
        availableLanUrls: ['http://10.0.0.5:3000'],
      });

      expect(resolveShareOrigin({ protocol: 'http:', hostname: host, origin }, [])).toEqual({
        primaryOrigin: origin,
        availableLanUrls: [],
      });
    }
  });
});
