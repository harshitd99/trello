import { isIP } from 'node:net';

export interface ValidateWebhookUrlOptions {
  requireHttps?: boolean;
}

export type WebhookUrlValidationResult =
  | { valid: true; url: URL; hostname: string; ipVersion: 0 | 4 | 6 }
  | { valid: false; message: string };

const BLOCKED_EXACT_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata',
  'metadata.goog',
  'metadata.google.internal',
  'instance-data',
  'host.docker.internal',
]);

const BLOCKED_HOSTNAME_SUFFIXES = ['.localhost', '.local', '.internal', '.arpa'];

function parseIpv4ToUint32(ip: string): number | null {
  const parts = ip.split('.');
  if (parts.length !== 4) {
    return null;
  }

  let value = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) {
      return null;
    }
    const octet = Number(part);
    if (octet < 0 || octet > 255) {
      return null;
    }
    value = ((value << 8) | octet) >>> 0;
  }

  return value;
}

function isBlockedIpv4(ip: string): boolean {
  const addr = parseIpv4ToUint32(ip);
  if (addr === null) {
    return true;
  }

  const first = (addr >>> 24) & 0xff;
  const second = (addr >>> 16) & 0xff;
  const third = (addr >>> 8) & 0xff;

  if (first === 0) return true; // 0.0.0.0/8 ("this" network)
  if (first === 10) return true; // 10.0.0.0/8 (RFC1918)
  if (first === 100 && second >= 64 && second <= 127) return true; // 100.64.0.0/10 (CGNAT)
  if (first === 127) return true; // 127.0.0.0/8 (loopback)
  if (first === 169 && second === 254) return true; // 169.254.0.0/16 (link-local / cloud IMDS)
  if (first === 172 && second >= 16 && second <= 31) return true; // 172.16.0.0/12 (RFC1918)
  if (first === 192 && second === 0 && third === 0) return true; // 192.0.0.0/24
  if (first === 192 && second === 0 && third === 2) return true; // 192.0.2.0/24 (TEST-NET-1)
  if (first === 192 && second === 168) return true; // 192.168.0.0/16 (RFC1918)
  if (first === 198 && (second === 18 || second === 19)) return true; // 198.18.0.0/15
  if (first === 198 && second === 51 && third === 100) return true; // 198.51.100.0/24 (TEST-NET-2)
  if (first === 203 && second === 0 && third === 113) return true; // 203.0.113.0/24 (TEST-NET-3)
  if (first >= 224) return true; // 224.0.0.0/4 multicast + 240.0.0.0/4 reserved/broadcast

  return false;
}

function expandIpv6ToWords(ip: string): number[] | null {
  const withoutZone = ip.split('%')[0] ?? ip;
  const halves = withoutZone.split('::');
  if (halves.length > 2) {
    return null;
  }

  const parseSegmentList = (segment: string): number[] | null => {
    if (!segment) {
      return [];
    }
    const parts = segment.split(':');
    const words: number[] = [];

    for (let i = 0; i < parts.length; i += 1) {
      const part = parts[i]!;
      if (part.includes('.')) {
        if (i !== parts.length - 1) {
          return null;
        }
        const ipv4 = parseIpv4ToUint32(part);
        if (ipv4 === null) {
          return null;
        }
        words.push((ipv4 >>> 16) & 0xffff, ipv4 & 0xffff);
      } else {
        if (!/^[0-9a-f]{1,4}$/i.test(part)) {
          return null;
        }
        words.push(Number.parseInt(part, 16));
      }
    }

    return words;
  };

  const left = parseSegmentList(halves[0] ?? '');
  if (left === null) {
    return null;
  }

  if (halves.length === 1) {
    return left.length === 8 ? left : null;
  }

  const right = parseSegmentList(halves[1] ?? '');
  if (right === null) {
    return null;
  }

  const missing = 8 - (left.length + right.length);
  if (missing < 1) {
    return null;
  }

  return [...left, ...new Array<number>(missing).fill(0), ...right];
}

function wordsToIpv4(high: number, low: number): string {
  return `${(high >>> 8) & 0xff}.${high & 0xff}.${(low >>> 8) & 0xff}.${low & 0xff}`;
}

function isBlockedIpv6(ip: string): boolean {
  const words = expandIpv6ToWords(ip);
  if (!words) {
    return true;
  }

  const allZeroPrefix6 =
    words[0] === 0 && words[1] === 0 && words[2] === 0 && words[3] === 0 && words[4] === 0;

  // Unspecified (::) and loopback (::1)
  if (allZeroPrefix6 && words[5] === 0 && words[6] === 0 && (words[7] === 0 || words[7] === 1)) {
    return true;
  }

  // IPv4-mapped (::ffff:0:0/96) and IPv4-compatible (::/96)
  if (allZeroPrefix6 && (words[5] === 0xffff || words[5] === 0)) {
    return isBlockedIpv4(wordsToIpv4(words[6]!, words[7]!));
  }

  // NAT64 (64:ff9b::/96 and 64:ff9b:1::/48)
  if (
    words[0] === 0x0064 &&
    words[1] === 0xff9b &&
    words[2] === 0 &&
    words[3] === 0 &&
    words[4] === 0 &&
    words[5] === 0
  ) {
    return isBlockedIpv4(wordsToIpv4(words[6]!, words[7]!));
  }
  if (words[0] === 0x0064 && words[1] === 0xff9b && words[2] === 0x0001) {
    return true;
  }

  // 6to4 (2002::/16) can encapsulate private/loopback IPv4 in words[1..2]
  if (words[0] === 0x2002) {
    return true;
  }

  // Teredo (2001::/32)
  if (words[0] === 0x2001 && words[1] === 0) {
    return true;
  }

  // Deprecated IPv6 site-local (fec0::/10)
  if ((words[0]! & 0xffc0) === 0xfec0) {
    return true;
  }

  // Unique local addresses fc00::/7 (includes fd00:ec2::254 AWS IPv6 IMDS)
  if ((words[0]! & 0xfe00) === 0xfc00) {
    return true;
  }

  // Link-local fe80::/10
  if ((words[0]! & 0xffc0) === 0xfe80) {
    return true;
  }

  // Multicast ff00::/8
  if ((words[0]! & 0xff00) === 0xff00) {
    return true;
  }

  // Discard prefix 100::/64
  if (words[0] === 0x0100 && words[1] === 0 && words[2] === 0 && words[3] === 0) {
    return true;
  }

  // Documentation 2001:db8::/32
  if (words[0] === 0x2001 && words[1] === 0x0db8) {
    return true;
  }

  return false;
}

/**
 * Returns true when an IPv4 or IPv6 address belongs to a loopback, private,
 * link-local, metadata, multicast, or reserved range unsafe for outbound webhooks.
 */
export function isBlockedWebhookIpAddress(rawIp: string): boolean {
  const bare =
    rawIp
      .trim()
      .replace(/^\[|\]$/g, '')
      .split('%')[0] ?? '';
  const version = isIP(bare);
  if (version === 4) {
    return isBlockedIpv4(bare);
  }
  if (version === 6) {
    return isBlockedIpv6(bare);
  }
  return true;
}

/**
 * Validates an outbound error-tracking webhook URL against SSRF risks.
 */
export function validateWebhookUrl(
  rawUrl: string,
  options: ValidateWebhookUrlOptions = {},
): WebhookUrlValidationResult {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { valid: false, message: 'ERROR_TRACKING_WEBHOOK_URL must be a valid URL' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return {
      valid: false,
      message: 'ERROR_TRACKING_WEBHOOK_URL must use http:// or https://',
    };
  }

  if (options.requireHttps && parsed.protocol !== 'https:') {
    return {
      valid: false,
      message: 'ERROR_TRACKING_WEBHOOK_URL must use https:// in production',
    };
  }

  if (parsed.username !== '' || parsed.password !== '') {
    return {
      valid: false,
      message: 'ERROR_TRACKING_WEBHOOK_URL must not contain embedded credentials',
    };
  }

  const bareHost = parsed.hostname
    .replace(/^\[|\]$/g, '')
    .replace(/\.+$/, '')
    .toLowerCase();
  if (!bareHost) {
    return {
      valid: false,
      message: 'ERROR_TRACKING_WEBHOOK_URL must include a valid hostname',
    };
  }

  if (
    BLOCKED_EXACT_HOSTNAMES.has(bareHost) ||
    BLOCKED_HOSTNAME_SUFFIXES.some((suffix) => bareHost.endsWith(suffix))
  ) {
    return {
      valid: false,
      message:
        'ERROR_TRACKING_WEBHOOK_URL must not target localhost, .local, .internal, or metadata hostnames',
    };
  }

  const rawIpVersion = isIP(bareHost);
  const ipVersion: 0 | 4 | 6 = rawIpVersion === 4 ? 4 : rawIpVersion === 6 ? 6 : 0;
  if (ipVersion !== 0 && isBlockedWebhookIpAddress(bareHost)) {
    return {
      valid: false,
      message:
        'ERROR_TRACKING_WEBHOOK_URL must not target loopback, private, link-local, or reserved IP addresses',
    };
  }

  return {
    valid: true,
    url: parsed,
    hostname: bareHost,
    ipVersion,
  };
}
