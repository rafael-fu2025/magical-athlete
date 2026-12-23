import { useEffect, useRef, useState } from 'react';
import {
  RACERS,
  TRACKS,
  racersPerRaceForPlayer,
  type ChatMessage,
  type GameAction,
  type PublicGameState,
  type RacerId,
} from '@magical-athlete/shared';
import { DraftBoard } from './DraftBoard';
import { TrackBoard } from './TrackBoard';
import { RacerCard } from './RacerCard';
import { ChatPanel } from './ChatPanel';
import { VoiceBar } from './VoiceBar';
import { Dice3D } from './Dice3D';
import { ConfettiOverlay } from './ConfettiOverlay';
import { getAvatarIcon } from '../lib/profile';
import { isSfxMuted, sfx, toggleSfxMute } from '../lib/sound';
import { useVoiceChat } from '../lib/voice';

interface GameTableProps {
  state: PublicGameState;
  myPlayerId: string;
  chat: ChatMessage[];
  error: string | null;
  onAction: (action: GameAction) => void;
  onSendChat: (text: string) => void;
  onLeaveRoom: () => void;
  onOpenRules: () => void;
}

export function GameTable({
  state,
  myPlayerId,
  chat,
  error,
  onAction,
  onSendChat,
  onLeaveRoom,
  onOpenRules,
}: GameTableProps) {
  const [selectedPicks, setSelectedPicks] = useState<RacerId[]>([]);
  const [muted, setMuted] = useState(isSfxMuted());
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const [diceRollKey, setDiceRollKey] = useState(0);
  const [diceRolling, setDiceRolling] = useState(false);
  const [confettiKey, setConfettiKey] = useState(0);
  const [confettiGrand, setConfettiGrand] = useState(false);

  const lastRollSigRef = useRef<string>('');

  const voice = useVoiceChat(true);

  const me = state.players.find((p) => p.id === myPlayerId);
  const isHost = state.hostId === myPlayerId;
  const neededPicks = racersPerRaceForPlayer(
    state as unknown as Parameters<typeof racersPerRaceForPlayer>[0],
  );

  useEffect(() => {
    setSelectedPicks([]);
    if (state.phase !== 'RACING') setDiceRolling(false);
  }, [state.phase, state.raceNumber]);

  // Trigger Three.js 3D dice tumble whenever any player or bot rolls
  useEffect(() => {
    if (!state.lastDieRoll) return;
    const latestLogId = state.log[state.log.length - 1]?.id ?? '';
    const sig = `${state.lastDieRoll.value}-${state.lastDieRoll.racerInstanceId}-${latestLogId}`;
    if (sig !== lastRollSigRef.current) {
      lastRollSigRef.current = sig;
      setDiceRolling(true);
      setDiceRollKey((k) => k + 1);
      sfx.roll();
    }
  }, [state.lastDieRoll, state.log]);



  // Countdown timer display
  useEffect(() => {
    if (!state.turnDeadlineAt) {
      setSecondsLeft(null);
      return;
    }
    const update = () => {
      const rem = Math.max(0, Math.ceil((state.turnDeadlineAt! - Date.now()) / 1000));
      setSecondsLeft(rem);
    };
    update();
    const id = setInterval(update, 500);
    return () => clearInterval(id);
  }, [state.turnDeadlineAt]);

  // Trigger sound effects + grand confetti on race summary / game over
  useEffect(() => {
    if (state.phase === 'RACE_SUMMARY' || state.phase === 'GAME_OVER') {
      sfx.finish();
      setConfettiGrand(true);
      setConfettiKey((k) => k + 1);
    }
  }, [state.phase]);

  const activePlayerId = state.turnOrder[state.currentTurnPlayerIndex];
  const activePlayer = state.players.find((p) => p.id === activePlayerId);
  const activeRacer = state.activeRacers.find(
    (r) => r.instanceId === state.currentTurnRacerInstanceId,
  );
  const isMyTurnToRoll =
    state.phase === 'RACING' && !state.pendingChoice && activePlayerId === myPlayerId;
  const isMyPendingChoice = state.pendingChoice?.playerId === myPlayerId;

  const sortedStandings = [...state.players].sort((a, b) => b.points - a.points);
  const latestLog = state.log[state.log.length - 1];

  const handleRollDie = () => {
    if (!isMyTurnToRoll || diceRolling) return;
    onAction({ type: 'ROLL_DIE' });
  };

  const togglePick = (rid: RacerId) => {
    setSelectedPicks((prev) => {
      if (prev.includes(rid)) return prev.filter((x) => x !== rid);
      if (prev.length >= neededPicks) {
        return [...prev.slice(1), rid];
      }
      return [...prev, rid];
    });
  };

  return (
    <div className="min-h-dvh flex flex-col pb-safe">
      <ConfettiOverlay burstKey={confettiKey} grand={confettiGrand} />
      <div className="h-2 cmyk-stripe border-b-2 border-ink" />

      {/* Top Match Bar */}
      <header className="bg-white border-b-2 border-ink px-3 sm:px-5 py-2.5">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="font-display text-base sm:text-lg tracking-tight truncate">
              MAGICAL ATHLETE
            </span>
            <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-paper border-2 border-ink">
              {state.roomCode}
            </span>
            {state.raceNumber > 0 && (
              <span className="hidden sm:inline font-mono text-xs font-bold px-2 py-0.5 rounded bg-marigold border-2 border-ink">
                Race {state.raceNumber}/4 · {TRACKS[state.currentTrack].name}
              </span>
            )}
            {secondsLeft !== null && (
              <span
                className={[
                  'font-mono text-xs font-bold px-2 py-0.5 rounded border-2 border-ink',
                  secondsLeft <= 10 ? 'bg-vermilion text-white animate-pulse' : 'bg-paper',
                ].join(' ')}
              >
                ⏱ {secondsLeft}s
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <VoiceBar
              joined={voice.joined}
              muted={voice.muted}
              peers={voice.peers}
              error={voice.error}
              onJoin={voice.joinVoice}
              onLeave={voice.leaveVoice}
              onToggleMute={voice.toggleMute}
            />
            <button
              type="button"
              onClick={() => setMuted(toggleSfxMute())}
              className="ink-btn px-2.5 py-1 rounded-lg bg-white text-xs font-bold"
              title="Toggle Sound Effects"
            >
              {muted ? '🔇' : '🔊'}
            </button>
            <button
              type="button"
              onClick={onOpenRules}
              className="ink-btn px-2.5 py-1 rounded-lg bg-white text-xs font-bold"
            >
              📖 <span className="hidden sm:inline">Rules</span>
            </button>
            <button
              type="button"
              onClick={onLeaveRoom}
              className="ink-btn px-2.5 py-1 rounded-lg bg-vermilion text-white text-xs font-bold"
            >
              Leave
            </button>
          </div>
        </div>
      </header>

      {error && (
        <div className="max-w-7xl w-full mx-auto px-4 pt-3">
          <div className="px-3 py-2 rounded-xl bg-vermilion/15 border-2 border-vermilion text-xs font-bold text-vermilion">
            {error}
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-5 py-4 space-y-4">
        {/* PHASE 1: SNAKE DRAFT */}
        {state.phase === 'DRAFTING' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            <div className="lg:col-span-9">
              <DraftBoard
                state={state}
                myPlayerId={myPlayerId}
                onDraftPick={(racerId) => {
                  sfx.cardFlip();
                  onAction({ type: 'DRAFT_PICK', racerId });
                }}
              />
            </div>
            <div className="lg:col-span-3">
              <ChatPanel log={state.log} chat={chat} onSendChat={onSendChat} />
            </div>
          </div>
        )}

        {/* PHASE 2: SIMULTANEOUS SECRET RACER PICK */}
        {state.phase === 'RACE_PICK' && me && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            <div className="lg:col-span-9 space-y-4">
              <div className="ink-card bg-white rounded-2xl p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-mono font-bold uppercase text-vermilion">
                      Race {state.raceNumber} of 4 · {TRACKS[state.currentTrack].name}
                    </p>
                    <h2 className="font-display text-2xl">
                      Pick {neededPicks} Racer{neededPicks > 1 ? 's' : ''} in Secret
                    </h2>
                    <p className="text-xs text-ink/70 mt-0.5">
                      🥇 1st: <strong>{state.goldStack[0]} pts</strong> · 🥈 2nd:{' '}
                      <strong>{state.silverStack[0]} pts</strong> · Later races are worth more!
                    </p>
                  </div>

                  {!me.hasPickedForRace ? (
                    <button
                      type="button"
                      disabled={selectedPicks.length !== neededPicks}
                      onClick={() => {
                        sfx.draft();
                        onAction({ type: 'RACE_PICK_SUBMIT', racerIds: selectedPicks });
                      }}
                      className="ink-btn px-5 py-2.5 rounded-xl bg-kelly text-white font-display text-sm disabled:opacity-45"
                    >
                      LOCK IN RACER{neededPicks > 1 ? 'S' : ''} ✓
                    </button>
                  ) : (
                    <span className="px-3 py-1.5 rounded-xl bg-marigold border-2 border-ink font-mono text-xs font-bold">
                      Locked in! Waiting for others...
                    </span>
                  )}
                </div>

                {/* Lock-in status pills */}
                <div className="flex flex-wrap gap-2">
                  {state.players.map((p) => (
                    <div
                      key={p.id}
                      className={[
                        'px-2.5 py-1 rounded-lg border-2 text-xs font-bold flex items-center gap-1.5',
                        p.hasPickedForRace
                          ? 'bg-kelly/20 border-ink'
                          : 'bg-paper border-ink/30 text-ink/60',
                      ].join(' ')}
                    >
                      <span>{p.hasPickedForRace ? '✓' : '…'}</span>
                      <span>{p.name}</span>
                    </div>
                  ))}
                </div>

                {/* Remaining Hand */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
                  {me.hand.map((rid) => (
                    <RacerCard
                      key={rid}
                      racerId={rid}
                      selected={selectedPicks.includes(rid)}
                      disabled={me.hasPickedForRace}
                      onClick={
                        !me.hasPickedForRace
                          ? () => {
                              sfx.cardFlip();
                              togglePick(rid);
                            }
                          : undefined
                      }
                    />
                  ))}
                </div>
              </div>
            </div>
            <div className="lg:col-span-3 space-y-4">
              <ChatPanel log={state.log} chat={chat} onSendChat={onSendChat} />
            </div>
          </div>
        )}

        {/* PHASE 3 & 4: PRE_RACE & RACING */}
        {(state.phase === 'PRE_RACE' || state.phase === 'RACING') && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            <div className="lg:col-span-9 space-y-4">
              {/* Oval Stadium Racetrack with Center Action Infield & Three.js 3D Die */}
              <TrackBoard
                state={state}
                diceRolling={diceRolling}
                onRacerFinishedAnimation={() => {
                  setConfettiGrand(false);
                  setConfettiKey((k) => k + 1);
                  sfx.finish();
                }}
              >
                <div className="flex items-center justify-center gap-3 sm:gap-5 px-2">
                  {/* Interactive Three.js 3D Die */}
                  <Dice3D
                    value={state.lastDieRoll?.value ?? 6}
                    rollKey={diceRollKey}
                    canRoll={isMyTurnToRoll && !diceRolling}
                    onRollClick={handleRollDie}
                    onRollComplete={() => setDiceRolling(false)}
                    size={96}
                  />

                  <div className="flex flex-col items-center sm:items-start text-center sm:text-left gap-1.5 min-w-0 flex-1 max-w-lg">
                    {/* Live Comic Event Ticker */}
                    {latestLog && (
                      <div
                        key={latestLog.id}
                        className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white border-2 border-ink text-[11px] font-semibold text-ink max-w-full truncate animate-ticker"
                        title={latestLog.text}
                      >
                        <span className="truncate">{latestLog.text}</span>
                      </div>
                    )}

                    {isMyTurnToRoll && activeRacer ? (
                      <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2.5">
                        <p className="text-xs font-bold">
                          Your turn with {RACERS[activeRacer.racerId].badge}{' '}
                          {RACERS[activeRacer.racerId].name}!
                        </p>
                        <button
                          type="button"
                          disabled={diceRolling}
                          onClick={handleRollDie}
                          className="ink-btn px-5 py-2 rounded-xl bg-vermilion text-white font-display text-sm tracking-wide disabled:opacity-50"
                        >
                          {diceRolling ? '🎲 ROLLING...' : '🎲 ROLL DIE'}
                        </button>
                      </div>
                    ) : state.pendingChoice ? (
                      <div className="w-full">
                        <p className="text-xs font-bold mb-1.5">{state.pendingChoice.prompt}</p>
                        {isMyPendingChoice ? (
                          <div className="flex flex-wrap justify-center sm:justify-start gap-1.5">
                            {(state.pendingChoice.options ?? []).map((opt) => (
                              <button
                                key={opt.id}
                                type="button"
                                title={opt.detail}
                                onClick={() => {
                                  if (opt.id === 'roll') sfx.roll();
                                  else sfx.power();
                                  onAction({
                                    type: 'RESOLVE_CHOICE',
                                    choiceId: state.pendingChoice!.id,
                                    optionId: opt.id,
                                  });
                                }}
                                className={[
                                  'ink-btn px-3 py-1 rounded-xl text-xs font-bold',
                                  opt.id === 'roll' || opt.id === 'confirm'
                                    ? 'bg-marigold text-ink'
                                    : 'bg-white text-ink hover:bg-cobalt hover:text-white',
                                ].join(' ')}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        ) : (
                          <p className="text-xs font-mono text-ink/65">
                            Waiting for{' '}
                            {state.players.find((p) => p.id === state.pendingChoice?.playerId)?.name}
                            ...
                          </p>
                        )}
                      </div>
                    ) : (
                      <p className="text-xs font-mono font-bold text-ink/75">
                        {activePlayer?.name}&apos;s turn
                        {activeRacer ? ` (${RACERS[activeRacer.racerId].name})` : ''}...
                      </p>
                    )}
                  </div>
                </div>
              </TrackBoard>

              {/* Active Racers Lineup */}
              <div>
                <h3 className="font-display text-xs uppercase tracking-wider text-ink/70 mb-2">
                  Active Racers on Track
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
                  {state.activeRacers.map((r) => {
                    const owner = state.players.find((p) => p.id === r.ownerId);
                    const status = r.eliminated
                      ? 'OUT'
                      : r.finishedPlace === 1
                      ? '1ST'
                      : r.finishedPlace === 2
                      ? '2ND'
                      : r.tripped
                      ? 'TRIPPED'
                      : `SP ${r.position}`;
                    return (
                      <RacerCard
                        key={r.instanceId}
                        racerId={r.racerId}
                        copiedPowerId={r.effectivePowerId}
                        compact
                        selected={state.currentTurnRacerInstanceId === r.instanceId}
                        disabled={r.eliminated}
                        ownerColor={owner?.color}
                        ownerName={owner?.name}
                        statusTag={status}
                      />
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Right Sidebar: Standings + Chaos Feed / Chat */}
            <aside className="lg:col-span-3 space-y-4">
              <div className="ink-card bg-white rounded-2xl p-3.5 space-y-2">
                <h3 className="font-display text-xs uppercase tracking-wider border-b-2 border-ink/15 pb-1.5">
                  Championship Standings
                </h3>
                {sortedStandings.map((p, idx) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between gap-2 text-xs py-1 border-b border-ink/10 last:border-b-0"
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="font-mono font-bold text-ink/50 w-4">{idx + 1}.</span>
                      <span
                        className="w-2.5 h-2.5 rounded-full border border-ink shrink-0"
                        style={{ backgroundColor: p.color }}
                      />
                      <span className="font-bold truncate">
                        {getAvatarIcon(p.avatarId)} {p.name}
                      </span>
                    </div>
                    <div className="flex items-center gap-1 font-mono font-bold shrink-0">
                      {p.goldChips.length > 0 && <span>🥇{p.goldChips.length}</span>}
                      {p.silverChips.length > 0 && <span>🥈{p.silverChips.length}</span>}
                      {p.bronzeChips > 0 && <span>★{p.bronzeChips}</span>}
                      <span className="px-1.5 py-0.5 rounded bg-marigold/40 border border-ink">
                        {p.points}pt
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              <ChatPanel log={state.log} chat={chat} onSendChat={onSendChat} />
            </aside>
          </div>
        )}

        {/* PHASE 5: RACE SUMMARY */}
        {state.phase === 'RACE_SUMMARY' && (
          <div className="max-w-2xl mx-auto ink-card bg-white rounded-2xl p-6 space-y-5 text-center animate-pop">
            <p className="text-xs font-mono font-bold uppercase tracking-widest text-vermilion">
              Race {state.raceNumber} of 4 Complete
            </p>
            <h2 className="font-display text-3xl">CHECKERED FLAG! 🏁</h2>

            {(() => {
              const last = state.raceHistory[state.raceHistory.length - 1];
              if (!last) return null;
              const p1 = state.players.find((p) => p.id === last.firstPlace?.playerId);
              const p2 = state.players.find((p) => p.id === last.secondPlace?.playerId);
              return (
                <div className="space-y-3">
                  <p className="text-sm text-ink/80">{last.reason}</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-left">
                    {last.firstPlace && (
                      <div className="p-3.5 rounded-xl bg-marigold/35 border-2 border-ink">
                        <p className="text-xs font-mono font-bold uppercase">
                          🥇 1st Place (+{last.firstPlace.points} pts)
                        </p>
                        <p className="font-display text-lg mt-0.5">
                          {RACERS[last.firstPlace.racerId].badge}{' '}
                          {RACERS[last.firstPlace.racerId].name}
                        </p>
                        <p className="text-xs font-bold text-ink/75">{p1?.name}</p>
                      </div>
                    )}
                    {last.secondPlace && (
                      <div className="p-3.5 rounded-xl bg-paper border-2 border-ink">
                        <p className="text-xs font-mono font-bold uppercase">
                          🥈 2nd Place (+{last.secondPlace.points} pts)
                        </p>
                        <p className="font-display text-lg mt-0.5">
                          {RACERS[last.secondPlace.racerId].badge}{' '}
                          {RACERS[last.secondPlace.racerId].name}
                        </p>
                        <p className="text-xs font-bold text-ink/75">{p2?.name}</p>
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}

            <div className="border-t-2 border-ink/15 pt-4 space-y-1.5 text-left">
              {sortedStandings.map((p, idx) => (
                <div key={p.id} className="flex items-center justify-between text-sm px-2 py-1">
                  <span className="font-bold">
                    {idx + 1}. {getAvatarIcon(p.avatarId)} {p.name}
                  </span>
                  <span className="font-mono font-bold">{p.points} pts</span>
                </div>
              ))}
            </div>

            {isHost ? (
              <button
                type="button"
                onClick={() => {
                  sfx.draft();
                  onAction({ type: 'NEXT_RACE' });
                }}
                className="ink-btn px-6 py-3 rounded-xl bg-kelly text-white font-display text-base"
              >
                START RACE {state.raceNumber + 1} →
              </button>
            ) : (
              <p className="text-xs font-mono text-ink/65">
                Waiting for host to start the next race...
              </p>
            )}
          </div>
        )}

        {/* PHASE 6: GAME OVER PODIUM */}
        {state.phase === 'GAME_OVER' && (
          <div className="max-w-2xl mx-auto ink-card bg-white rounded-2xl p-6 space-y-5 text-center animate-pop">
            <p className="text-xs font-mono font-bold uppercase tracking-widest text-vermilion">
              All 4 Races Complete
            </p>
            <h2 className="font-display text-3xl sm:text-4xl">CHAMPIONSHIP PODIUM 🏆</h2>
            {(() => {
              const topPts = sortedStandings[0]?.points ?? 0;
              const winners = sortedStandings.filter((p) => p.points === topPts);
              return (
                <p className="text-base font-bold">
                  {winners.length > 1
                    ? `It's a tie! ${winners.map((w) => w.name).join(' & ')} celebrate together with ${topPts} points!`
                    : `${winners[0]?.name} wins the championship with ${topPts} points!`}
                </p>
              );
            })()}

            <div className="space-y-2 text-left">
              {sortedStandings.map((p, idx) => (
                <div
                  key={p.id}
                  className={[
                    'flex items-center justify-between px-4 py-3 rounded-xl border-2 border-ink',
                    idx === 0 ? 'bg-marigold/45' : 'bg-paper',
                  ].join(' ')}
                >
                  <div className="flex items-center gap-2">
                    <span className="font-display text-lg w-6">#{idx + 1}</span>
                    <span className="font-bold">
                      {getAvatarIcon(p.avatarId)} {p.name}
                    </span>
                  </div>
                  <div className="font-mono text-xs font-bold flex items-center gap-2">
                    <span>🥇 {p.goldChips.reduce((a, b) => a + b, 0)}</span>
                    <span>🥈 {p.silverChips.reduce((a, b) => a + b, 0)}</span>
                    <span>★ {p.bronzeChips}</span>
                    <span className="text-sm bg-white px-2 py-0.5 rounded border border-ink">
                      {p.points} pts
                    </span>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap justify-center gap-3 pt-2">
              {isHost && (
                <button
                  type="button"
                  onClick={() => {
                    sfx.draft();
                    onAction({ type: 'PLAY_AGAIN' });
                  }}
                  className="ink-btn px-6 py-3 rounded-xl bg-vermilion text-white font-display text-base"
                >
                  NEW CHAMPIONSHIP 🏁
                </button>
              )}
              <button
                type="button"
                onClick={onLeaveRoom}
                className="ink-btn px-5 py-3 rounded-xl bg-paper font-display text-sm"
              >
                BACK TO LOBBY
              </button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
