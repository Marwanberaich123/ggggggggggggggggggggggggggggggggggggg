import type {CoinTransaction, TikTokProfile} from '../types.ts';

export const PRESET_AMOUNTS = [50, 110, 500, 1000, 2000, 5000] as const;
export const INITIAL_DEMO_BALANCE = 10000;
export const SAMPLE_HANDLES = ['tiktok', 'khaby.lame', 'mrbeast'] as const;

export const STORAGE_KEYS = {
  balance: 'tt_demo_coin_balance_v1',
  history: 'tt_demo_coin_history_v1',
} as const;

const AVATAR_PALETTES = [
  {bg: '#18181B', fg: '#F4F4F5'},
  {bg: '#1E293B', fg: '#E2E8F0'},
  {bg: '#334155', fg: '#F8FAFC'},
  {bg: '#27272A', fg: '#FDE68A'},
  {bg: '#1F2937', fg: '#F9FAFB'},
  {bg: '#3F3F46', fg: '#FEF3C7'},
] as const;

export function getAvatarPalette(seed: string) {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return AVATAR_PALETTES[Math.abs(hash) % AVATAR_PALETTES.length];
}

export function getInitials(displayName: string, username: string): string {
  const clean = (displayName || username || 'T').trim();
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

export function normalizeUsername(raw: string): string {
  const trimmed = raw.trim();
  const urlMatch = trimmed.match(/tiktok\.com\/@([a-zA-Z0-9._]+)/i);
  if (urlMatch?.[1]) {
    return urlMatch[1].toLowerCase();
  }
  return trimmed.replace(/^@+/, '').replace(/\s+/g, '').toLowerCase();
}

export function isValidUsername(username: string): boolean {
  return /^[a-zA-Z0-9._]{2,24}$/.test(username);
}

export function formatDisplayNameFromHandle(username: string): string {
  const parts = username
    .replace(/[._-]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return username;
  return parts
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export function createDemoProfile(username: string): TikTokProfile {
  return {
    username,
    displayName: formatDisplayNameFromHandle(username),
    avatarUrl: null,
    followers: null,
    verified: false,
    source: 'demo',
  };
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat('en-US').format(value);
}

export function formatCompactFollowers(count: number): string {
  if (count >= 1_000_000) {
    return `${(count / 1_000_000).toFixed(count >= 10_000_000 ? 0 : 1)}M`;
  }
  if (count >= 1_000) {
    return `${(count / 1_000).toFixed(count >= 10_000 ? 0 : 1)}K`;
  }
  return formatNumber(count);
}

export function formatTimeShort(iso: string): string {
  try {
    const date = new Date(iso);
    return new Intl.DateTimeFormat('ar', {
      hour: '2-digit',
      minute: '2-digit',
      day: 'numeric',
      month: 'short',
    }).format(date);
  } catch {
    return '';
  }
}

export function createReferenceCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = 'TT-';
  for (let i = 0; i < 6; i += 1) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

export function loadStoredBalance(): number {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEYS.balance);
    if (raw === null) return INITIAL_DEMO_BALANCE;
    const parsed = Number(raw);
    if (Number.isFinite(parsed) && parsed >= 0) {
      return Math.floor(parsed);
    }
  } catch {
    // Ignore storage errors
  }
  return INITIAL_DEMO_BALANCE;
}

export function loadStoredHistory(): CoinTransaction[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEYS.history);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is CoinTransaction =>
          item &&
          typeof item.id === 'string' &&
          typeof item.username === 'string' &&
          typeof item.displayName === 'string' &&
          typeof item.amount === 'number' &&
          typeof item.createdAt === 'string',
      )
      .slice(0, 50);
  } catch {
    return [];
  }
}

export function isSafeAvatarSrc(url: string | null | undefined): boolean {
  if (!url) return false;
  if (url.startsWith('/api/avatar-proxy?')) return true;
  if (url.startsWith('data:image/')) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}
