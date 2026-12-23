import { useState } from 'react';
import {
  RACERS,
  type GameSettings,
  type PublicGameState,
  type RacerId,
  type TrackSchedulePreset,
} from '@magical-athlete/shared';
import { AVATARS, getAvatarIcon, type PlayerProfile } from '../lib/profile';
import { RacerCard } from './RacerCard';
import { sfx } from '../lib/sound';
import { SelectDropdown } from './SelectDropdown';
import { Tooltip } from './Tooltip';

const FEATURED_RACERS: RacerId[] = ['banana', 'leaptoad', 'centaur', 'legs'];

interface LobbyProps {
  state: PublicGameState | null;
  myPlayerId: string | null;
  profile: PlayerProfile;
  error: string | null;
  onUpdateProfile: (patch: Partial<PlayerProfile>) => void;
  onCreateRoom: (name: string, avatarId: string, autoBots?: number) => void;
  onJoinRoom: (roomCode: string, name: string, avatarId: string) => void;
  onAddBot: () => void;
  onRemoveBot: (botId: string) => void;
  onUpdateSettings: (patch: Partial<GameSettings>) => void;
  onStartGame: () => void;
  onLeaveRoom: () => void;
  onOpenRules: () => void;
}

export function Lobby({
  state,
  myPlayerId,
  profile,
  error,
  onUpdateProfile,
  onCreateRoom,
  onJoinRoom,
  onAddBot,
  onRemoveBot,
  onUpdateSettings,
  onStartGame,
  onLeaveRoom,
  onOpenRules,
}: LobbyProps) {
  const [name, setName] = useState(profile.name || '');
  const [avatarId, setAvatarId] = useState(profile.avatarId || 'rocket');
  const [joinCode, setJoinCode] = useState('');
  const [botCount, setBotCount] = useState(3);
  const [copied, setCopied] = useState(false);

  const handleSaveIdentity = (nextName: string, nextAvatar: string) => {
    onUpdateProfile({ name: nextName.trim() || 'Racer', avatarId: nextAvatar });
  };

  // Room Staging View (in a room, waiting in LOBBY)
  if (state && state.phase === 'LOBBY') {
    const isHost = state.hostId === myPlayerId;
    const canStart = state.players.length >= 2 && state.players.length <= 6;

    return (
      <div className="min-h-dvh flex flex-col">
        <div className="h-2 cmyk-stripe border-b-2 border-ink" />
        <main className="flex-1 max-w-4xl w-full mx-auto px-4 py-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-mono font-bold uppercase tracking-wider text-ink/60">
                Paddock Staging Room
              </p>
              <h1 className="font-display text-2xl sm:text-3xl tracking-tight">MAGICAL ATHLETE</h1>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onOpenRules}
                className="ink-btn px-3 py-1.5 rounded-xl bg-white text-xs font-bold"
              >
                📖 Rules &amp; 36 Racers
              </button>
              <button
                type="button"
                onClick={onLeaveRoom}
                className="ink-btn px-3 py-1.5 rounded-xl bg-vermilion text-white text-xs font-bold"
              >
                Leave
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-5 gap-5">
            {/* Left: Room Code & Roster */}
            <div className="md:col-span-3 ink-card bg-white rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between gap-3 pb-3 border-b-2 border-ink/15">
                <div>
                  <p className="text-[11px] font-mono font-bold uppercase text-ink/60">Room Code</p>
                  <p className="font-display text-3xl tracking-widest">{state.roomCode}</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(state.roomCode);
                    setCopied(true);
                    sfx.click();
                    setTimeout(() => setCopied(false), 1600);
                  }}
                  className="ink-btn px-3 py-2 rounded-xl bg-marigold text-xs font-mono font-bold uppercase"
                >
                  {copied ? 'Copied!' : 'Copy Code'}
                </button>
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <h2 className="font-display text-sm uppercase">
                    Racers in Paddock ({state.players.length}/6)
                  </h2>
                  {isHost && state.players.length < 6 && (
                    <button
                      type="button"
                      onClick={() => {
                        sfx.click();
                        onAddBot();
                      }}
                      className="ink-btn px-2.5 py-1 rounded-lg bg-cobalt text-white text-xs font-bold"
                    >
                      + Add Bot
                    </button>
                  )}
                </div>

                <div className="space-y-2">
                  {state.players.map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center justify-between px-3 py-2 rounded-xl bg-paper border-2 border-ink"
                    >
                      <div className="flex items-center gap-2.5">
                        <span
                          className="w-8 h-8 rounded-full border-2 border-ink flex items-center justify-center bg-white text-base"
                          style={{ boxShadow: `0 0 0 2px ${p.color}` }}
                        >
                          {getAvatarIcon(p.avatarId)}
                        </span>
                        <div>
                          <div className="flex items-center gap-1.5">
                            <span className="font-bold text-sm">{p.name}</span>
                            {p.id === state.hostId && (
                              <span className="text-[10px] font-mono font-bold uppercase px-1.5 py-0.5 rounded bg-marigold border border-ink">
                                Host
                              </span>
                            )}
                            {p.isBot && (
                              <span className="text-[10px] font-mono font-bold uppercase px-1.5 py-0.5 rounded bg-cobalt/20 border border-ink">
                                Bot
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                      {isHost && p.isBot && (
                        <button
                          type="button"
                          onClick={() => onRemoveBot(p.id)}
                          className="text-xs font-mono font-bold text-vermilion hover:underline"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Right: Match Settings & Start */}
            <div className="md:col-span-2 ink-card bg-white rounded-2xl p-5 flex flex-col justify-between space-y-4">
              <div className="space-y-4">
                <h2 className="font-display text-sm uppercase border-b-2 border-ink/15 pb-2">
                  Championship Settings
                </h2>

                <div>
                  <label className="block text-xs font-mono font-bold uppercase text-ink/70 mb-1.5">
                    4-Race Track Schedule
                  </label>
                  <SelectDropdown<TrackSchedulePreset>
                    disabled={!isHost}
                    ariaLabel="4-Race Track Schedule"
                    value={state.settings.trackSchedule}
                    onChange={(trackSchedule) => onUpdateSettings({ trackSchedule })}
                    options={[
                      {
                        value: 'standard',
                        label: 'Official: Mild → Wild → Mild → Wild',
                        badge: 'CMYK',
                        description: 'Alternating Mild Mile and Wild Wilds tracks',
                      },
                      {
                        value: 'wild_first',
                        label: 'Wild First: Wild → Mild → Wild → Mild',
                        badge: 'WILD',
                        description: 'Kick off Race 1 with hazards & arrows immediately',
                      },
                      {
                        value: 'all_mild',
                        label: 'All Mild Mile (4x)',
                        badge: 'PURE',
                        description: 'Pure racer powers with no track hazards',
                      },
                      {
                        value: 'all_wild',
                        label: 'All Wild Wilds (4x Chaos)',
                        badge: 'CHAOS',
                        description: 'Maximum trips, boost arrows, and bonus stars',
                      },
                    ]}
                  />
                </div>

                {state.players.length === 3 && (
                  <label className="flex items-start gap-2.5 p-2.5 rounded-xl bg-paper border-2 border-ink cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={!isHost}
                      checked={state.settings.doubleRacerThreePlayer}
                      onChange={(e) =>
                        onUpdateSettings({ doubleRacerThreePlayer: e.target.checked })
                      }
                      className="mt-0.5 accent-ink"
                    />
                    <span className="text-xs leading-snug">
                      <strong>3-Player Double Racer Variant</strong> — draft 8 racers and run 2 per race (official p.26).
                    </span>
                  </label>
                )}

                {state.players.length === 2 && (
                  <p className="text-xs bg-marigold/25 border border-ink rounded-xl p-2.5 leading-snug">
                    <strong>2-Player Variant active:</strong> Each player drafts 8 racers (ABBAABBA) and races 2 racers per race!
                  </p>
                )}
              </div>

              {error && (
                <p className="text-xs font-bold text-vermilion bg-vermilion/10 border border-vermilion rounded-lg px-3 py-2">
                  {error}
                </p>
              )}

              {isHost ? (
                <button
                  type="button"
                  disabled={!canStart}
                  onClick={() => {
                    sfx.draft();
                    onStartGame();
                  }}
                  className="ink-btn w-full py-3 rounded-xl bg-kelly text-white font-display text-base tracking-wide disabled:opacity-45"
                >
                  {canStart ? 'START SNAKE DRAFT 🏁' : 'Need 2–6 Players'}
                </button>
              ) : (
                <p className="text-xs font-mono text-center text-ink/70 py-2">
                  Waiting for host to start the championship...
                </p>
              )}
            </div>
          </div>
        </main>
      </div>
    );
  }

  // Landing / Create / Join View
  return (
    <div className="min-h-dvh flex flex-col">
      <div className="h-2.5 cmyk-stripe border-b-2 border-ink" />
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 py-6 sm:py-10 space-y-8">
        {/* Masthead */}
        <header className="flex flex-wrap items-end justify-between gap-4 border-b-2 border-ink pb-5">
          <div>
            <p className="text-xs font-mono font-bold uppercase tracking-widest text-vermilion mb-1">
              36 Unfair Racers · 4 Chaotic Races · 2–6 Players
            </p>
            <h1 className="font-display text-4xl sm:text-6xl tracking-tight leading-none">
              MAGICAL ATHLETE
            </h1>
          </div>
          <div className="flex items-center gap-2">
            {profile.gamesPlayed > 0 && (
              <div className="px-3 py-1.5 rounded-xl bg-white border-2 border-ink text-xs font-mono font-bold">
                🏆 {profile.wins}W · {profile.gamesPlayed}G · {profile.totalPoints} pts
              </div>
            )}
            <button
              type="button"
              onClick={onOpenRules}
              className="ink-btn px-3.5 py-2 rounded-xl bg-white text-xs font-bold"
            >
              📖 Rules &amp; 36 Racers
            </button>
          </div>
        </header>

        {/* Main Split: Identity + Play Modes */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <section className="lg:col-span-5 ink-card bg-white rounded-2xl p-5 space-y-5">
            <div>
              <label className="block text-xs font-mono font-bold uppercase text-ink/70 mb-1.5">
                Your Racer Handle
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Enter your name"
                maxLength={20}
                className="w-full px-3.5 py-2.5 rounded-xl border-2 border-ink bg-paper text-sm font-bold focus:outline-none focus:bg-white"
              />
            </div>

            <div>
              <label className="block text-xs font-mono font-bold uppercase text-ink/70 mb-1.5">
                Avatar Emblem
              </label>
              <div className="grid grid-cols-4 sm:grid-cols-8 lg:grid-cols-4 gap-2">
                {AVATARS.map((av) => (
                  <Tooltip key={av.id} content={av.label} className="flex w-full">
                    <button
                      type="button"
                      onClick={() => {
                        setAvatarId(av.id);
                        sfx.click();
                      }}
                      className={[
                        'w-full py-2 rounded-xl border-2 text-lg flex items-center justify-center transition-transform',
                        avatarId === av.id
                          ? 'bg-marigold border-ink shadow-[2px_2px_0_#111114] -translate-y-0.5'
                          : 'bg-paper border-ink/25 hover:border-ink',
                      ].join(' ')}
                    >
                      {av.icon}
                    </button>
                  </Tooltip>
                ))}
              </div>
            </div>

            {error && (
              <p className="text-xs font-bold text-vermilion bg-vermilion/10 border border-vermilion rounded-xl px-3 py-2">
                {error}
              </p>
            )}

            <div className="space-y-3 pt-1">
              <button
                type="button"
                onClick={() => {
                  const clean = name.trim() || 'Racer';
                  handleSaveIdentity(clean, avatarId);
                  sfx.click();
                  onCreateRoom(clean, avatarId);
                }}
                className="ink-btn w-full py-3 rounded-xl bg-vermilion text-white font-display text-base tracking-wide"
              >
                CREATE MULTIPLAYER ROOM
              </button>

              {/* Solo vs Bots Quick Start */}
              <div className="flex items-center gap-2">
                <SelectDropdown<number>
                  ariaLabel="Number of AI Bots"
                  className="w-36 shrink-0"
                  value={botCount}
                  onChange={(val) => setBotCount(val)}
                  options={[
                    { value: 1, label: '1 Bot (2P)', description: 'Double-racer duel' },
                    { value: 2, label: '2 Bots (3P)', description: '3-player sprint' },
                    { value: 3, label: '3 Bots (4P)', description: 'Classic 4-player chaos' },
                    { value: 4, label: '4 Bots (5P)', description: 'Crowded track' },
                    { value: 5, label: '5 Bots (6P)', description: 'Full 6-player stadium' },
                  ]}
                />
                <button
                  type="button"
                  onClick={() => {
                    const clean = name.trim() || 'Racer';
                    handleSaveIdentity(clean, avatarId);
                    sfx.draft();
                    onCreateRoom(clean, avatarId, botCount);
                  }}
                  className="ink-btn flex-1 py-2.5 rounded-xl bg-marigold text-ink font-display text-sm tracking-wide"
                >
                  SOLO VS. BOTS ⚡
                </button>
              </div>

              {/* Join 4-letter code */}
              <div className="flex items-center gap-2 pt-2 border-t-2 border-ink/10">
                <input
                  type="text"
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase().slice(0, 4))}
                  placeholder="CODE"
                  maxLength={4}
                  className="w-28 px-3 py-2.5 rounded-xl border-2 border-ink bg-paper font-mono text-sm font-bold uppercase tracking-widest text-center focus:outline-none focus:bg-white"
                />
                <button
                  type="button"
                  disabled={joinCode.trim().length < 4}
                  onClick={() => {
                    const clean = name.trim() || 'Racer';
                    handleSaveIdentity(clean, avatarId);
                    sfx.click();
                    onJoinRoom(joinCode.trim(), clean, avatarId);
                  }}
                  className="ink-btn flex-1 py-2.5 rounded-xl bg-cobalt text-white font-display text-sm tracking-wide disabled:opacity-45"
                >
                  JOIN ROOM
                </button>
              </div>
            </div>
          </section>

          {/* Right: Featured Racers Showcase */}
          <section className="lg:col-span-7 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-sm uppercase tracking-wider text-ink/75">
                Meet 4 of the 36 Chaotic Racers
              </h2>
              <button
                type="button"
                onClick={onOpenRules}
                className="text-xs font-mono font-bold underline hover:text-vermilion"
              >
                View all {Object.keys(RACERS).length} →
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {FEATURED_RACERS.map((rid) => (
                <RacerCard key={rid} racerId={rid} />
              ))}
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
