import {
  RACERS,
  TRACKS,
  type ActiveRacer,
  type PlayerState,
  type PublicGameState,
  type TrackSpace,
} from '@magical-athlete/shared';

interface TrackBoardProps {
  state: PublicGameState;
  children?: React.ReactNode; // Center stadium infield slot (action banner / die)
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

// Map space index (0..30) to 14x4 CSS grid coordinates (1-indexed)
function getGridPlacement(index: number): { gridColumn: string; gridRow: string } {
  if (index === 0) return { gridColumn: '1 / span 2', gridRow: '1' };
  if (index >= 1 && index <= 12) return { gridColumn: `${index + 2}`, gridRow: '1' };
  if (index === 13) return { gridColumn: '14', gridRow: '2' };
  if (index === 14) return { gridColumn: '14', gridRow: '3' };
  if (index >= 15 && index <= 28) return { gridColumn: `${29 - index}`, gridRow: '4' };
  if (index === 29) return { gridColumn: '1', gridRow: '3' };
  // index === 30 (Finish)
  return { gridColumn: '1', gridRow: '2' };
}

export function TrackBoard({ state, children }: TrackBoardProps) {
  const track = TRACKS[state.currentTrack];
  const playersById = new Map<string, PlayerState>(state.players.map((p) => [p.id, p]));

  const racersBySpace = new Map<number, ActiveRacer[]>();
  for (const r of state.activeRacers) {
    if (r.eliminated) continue;
    const pos = Math.max(0, Math.min(30, r.position));
    const list = racersBySpace.get(pos) ?? [];
    list.push(r);
    racersBySpace.set(pos, list);
  }

  return (
    <div className="w-full overflow-x-auto pb-1">
      <div className="min-w-[720px] bg-ink p-2.5 rounded-2xl border-2 border-ink shadow-[5px_5px_0_#111114]">
        <div
          className="grid gap-1"
          style={{
            gridTemplateColumns: 'repeat(14, minmax(0, 1fr))',
            gridTemplateRows: 'minmax(74px, auto) minmax(74px, auto) minmax(74px, auto) minmax(74px, auto)',
          }}
        >
          {track.spaces.map((space) => {
            const placement = getGridPlacement(space.index);
            const occupants = racersBySpace.get(space.index) ?? [];
            const isCorner2 = space.index === track.corner2Index;

            return (
              <div
                key={space.index}
                style={{
                  gridColumn: placement.gridColumn,
                  gridRow: placement.gridRow,
                  backgroundColor: TILE_BG[space.color],
                }}
                className={[
                  'relative rounded-lg border-2 border-ink flex flex-col justify-between p-1 select-none',
                  space.index === 30 ? 'ring-2 ring-white' : '',
                ].join(' ')}
              >
                {/* Top row: space index / special label */}
                <div className="flex items-start justify-between gap-0.5 leading-none">
                  {space.type === 'start' ? (
                    <span className="font-display text-xs tracking-wider text-white drop-shadow-[1px_1px_0_#111114]">
                      START
                    </span>
                  ) : space.type === 'finish' ? (
                    <span className="font-display text-[10px] tracking-tight text-ink bg-white px-1 py-0.5 rounded border border-ink">
                      🏁 FIN
                    </span>
                  ) : (
                    <span className="font-mono text-[10px] font-bold text-ink/85 bg-white/75 px-1 rounded">
                      {space.index}
                    </span>
                  )}

                  {isCorner2 && (
                    <span
                      title="Corner 2 (Blimp switches from +3 to -1)"
                      className="text-[9px] font-mono font-bold bg-ink text-marigold px-1 rounded"
                    >
                      C2
                    </span>
                  )}
                </div>

                {/* Wild Wilds space badge */}
                {space.type === 'arrow' && space.arrowDelta && (
                  <div className="self-center my-auto px-1.5 py-0.5 rounded bg-ink text-white font-mono text-[10px] font-bold">
                    {space.arrowDelta > 0 ? `→ +${space.arrowDelta}` : `← ${space.arrowDelta}`}
                  </div>
                )}
                {space.type === 'trip' && (
                  <div className="self-center my-auto px-1 py-0.5 rounded bg-ink text-vermilion font-display text-[9px] tracking-tight">
                    🪨 TRIP
                  </div>
                )}
                {space.type === 'star' && (
                  <div className="self-center my-auto px-1 py-0.5 rounded bg-white border border-ink text-ink font-mono text-[10px] font-bold">
                    ★ +1
                  </div>
                )}

                {/* Racer tokens occupying this space */}
                {occupants.length > 0 && (
                  <div className="flex flex-wrap gap-0.5 justify-center items-end mt-auto z-10">
                    {occupants.map((r) => {
                      const owner = playersById.get(r.ownerId);
                      const def = RACERS[r.racerId];
                      const isActive = state.currentTurnRacerInstanceId === r.instanceId;
                      return (
                        <div
                          key={r.instanceId}
                          title={`${def.name} (${owner?.name ?? 'Player'})${r.tripped ? ' — TRIPPED' : ''}`}
                          style={{ borderColor: owner?.color ?? '#111114' }}
                          className={[
                            'relative flex items-center justify-center w-7 h-7 rounded-full bg-white border-[3px] shadow-sm text-sm transition-transform animate-pop',
                            r.tripped ? 'rotate-90 opacity-75' : '',
                            isActive ? 'scale-110 ring-2 ring-ink z-20' : '',
                          ].join(' ')}
                        >
                          <span>{def.badge}</span>
                          {r.tripped && (
                            <span className="absolute -top-1.5 -right-1 text-[9px] bg-ink text-marigold rounded-full px-0.5 font-mono">
                              💫
                            </span>
                          )}
                          {r.finishedPlace && (
                            <span className="absolute -top-2 -right-1.5 text-[10px] bg-marigold text-ink border border-ink rounded-full px-1 font-bold">
                              {r.finishedPlace === 1 ? '1st' : '2nd'}
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}

          {/* Center Stadium Infield (cols 2..13, rows 2..3) */}
          <div
            style={{ gridColumn: '2 / span 12', gridRow: '2 / span 2' }}
            className="bg-paper rounded-xl border-2 border-ink p-3 flex flex-col justify-between overflow-hidden"
          >
            <div className="flex items-center justify-between gap-2 border-b border-ink/15 pb-2">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={[
                    'font-display text-sm sm:text-base uppercase tracking-tight px-2 py-0.5 rounded border-2 border-ink',
                    state.currentTrack === 'wild' ? 'bg-vermilion text-white' : 'bg-marigold text-ink',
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
