export type AvatarTone = 'indigo' | 'blue' | 'emerald' | 'amber' | 'rose' | 'violet';

const AVATAR_TONES: AvatarTone[] = ['indigo', 'blue', 'emerald', 'amber', 'rose', 'violet'];

export function getAvatarTone(seed: string): AvatarTone {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return AVATAR_TONES[hash % AVATAR_TONES.length] ?? 'indigo';
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) {
    return '?';
  }
  if (parts.length === 1) {
    return parts[0]!.slice(0, 2).toUpperCase();
  }
  return `${parts[0]![0] ?? ''}${parts[parts.length - 1]![0] ?? ''}`.toUpperCase();
}

const BOARD_ACCENTS = [
  { gradient: 'linear-gradient(135deg, #4f46e5 0%, #2563eb 100%)', solid: '#4f46e5' },
  { gradient: 'linear-gradient(135deg, #0284c7 0%, #2563eb 100%)', solid: '#0284c7' },
  { gradient: 'linear-gradient(135deg, #7c3aed 0%, #4f46e5 100%)', solid: '#7c3aed' },
  { gradient: 'linear-gradient(135deg, #059669 0%, #0d9488 100%)', solid: '#059669' },
  { gradient: 'linear-gradient(135deg, #d97706 0%, #ea580c 100%)', solid: '#d97706' },
  { gradient: 'linear-gradient(135deg, #db2777 0%, #9333ea 100%)', solid: '#db2777' },
] as const;

export function getBoardAccent(seed: string): { gradient: string; solid: string } {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return BOARD_ACCENTS[hash % BOARD_ACCENTS.length] ?? BOARD_ACCENTS[0];
}

export function formatRelativeTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso.slice(0, 10);
  }
  const diffSeconds = Math.round((Date.now() - date.getTime()) / 1000);
  if (diffSeconds < 60) {
    return 'Just now';
  }
  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) {
    return `${diffMinutes}m ago`;
  }
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) {
    return `${diffHours}h ago`;
  }
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) {
    return `${diffDays}d ago`;
  }
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

export function formatTimeOfDay(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso.slice(11, 16);
  }
  return date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

export type DateBucket = 'Today' | 'Yesterday' | 'Earlier';

export function getDateBucket(iso: string): DateBucket {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return 'Earlier';
  }
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfYesterday = startOfToday - 24 * 60 * 60 * 1000;
  const target = date.getTime();
  if (target >= startOfToday) {
    return 'Today';
  }
  if (target >= startOfYesterday) {
    return 'Yesterday';
  }
  return 'Earlier';
}
