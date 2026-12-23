import { useState } from 'react';
import { ALL_RACER_IDS, RACERS } from '@magical-athlete/shared';
import { RacerCard } from './RacerCard';

interface RulesModalProps {
  open: boolean;
  onClose: () => void;
}

export function RulesModal({ open, onClose }: RulesModalProps) {
  const [tab, setTab] = useState<'rules' | 'codex'>('rules');
  const [search, setSearch] = useState('');

  if (!open) return null;

  const filtered = ALL_RACER_IDS.filter((id) => {
    const r = RACERS[id];
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      r.name.toLowerCase().includes(q) ||
      r.powerTitle.toLowerCase().includes(q) ||
      r.powerText.toLowerCase().includes(q)
    );
  });

  return (
    <div className="fixed inset-0 z-50 bg-ink/70 flex items-center justify-center p-3 sm:p-6">
      <div className="ink-card bg-paper rounded-2xl w-full max-w-4xl max-h-[88dvh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 bg-white border-b-2 border-ink">
          <div className="flex items-center gap-2">
            <h2 className="font-display text-lg">Magical Athlete Rulebook</h2>
            <div className="flex border-2 border-ink rounded-lg overflow-hidden ml-2">
              <button
                type="button"
                onClick={() => setTab('rules')}
                className={`px-3 py-1 text-xs font-mono font-bold ${tab === 'rules' ? 'bg-marigold' : 'bg-paper'}`}
              >
                Rules
              </button>
              <button
                type="button"
                onClick={() => setTab('codex')}
                className={`px-3 py-1 text-xs font-mono font-bold border-l-2 border-ink ${tab === 'codex' ? 'bg-cobalt text-white' : 'bg-paper'}`}
              >
                36 Racers
              </button>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="ink-btn px-3 py-1 rounded-lg bg-white text-xs font-bold"
          >
            Close
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5">
          {tab === 'rules' ? (
            <div className="space-y-4 text-sm leading-relaxed">
              <div className="ink-card-sm bg-white rounded-xl p-4">
                <h3 className="font-display text-base mb-1">1. Recruit Your Team (Snake Draft)</h3>
                <p>
                  Draft 4 racers across two snake drafts (or 8 racers in 2-player &amp; 3-player Double Racer modes). You can only use each racer once across the 4-race championship.
                </p>
              </div>
              <div className="ink-card-sm bg-white rounded-xl p-4">
                <h3 className="font-display text-base mb-1">2. Race &amp; Escalating Stakes</h3>
                <p>
                  Everyone secretly selects a racer and reveals simultaneously on Start. On your turn, roll a d6 for your <strong>main move</strong> and resolve powers in strict priority order: <strong>Racetrack Spaces → Current Player → Other Players (clockwise)</strong>.
                </p>
                <p className="mt-2 font-mono text-xs bg-paper p-2 rounded border border-ink/20">
                  Gold 1st Place: 3 → 4 → 4 → 5 pts · Silver 2nd Place: 1 → 2 → 2 → 3 pts · Tracks: Mild → Wild → Mild → Wild
                </p>
              </div>
              <div className="ink-card-sm bg-white rounded-xl p-4">
                <h3 className="font-display text-base mb-1">3. Key Terms</h3>
                <ul className="list-disc pl-5 space-y-1">
                  <li><strong>Trip:</strong> Finish your current move, then skip your next main move to recover. Powers still trigger while tripped!</li>
                  <li><strong>Warp:</strong> Place directly on a space—does not count as moving or passing, but triggers stopping effects.</li>
                  <li><strong>Wild Wilds Spaces:</strong> Arrows force a separate move, Rocks trip you, Stars grant +1 bronze point chip.</li>
                  <li><strong>Race End:</strong> Ends immediately when the 2nd racer crosses Finish. Farthest behind (or first eliminated) starts next race.</li>
                </ul>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search all 36 racers by name or ability..."
                className="w-full px-3 py-2 rounded-xl border-2 border-ink bg-white text-sm focus:outline-none"
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {filtered.map((id) => (
                  <RacerCard key={id} racerId={id} />
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
