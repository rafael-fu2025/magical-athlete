import type { VoicePeerInfo } from '../lib/voice';

interface VoiceBarProps {
  joined: boolean;
  muted: boolean;
  peers: VoicePeerInfo[];
  error: string | null;
  onJoin: () => void;
  onLeave: () => void;
  onToggleMute: () => void;
}

export function VoiceBar({
  joined,
  muted,
  peers,
  error,
  onJoin,
  onLeave,
  onToggleMute,
}: VoiceBarProps) {
  return (
    <div className="flex items-center gap-2">
      {!joined ? (
        <button
          type="button"
          onClick={onJoin}
          className="ink-btn px-2.5 py-1 rounded-lg bg-white text-xs font-bold flex items-center gap-1.5"
          title="Join room voice chat"
        >
          <span>🎙️</span>
          <span className="hidden sm:inline">Voice{peers.length > 0 ? ` (${peers.length})` : ''}</span>
        </button>
      ) : (
        <div className="flex items-center gap-1.5 bg-kelly/15 border-2 border-ink rounded-lg px-2 py-1">
          <button
            type="button"
            onClick={onToggleMute}
            className="text-xs font-bold px-1.5 py-0.5 rounded bg-white border border-ink"
          >
            {muted ? '🔇 Muted' : '🎙️ Live'}
          </button>
          <span className="text-[11px] font-mono font-bold hidden sm:inline">
            {peers.length} in voice
          </span>
          <button
            type="button"
            onClick={onLeave}
            className="text-xs font-bold px-1.5 py-0.5 rounded bg-vermilion text-white border border-ink"
          >
            Leave
          </button>
        </div>
      )}
      {error && <span className="text-[11px] text-vermilion font-bold">{error}</span>}
    </div>
  );
}
