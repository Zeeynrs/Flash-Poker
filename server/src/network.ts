import os, { type NetworkInterfaceInfo } from 'node:os';

function isNonInternalIpv4(info: NetworkInterfaceInfo): boolean {
  const family = info.family as string | number;
  return (family === 'IPv4' || family === 4) && !info.internal && info.address.length > 0;
}

/**
 * Discover non-internal IPv4 LAN URLs where clients on the same local network can connect.
 */
export function getLanUrls(
  port: number,
  interfaces: NodeJS.Dict<NetworkInterfaceInfo[]> = os.networkInterfaces(),
): string[] {
  const urls = new Set<string>();

  for (const entries of Object.values(interfaces)) {
    if (!entries) {
      continue;
    }
    for (const info of entries) {
      if (isNonInternalIpv4(info)) {
        urls.add(`http://${info.address}:${port}`);
      }
    }
  }

  return [...urls];
}
