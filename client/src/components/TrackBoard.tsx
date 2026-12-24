import { useEffect, useRef, useState } from 'react';
import {
  RACERS,
  TRACKS,
  type ActiveRacer,
  type PlayerState,
  type PublicGameState,
  type TrackSpace,
} from '@magical-athlete/shared';
import { sfx } from '../lib/sound';
import { Tooltip } from './Tooltip';

interface TrackBoardProps {
  state: PublicGameState;
  /** Synchronously true while the 3D die is rolling — tokens strictly wait until false */
  diceRolling?: boolean;
  /** Fires after a racer completes its hop onto the Finish tile */
  onRacerFinishedAnimation?: () => void;
  /** Fires right after all queued hop/warp animations for the latest state finish */
  onBatchAnimationComplete?: () => void;
  children?: React.ReactNode; // Center stadium infield slot (action banner / 3D die)
}

interface FloatingCallout {
  id: number;
  spaceIndex: number;
  text: string;
  tone: 'move' | 'warp' | 'trip' | 'finish' | 'star';
}

interface WarpFlash {
  id: number;
  spaceIndex: number;
}

const TILE_BG: Record<TrackSpace['color'], string> = {
  start: '#2D88DF',
  finish: '#F7C927',
  pink: '#E383B8',
  yellow: '#F7C927',
  green: '#209E4F',
  blue: '#2D88DF',
  red: '#F04523',
};

const CALLOUT_STYLE: Record<FloatingCallout['tone'], string> = {
  move: 'bg-white text-ink border-ink',
  warp: 'bg-cobalt text-white border-ink',
  trip: 'bg-vermilion text-white border-ink',
  finish: 'bg-marigold text-ink border-ink',
  star: 'bg-kelly text-white border-ink',
};

const HOP_STEP_MS = 285;
const POST_DICE_BEAT_MS = 180;

// Desktop: Map space index (0..30) to 14x4 CSS oval grid coordinates (1-indexed)
function getDesktopGridPlacement(index: number): { gridColumn: string; gridRow: string } {
  if (index === 0) return { gridColumn: '1 / span 2', gridRow: '1' };
  if (index >= 1 && index <= 12) return { gridColumn: `${index + 2}`, gridRow: '1' };
  if (index === 13) return { gridColumn: '14', gridRow: '2' };
  if (index === 14) return { gridColumn: '14', gridRow: '3' };
  if (index >= 15 && index <= 28) return { gridColumn: `${29 - index}`, gridRow: '4' };
  if (index === 29) return { gridColumn: '1', gridRow: '3' };
  return { gridColumn: '1', gridRow: '2' };
}

// Mobile: 5-column serpentine path so all 31 spaces fit 100% phone width with zero horizontal scroll
function getMobileSerpentinePlacement(index: number): { gridColumn: string; gridRow: string } {
  const row = Math.floor(index / 5);
  const colInRow = index % 5;
  const col = row % 2 === 0 ? colInRow + 1 : 5 - colInRow;
  // Make final space 30 span full bottom row for a grand Finish banner on mobile
  if (index === 30) {
    return { gridColumn: '1 / span 5', gridRow: `${row + 1}` };
  }
  return { gridColumn: `${col}`, gridRow: `${row + 1}` };
}

export function TrackBoard({
  state,
  diceRolling = false,
  onRacerFinishedAnimation,
  onBatchAnimationComplete,
  children,
}: TrackBoardProps) {
  const [isMobile, setIsMobile] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia('(max-width: 767px)').matches : false,
  );

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)');
    const onChange = (e: MediaQueryListEvent) => setIsMobile(e.matches);
    setIsMobile(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  const track = TRACKS[state.currentTrack];
  const playersById = new Map<string, PlayerState>(state.players.map((p) => [p.id, p]));

  const [displayPos, setDisplayPos] = useState<Record<string, number>>({});
  const [hoppingIds, setHoppingIds] = useState<Record<string, number>>({});
  const [flashingTiles, setFlashingTiles] = useState<Record<number, number>>({});
  const [callouts, setCallouts] = useState<FloatingCallout[]>([]);
  const [warps, setWarps] = useState<WarpFlash[]>([]);

  const prevSnapRef = useRef<
    Record<string, { pos: number; tripped: boolean; finishedPlace: 1 | 2 | null }>
  >({});
  const timersRef = useRef<number[]>([]);
  const fxIdRef = useRef(1);
  const onFinishAnimRef = useRef(onRacerFinishedAnimation);
  onFinishAnimRef.current = onRacerFinishedAnimation;
  const onBatchDoneRef = useRef(onBatchAnimationComplete);
  onBatchDoneRef.current = onBatchAnimationComplete;

  const pushCallout = (spaceIndex: number, text: string, tone: FloatingCallout['tone']) => {
    const id = fxIdRef.current++;
    setCallouts((prev) => [...prev.slice(-8), { id, spaceIndex, text, tone }]);
    const t = window.setTimeout(() => {
      setCallouts((prev) => prev.filter((c) => c.id !== id));
    }, 1350);
    timersRef.current.push(t);
  };

  const pushWarp = (spaceIndex: number) => {
    const id = fxIdRef.current++;
    setWarps((prev) => [...prev.slice(-8), { id, spaceIndex }]);
    const t = window.setTimeout(() => {
      setWarps((prev) => prev.filter((w) => w.id !== id));
    }, 620);
    timersRef.current.push(t);
  };

  const flashTile = (spaceIndex: number) => {
    const token = fxIdRef.current++;
    setFlashingTiles((prev) => ({ ...prev, [spaceIndex]: token }));
    const t = window.setTimeout(() => {
      setFlashingTiles((prev) => {
        if (prev[spaceIndex] !== token) return prev;
        const copy = { ...prev };
        delete copy[spaceIndex];
        return copy;
      });
    }, 620);
    timersRef.current.push(t);
  };

  // Reset animation snapshots when a new race starts
  useEffect(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
    const initPos: Record<string, number> = {};
    const initSnap: Record<string, { pos: number; tripped: boolean; finishedPlace: 1 | 2 | null }> =
      {};
    for (const r of state.activeRacers) {
      const clamped = Math.max(0, Math.min(30, r.position));
      initPos[r.instanceId] = clamped;
      initSnap[r.instanceId] = { pos: clamped, tripped: r.tripped, finishedPlace: r.finishedPlace };
    }
    setDisplayPos(initPos);
    prevSnapRef.current = initSnap;
  }, [state.raceNumber, state.currentTrack]);

  // Animate position hops, warps, trips, and finishes STRICTLY AFTER diceRolling === false
  useEffect(() => {
    if (diceRolling) return;

    const nextSnap: Record<string, { pos: number; tripped: boolean; finishedPlace: 1 | 2 | null }> =
      {};
    let maxBatchDurationMs = 0;

    for (const r of state.activeRacers) {
      const targetPos = Math.max(0, Math.min(30, r.position));
      const prev = prevSnapRef.current[r.instanceId];
      nextSnap[r.instanceId] = {
        pos: targetPos,
        tripped: r.tripped,
        finishedPlace: r.finishedPlace,
      };

      if (!prev) {
        setDisplayPos((cur) => ({ ...cur, [r.instanceId]: targetPos }));
        continue;
      }

      const delta = targetPos - prev.pos;
      let moveDurationMs = 0;

      if (delta !== 0) {
        const absDelta = Math.abs(delta);
        if (absDelta > 8) {
          moveDurationMs = POST_DICE_BEAT_MS + 120;
          const t = window.setTimeout(() => {
            pushWarp(prev.pos);
            pushWarp(targetPos);
            flashTile(targetPos);
            sfx.warp();
            setDisplayPos((cur) => ({ ...cur, [r.instanceId]: targetPos }));
            setHoppingIds((cur) => ({ ...cur, [r.instanceId]: fxIdRef.current++ }));
            pushCallout(targetPos, 'WARP!', 'warp');
          }, POST_DICE_BEAT_MS);
          timersRef.current.push(t);
        } else {
          const stepDir = delta > 0 ? 1 : -1;
          moveDurationMs = POST_DICE_BEAT_MS + absDelta * HOP_STEP_MS;
          for (let s = 1; s <= absDelta; s++) {
            const stepPos = prev.pos + s * stepDir;
            const t = window.setTimeout(() => {
              setDisplayPos((cur) => ({ ...cur, [r.instanceId]: stepPos }));
              setHoppingIds((cur) => ({ ...cur, [r.instanceId]: fxIdRef.current++ }));
              flashTile(stepPos);
              sfx.hop(s - 1);

              if (s === absDelta) {
                const space = track.spaces[stepPos];
                if (space?.type === 'star') {
                  sfx.star();
                  pushCallout(stepPos, '★ +1 PT', 'star');
                } else {
                  pushCallout(stepPos, delta > 0 ? `+${delta}` : `${delta}`, 'move');
                }
              }
            }, POST_DICE_BEAT_MS + (s - 1) * HOP_STEP_MS);
            timersRef.current.push(t);
          }
        }
      }

      if (!prev.tripped && r.tripped) {
        const t = window.setTimeout(() => {
          sfx.trip();
          pushCallout(targetPos, 'TRIPPED! 💫', 'trip');
        }, Math.max(POST_DICE_BEAT_MS, moveDurationMs));
        timersRef.current.push(t);
      }

      if (moveDurationMs > maxBatchDurationMs) {
        maxBatchDurationMs = moveDurationMs;
      }

      if (!prev.finishedPlace && r.finishedPlace) {
        const place = r.finishedPlace;
        const finishAt = Math.max(POST_DICE_BEAT_MS, moveDurationMs);
        if (finishAt > maxBatchDurationMs) maxBatchDurationMs = finishAt;
        const t = window.setTimeout(() => {
          pushCallout(30, place === 1 ? '🥇 1ST!' : '🥈 2ND!', 'finish');
          onFinishAnimRef.current?.();
        }, finishAt);
        timersRef.current.push(t);
      }
    }

    const doneTimer = window.setTimeout(() => {
      onBatchDoneRef.current?.();
    }, maxBatchDurationMs + 120);
    timersRef.current.push(doneTimer);

    prevSnapRef.current = nextSnap;
  }, [state.activeRacers, track.spaces, diceRolling]);

  useEffect(() => {
    return () => {
      timersRef.current.forEach((id) => window.clearTimeout(id));
    };
  }, []);

  const racersBySpace = new Map<number, ActiveRacer[]>();
  for (const r of state.activeRacers) {
    if (r.eliminated) continue;
    const pos = Math.max(0, Math.min(30, displayPos[r.instanceId] ?? r.position));
    const list = racersBySpace.get(pos) ?? [];
    list.push(r);
    racersBySpace.set(pos, list);
  }

  const activeRacerPos = (() => {
    const ar = state.activeRacers.find((r) => r.instanceId === state.currentTurnRacerInstanceId);
    if (!ar || ar.eliminated) return -1;
    return Math.max(0, Math.min(30, displayPos[ar.instanceId] ?? ar.position));
  })();

  const renderTile = (space: TrackSpace, placement: { gridColumn: string; gridRow: string }, isMobile = false) => {
    const occupants = racersBySpace.get(space.index) ?? [];
    const isCorner2 = space.index === track.corner2Index;
    const isFlashing = flashingTiles[space.index] !== undefined;
    const isActiveTile = space.index === activeRacerPos;
    const tileCallouts = callouts.filter((c) => c.spaceIndex === space.index);
    const tileWarps = warps.filter((w) => w.spaceIndex === space.index);

    return (
      <div
        key={`${isMobile ? 'm' : 'd'}-${space.index}`}
        style={{
          gridColumn: placement.gridColumn,
          gridRow: placement.gridRow,
          backgroundColor: TILE_BG[space.color],
        }}
        className={[
          'relative rounded-lg border-2 border-ink flex flex-col justify-between p-1 select-none transition-shadow',
          isMobile ? 'min-h-[58px]' : '',
          space.index === 30 ? 'ring-2 ring-white' : '',
          isActiveTile ? 'ring-2 ring-marigold' : '',
          isFlashing ? 'animate-tile-flash' : '',
        ].join(' ')}
      >
        {tileWarps.map((w) => (
          <span
            key={w.id}
            className="pointer-events-none absolute inset-1 rounded-full border-4 border-white animate-warp-ring z-30"
          />
        ))}

        {tileCallouts.map((c) => (
          <span
            key={c.id}
            className={[
              'pointer-events-none absolute -top-2 left-1/2 z-40 whitespace-nowrap px-1.5 py-0.5 rounded-md border-2 font-mono text-[10px] font-extrabold shadow-sm animate-float-callout',
              CALLOUT_STYLE[c.tone],
            ].join(' ')}
          >
            {c.text}
          </span>
        ))}

        <div className="flex items-start justify-between gap-0.5 leading-none">
          {space.type === 'start' ? (
            <span className="font-display text-[10px] sm:text-xs tracking-wider text-white drop-shadow-[1px_1px_0_#111114]">
              START
            </span>
          ) : space.type === 'finish' ? (
            <span className="font-display text-[10px] tracking-tight text-ink bg-white px-1.5 py-0.5 rounded border border-ink">
              🏁 FINISH LINE
            </span>
          ) : (
            <span className="font-mono text-[10px] font-bold text-ink/85 bg-white/75 px-1 rounded">
              {space.index}
            </span>
          )}

          {isCorner2 && (
            <Tooltip content="Corner 2 — Blimp switches from +3 to -1">
              <span className="text-[9px] font-mono font-bold bg-ink text-marigold px-1 rounded cursor-help">
                C2
              </span>
            </Tooltip>
          )}
        </div>

        {space.type === 'arrow' && space.arrowDelta && (
          <div className="self-center my-auto px-1 py-0.5 rounded bg-ink text-white font-mono text-[9px] sm:text-[10px] font-bold">
            {space.arrowDelta > 0 ? `→+${space.arrowDelta}` : `←${space.arrowDelta}`}
          </div>
        )}
        {space.type === 'trip' && (
          <div className="self-center my-auto px-1 py-0.5 rounded bg-ink text-vermilion font-display text-[9px] tracking-tight">
            🪨 TRIP
          </div>
        )}
        {space.type === 'star' && (
          <div className="self-center my-auto px-1 py-0.5 rounded bg-white border border-ink text-ink font-mono text-[9px] sm:text-[10px] font-bold">
            ★+1
          </div>
        )}

        {occupants.length > 0 && (
          <div className="flex flex-wrap gap-0.5 justify-center items-end mt-auto z-10">
            {occupants.map((r) => {
              const owner = playersById.get(r.ownerId);
              const def = RACERS[r.racerId];
              const isActive = state.currentTurnRacerInstanceId === r.instanceId;
              const hopKey = hoppingIds[r.instanceId] ?? 0;
              return (
                <Tooltip
                  key={`${r.instanceId}-${hopKey}`}
                  content={`${def.name} (${owner?.name ?? 'Player'})${r.tripped ? ' — TRIPPED' : ''}`}
                >
                <div
                  style={{ borderColor: owner?.color ?? '#111114' }}
                  className={[
                    'relative flex items-center justify-center w-6 h-6 sm:w-7 sm:h-7 rounded-full bg-white border-[2.5px] sm:border-[3px] shadow-sm text-xs sm:text-sm',
                    hopKey > 0 ? 'animate-token-hop' : 'animate-pop',
                    r.tripped ? 'rotate-90 opacity-80 animate-trip-shake' : '',
                    isActive ? 'scale-110 animate-active-halo z-20' : '',
                  ].join(' ')}
                >
                  <span>{def.badge}</span>
                  {r.tripped && (
                    <span className="absolute -top-1.5 -right-1 text-[8px] bg-ink text-marigold rounded-full px-0.5 font-mono">
                      💫
                    </span>
                  )}
                  {r.finishedPlace && (
                    <span className="absolute -top-2 -right-1.5 text-[9px] bg-marigold text-ink border border-ink rounded-full px-1 font-bold">
                      {r.finishedPlace === 1 ? '1st' : '2nd'}
                    </span>
                  )}
                </div>
                </Tooltip>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  if (isMobile) {
    return (
      <div className="w-full space-y-2.5">
        <div className="bg-paper rounded-2xl border-2 border-ink shadow-[4px_4px_0_#111114] p-3 space-y-2">
          <div className="flex items-center justify-between gap-2 border-b border-ink/15 pb-1.5">
            <span
              className={[
                'font-display text-xs uppercase tracking-tight px-2 py-0.5 rounded border-2 border-ink',
                state.currentTrack === 'wild' ? 'bg-vermilion text-white' : 'bg-marigold text-ink',
              ].join(' ')}
            >
              {track.name}
            </span>
            <div className="flex items-center gap-1.5 font-mono text-[11px] shrink-0">
              <span className="px-1.5 py-0.5 rounded bg-marigold/30 border border-ink font-bold">
                🥇 {state.goldStack[0] ?? 0}pt
              </span>
              <span className="px-1.5 py-0.5 rounded bg-ink/10 border border-ink font-bold">
                🥈 {state.silverStack[0] ?? 0}pt
              </span>
            </div>
          </div>
          <div>{children}</div>
        </div>

        <div className="bg-ink p-2 rounded-2xl border-2 border-ink shadow-[4px_4px_0_#111114]">
          <div
            className="grid gap-1"
            style={{ gridTemplateColumns: 'repeat(5, minmax(0, 1fr))' }}
          >
            {track.spaces.map((space) =>
              renderTile(space, getMobileSerpentinePlacement(space.index), true),
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full overflow-x-auto pb-1">
        <div className="min-w-[720px] bg-ink p-2.5 rounded-2xl border-2 border-ink shadow-[5px_5px_0_#111114]">
          <div
            className="grid gap-1"
            style={{
              gridTemplateColumns: 'repeat(14, minmax(0, 1fr))',
              gridTemplateRows:
                'minmax(74px, auto) minmax(74px, auto) minmax(74px, auto) minmax(74px, auto)',
            }}
          >
            {track.spaces.map((space) =>
              renderTile(space, getDesktopGridPlacement(space.index), false),
            )}

            <div
              style={{ gridColumn: '2 / span 12', gridRow: '2 / span 2' }}
              className="bg-paper rounded-xl border-2 border-ink p-3 flex flex-col justify-between overflow-hidden"
            >
              <div className="flex items-center justify-between gap-2 border-b border-ink/15 pb-1.5">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={[
                      'font-display text-sm sm:text-base uppercase tracking-tight px-2 py-0.5 rounded border-2 border-ink',
                      state.currentTrack === 'wild'
                        ? 'bg-vermilion text-white'
                        : 'bg-marigold text-ink',
                    ].join(' ')}
                  >
                    {track.name}
                  </span>
                  <span className="text-xs font-medium text-ink/70 truncate hidden sm:inline">
                    {track.subtitle}
                  </span>
                </div>
                <div className="flex items-center gap-2 font-mono text-xs shrink-0">
                  <span className="px-2 py-0.5 rounded bg-marigold/30 border border-ink font-bold">
                    🥇 {state.goldStack[0] ?? 0}pt
                  </span>
                  <span className="px-2 py-0.5 rounded bg-ink/10 border border-ink font-bold">
                    🥈 {state.silverStack[0] ?? 0}pt
                  </span>
                </div>
              </div>

              <div className="flex-1 flex flex-col justify-center py-1">{children}</div>
            </div>
          </div>
        </div>
      </div>
  );
}
