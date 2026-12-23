export interface PlayerProfile {
  name: string;
  avatarId: string;
  gamesPlayed: number;
  wins: number;
  totalPoints: number;
}

export interface SavedSession {
  roomCode: string;
  playerId: string;
}

const PROFILE_KEY = 'ma_player_profile';
const SESSION_KEY = 'ma_active_session';

export const AVATARS: Array<{ id: string; icon: string; label: string }> = [
  { id: 'rocket', icon: '🚀', label: 'Rocket' },
  { id: 'star', icon: '⭐', label: 'Star' },
  { id: 'bolt', icon: '⚡', label: 'Bolt' },
  { id: 'crown', icon: '👑', label: 'Crown' },
  { id: 'flame', icon: '🔥', label: 'Flame' },
  { id: 'dice', icon: '🎲', label: 'Dice' },
  { id: 'trophy', icon: '🏆', label: 'Trophy' },
  { id: 'flag', icon: '🏁', label: 'Checkered' },
];

export function getAvatarIcon(id: string): string {
  return AVATARS.find((a) => a.id === id)?.icon ?? '🏁';
}

export function loadProfile(): PlayerProfile {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PlayerProfile>;
      return {
        name: parsed.name || 'Racer',
        avatarId: parsed.avatarId || 'rocket',
        gamesPlayed: parsed.gamesPlayed ?? 0,
        wins: parsed.wins ?? 0,
        totalPoints: parsed.totalPoints ?? 0,
      };
    }
  } catch {
    // ignore
  }
  return { name: '', avatarId: 'rocket', gamesPlayed: 0, wins: 0, totalPoints: 0 };
}

export function saveProfile(profile: PlayerProfile): void {
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
  } catch {
    // ignore
  }
}

export function loadSession(): SavedSession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? (JSON.parse(raw) as SavedSession) : null;
  } catch {
    return null;
  }
}

export function saveSession(session: SavedSession | null): void {
  try {
    if (!session) localStorage.removeItem(SESSION_KEY);
    else localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    // ignore
  }
}
