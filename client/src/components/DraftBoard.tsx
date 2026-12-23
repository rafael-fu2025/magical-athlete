import { RACERS, type PublicGameState, type RacerId } from '@magical-athlete/shared';
import { RacerCard } from './RacerCard';
import { sfx } from '../lib/sound';

interface DraftBoardProps {
  state: PublicGameState;
  myPlayerId: string;
  onDraftPick: (racerId: RacerId) => void;
}

export function DraftBoard({ state, myPlayerId, onDraftPick }: DraftBoardProps) {
  const draft = state.draft;
  if (!draft) return null;

  const currentPickerId = draft.pickOrder[draft.pickIndex];
  const currentPicker = state.players.find((p) => p.id === currentPickerId);
  const isMyPick = currentPickerId === myPlayerId;
  const me = state.players.find((p) => p.id === myPlayerId);

  return (
    <div className="space-y-4">
      {/* Draft Header & Snake Order */}
      <div className="ink-card bg-white rounded-2xl p-3 sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <div>
            <p className="text-xs font-mono font-bold uppercase tracking-wider text-ink/60">
              Snake Draft · Round {draft.round} of {draft.totalRounds}
            </p>
            <h2 className="font-display text-xl sm:text-2xl tracking-tight">
              {isMyPick
                ? 'Your Pick — Recruit a Racer!'
                : `Waiting for ${currentPicker?.name ?? 'Player'} to draft...`}
            </h2>
          </div>
          <div className="text-xs font-mono bg-paper px-3 py-1.5 rounded-lg border-2 border-ink font-bold">
            Pick {draft.pickIndex + 1} / {draft.pickOrder.length}
          </div>
        </div>

        {/* Snake order chips */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {draft.pickOrder.map((pid, idx) => {
            const pl = state.players.find((p) => p.id === pid);
            const done = idx < draft.pickIndex;
            const active = idx === draft.pickIndex;
            return (
              <div
                key={`${pid}-${idx}`}
                className={[
                  'px-2.5 py-1 rounded-lg border-2 text-xs font-bold shrink-0 flex items-center gap-1.5',
                  active
                    ? 'bg-marigold border-ink shadow-[2px_2px_0_#111114]'
                    : done
                    ? 'bg-ink/10 border-ink/20 text-ink/40 line-through'
                    : 'bg-paper border-ink/30 text-ink/75',
                ].join(' ')}
              >
                <span
                  className="w-2 h-2 rounded-full border border-ink"
                  style={{ backgroundColor: pl?.color }}
                />
                <span>{pl?.name}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Face-up Racer Pool */}
      <p className="sm:hidden text-[11px] font-mono text-ink/65 text-center">Tip: Hold any card to zoom in · Tap to draft</p>
      <div className="grid grid-cols-3 sm:grid-cols-3 lg:grid-cols-4 gap-1.5 sm:gap-3">
        {draft.pool.map((rid) => (
          <RacerCard
            key={rid}
            racerId={rid}
            disabled={!isMyPick}
            onClick={
              isMyPick
                ? () => {
                    sfx.draft();
                    onDraftPick(rid);
                  }
                : undefined
            }
          />
        ))}
      </div>

      {/* My Drafted Team */}
      {me && (
        <div className="ink-card bg-white rounded-2xl p-3 sm:p-4">
          <h3 className="font-display text-sm uppercase tracking-wide mb-2">
            Your Recruited Team ({me.hand.length})
          </h3>
          {me.hand.length === 0 ? (
            <p className="text-xs text-ink/60">No racers drafted yet — pick one from the line above when it’s your turn.</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {me.hand.map((rid) => (
                <div
                  key={rid}
                  className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-paper border-2 border-ink text-xs font-bold"
                >
                  <span>{RACERS[rid].badge}</span>
                  <span>{RACERS[rid].name}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
