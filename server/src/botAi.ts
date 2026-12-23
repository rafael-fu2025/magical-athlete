import {
  RACERS,
  getActiveOnTrack,
  racersPerRaceForPlayer,
  type GameAction,
  type GameState,
} from '@magical-athlete/shared';

export function chooseBotAction(state: GameState, botId: string): GameAction | null {
  const player = state.players.find((p) => p.id === botId);
  if (!player) return null;

  if (state.phase === 'DRAFTING' && state.draft) {
    const expected = state.draft.pickOrder[state.draft.pickIndex];
    if (expected !== botId || state.draft.pool.length === 0) return null;
    const sorted = [...state.draft.pool].sort((a, b) => RACERS[b].tierScore - RACERS[a].tierScore);
    // Pick among top 2 for natural variety
    const pick = sorted[Math.min(sorted.length - 1, Math.random() < 0.75 ? 0 : 1)];
    return { type: 'DRAFT_PICK', racerId: pick };
  }

  if (state.phase === 'RACE_PICK') {
    const needed = racersPerRaceForPlayer(state);
    if (player.pickedForRace.length >= needed) return null;
    const candidates = [...player.hand].sort((a, b) => {
      // Avoid Twin in Race 1 (no previous winners yet)
      const scoreA = a === 'twin' && state.raceNumber === 1 ? 0 : RACERS[a].tierScore;
      const scoreB = b === 'twin' && state.raceNumber === 1 ? 0 : RACERS[b].tierScore;
      // Save stronger racers for later races (Race 3 & 4 worth more!)
      return state.raceNumber >= 3 ? scoreB - scoreA : scoreA - scoreB;
    });
    return { type: 'RACE_PICK_SUBMIT', racerIds: candidates.slice(0, needed) };
  }

  if (state.pendingChoice && state.pendingChoice.playerId === botId) {
    const c = state.pendingChoice;
    const opts = c.options ?? [];
    if (opts.length === 0) return null;

    if (c.type === 'EGG_PICK' || c.type === 'TWIN_PICK') {
      const ranked = [...opts].sort((a, b) => {
        const sa = a.racerId ? RACERS[a.racerId].tierScore : 0;
        const sb = b.racerId ? RACERS[b.racerId].tierScore : 0;
        return sb - sa;
      });
      return { type: 'RESOLVE_CHOICE', choiceId: c.id, optionId: ranked[0].id };
    }

    if (c.type === 'CHOOSE_ACTIVE_RACER') {
      return { type: 'RESOLVE_CHOICE', choiceId: c.id, optionId: opts[0].id };
    }

    if (c.type === 'MASTERMIND_PREDICT') {
      const ranked = [...opts].sort((a, b) => {
        const sa = a.racerId ? RACERS[a.racerId].tierScore : 0;
        const sb = b.racerId ? RACERS[b.racerId].tierScore : 0;
        return sb - sa;
      });
      return { type: 'RESOLVE_CHOICE', choiceId: c.id, optionId: ranked[0].id };
    }

    if (c.type === 'GENIUS_PREDICT') {
      const pick = opts[Math.floor(Math.random() * opts.length)];
      return { type: 'RESOLVE_CHOICE', choiceId: c.id, optionId: pick.id };
    }

    if (c.type === 'BEFORE_MAIN_MOVE') {
      const me = state.activeRacers.find((r) => r.instanceId === c.racerInstanceId);
      const legsOpt = opts.find((o) => o.id === 'legs');
      if (legsOpt) return { type: 'RESOLVE_CHOICE', choiceId: c.id, optionId: legsOpt.id };

      // Flip Flop: swap with leader if >= 4 spaces ahead
      const flipOpts = opts.filter((o) => o.id.startsWith('flip_flop:'));
      if (flipOpts.length > 0 && me) {
        const bestSwap = flipOpts
          .map((o) => ({
            opt: o,
            pos: state.activeRacers.find((r) => r.instanceId === o.targetInstanceId)?.position ?? 0,
          }))
          .sort((a, b) => b.pos - a.pos)[0];
        if (bestSwap && bestSwap.pos >= me.position + 4) {
          return { type: 'RESOLVE_CHOICE', choiceId: c.id, optionId: bestSwap.opt.id };
        }
      }

      // Third Wheel: warp forward if a 2-racer space is ahead
      const twOpts = opts.filter((o) => o.id.startsWith('third_wheel:'));
      if (twOpts.length > 0 && me) {
        const ahead = twOpts.find((o) => (o.spaceIndex ?? 0) > me.position + 1);
        if (ahead) return { type: 'RESOLVE_CHOICE', choiceId: c.id, optionId: ahead.id };
      }

      // Hypnotist: pull the furthest-ahead rival back to our space
      const hypOpts = opts.filter((o) => o.id.startsWith('hypnotist:'));
      if (hypOpts.length > 0 && me) {
        const leaderOpt = hypOpts
          .map((o) => ({
            opt: o,
            pos: state.activeRacers.find((r) => r.instanceId === o.targetInstanceId)?.position ?? 0,
          }))
          .sort((a, b) => b.pos - a.pos)[0];
        if (leaderOpt && leaderOpt.pos > me.position + 2) {
          return { type: 'RESOLVE_CHOICE', choiceId: c.id, optionId: leaderOpt.opt.id };
        }
      }

      // Cheerleader: cheer if we are in last place
      const cheerOpt = opts.find((o) => o.id === 'cheerleader');
      if (cheerOpt && me) {
        const onTrack = getActiveOnTrack(state);
        const minPos = Math.min(...onTrack.map((r) => r.position));
        if (me.position === minPos) {
          return { type: 'RESOLVE_CHOICE', choiceId: c.id, optionId: cheerOpt.id };
        }
      }

      return { type: 'RESOLVE_CHOICE', choiceId: c.id, optionId: 'roll' };
    }

    if (c.type === 'ROLL_DECISION') {
      const roll = c.currentRoll ?? 3;
      const alch = opts.find((o) => o.id === 'alchemist_4');
      if (alch) return { type: 'RESOLVE_CHOICE', choiceId: c.id, optionId: alch.id };

      const rocket = opts.find((o) => o.id === 'rocket_double');
      const me = state.activeRacers.find((r) => r.instanceId === c.racerInstanceId);
      if (rocket && (roll >= 4 || (me && me.position + roll * 2 >= 30))) {
        return { type: 'RESOLVE_CHOICE', choiceId: c.id, optionId: rocket.id };
      }

      const mag = opts.find((o) => o.id === 'magician_reroll');
      if (mag && roll <= 2) return { type: 'RESOLVE_CHOICE', choiceId: c.id, optionId: mag.id };

      const dm = opts.find((o) => o.id === 'dicemonger_reroll');
      if (dm && roll === 1) return { type: 'RESOLVE_CHOICE', choiceId: c.id, optionId: dm.id };

      return { type: 'RESOLVE_CHOICE', choiceId: c.id, optionId: 'confirm' };
    }

    return { type: 'RESOLVE_CHOICE', choiceId: c.id, optionId: opts[0].id };
  }

  if (state.phase === 'RACING' && !state.pendingChoice) {
    const activePid = state.turnOrder[state.currentTurnPlayerIndex];
    if (activePid === botId) {
      return { type: 'ROLL_DIE' };
    }
  }

  return null;
}
