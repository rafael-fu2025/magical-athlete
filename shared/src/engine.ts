import { ALL_RACER_IDS, RACERS } from './racers.js';
import { DEFAULT_GOLD_STACK, DEFAULT_SILVER_STACK, getTrackOrder, TRACKS } from './tracks.js';
import type {
  ActiveRacer,
  GameAction,
  GameLogEntry,
  GameSettings,
  GameState,
  PendingChoice,
  PlayerState,
  PublicGameState,
  RacerId,
  RaceResult,
} from './types.js';

export type RngFn = () => number;

const PLAYER_COLORS = ['#F04523', '#2D88DF', '#209E4F', '#9366CC', '#F59E0B', '#EC4899'];

let idSeq = 1;
function uid(prefix: string): string {
  idSeq += 1;
  return `${prefix}_${Date.now().toString(36)}_${idSeq}`;
}

export function defaultSettings(): GameSettings {
  return {
    trackSchedule: 'standard',
    doubleRacerThreePlayer: false,
    turnTimerSeconds: 45,
  };
}

export function shuffle<T>(items: T[], rng: RngFn = Math.random): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function rollDie(rng: RngFn = Math.random): number {
  return Math.floor(rng() * 6) + 1;
}

export function isDoubleRacerMode(state: GameState): boolean {
  return (
    state.players.length === 2 ||
    (state.players.length === 3 && state.settings.doubleRacerThreePlayer)
  );
}

export function racersPerRaceForPlayer(state: GameState): number {
  return isDoubleRacerMode(state) ? 2 : 1;
}

function addLog(
  state: GameState,
  kind: GameLogEntry['kind'],
  text: string,
  extra?: { racerId?: RacerId; playerId?: string }
): void {
  state.log.push({
    id: uid('log'),
    timestamp: Date.now(),
    raceNumber: state.raceNumber,
    kind,
    text,
    racerId: extra?.racerId,
    playerId: extra?.playerId,
  });
  if (state.log.length > 160) {
    state.log.splice(0, state.log.length - 160);
  }
}

export function createInitialGameState(
  roomCode: string,
  host: { id: string; name: string; avatarId?: string },
  settings: Partial<GameSettings> = {}
): GameState {
  const merged = { ...defaultSettings(), ...settings };
  const trackOrder = getTrackOrder(merged.trackSchedule);
  return {
    roomCode,
    hostId: host.id,
    phase: 'LOBBY',
    settings: merged,
    players: [
      {
        id: host.id,
        name: host.name,
        avatarId: host.avatarId ?? 'rocket',
        color: PLAYER_COLORS[0],
        isBot: false,
        connected: true,
        points: 0,
        goldChips: [],
        silverChips: [],
        bronzeChips: 0,
        hand: [],
        usedRacers: [],
        pickedForRace: [],
      },
    ],
    deck: [],
    raceNumber: 0,
    trackOrder,
    currentTrack: trackOrder[0],
    goldStack: [...DEFAULT_GOLD_STACK],
    silverStack: [...DEFAULT_SILVER_STACK],
    previousRaceWinners: [],
    draft: null,
    activeRacers: [],
    turnOrder: [],
    currentTurnPlayerIndex: 0,
    currentTurnRacerInstanceId: null,
    racersActedThisTurn: [],
    isFirstRoundOfRace: true,
    extraTurnsQueue: [],
    nextTurnOverridePlayerId: null,
    pendingChoice: null,
    lastDieRoll: null,
    preRaceQueue: [],
    raceHistory: [],
    eliminationCounter: 0,
    loopGuardCounter: 0,
    log: [],
    turnDeadlineAt: null,
  };
}

export function addPlayer(
  state: GameState,
  player: { id: string; name: string; avatarId?: string; isBot?: boolean }
): { ok: true } | { ok: false; error: string } {
  if (state.phase !== 'LOBBY') {
    return { ok: false, error: 'Game has already started.' };
  }
  if (state.players.length >= 6) {
    return { ok: false, error: 'Room is full (max 6 players).' };
  }
  if (state.players.some((p) => p.id === player.id)) {
    return { ok: false, error: 'Player already in room.' };
  }
  const color = PLAYER_COLORS[state.players.length % PLAYER_COLORS.length];
  state.players.push({
    id: player.id,
    name: player.name,
    avatarId: player.avatarId ?? 'star',
    color,
    isBot: Boolean(player.isBot),
    connected: true,
    points: 0,
    goldChips: [],
    silverChips: [],
    bronzeChips: 0,
    hand: [],
    usedRacers: [],
    pickedForRace: [],
  });
  return { ok: true };
}

export function removePlayer(state: GameState, playerId: string): void {
  state.players = state.players.filter((p) => p.id !== playerId);
  if (state.hostId === playerId && state.players.length > 0) {
    const nextHuman = state.players.find((p) => !p.isBot) ?? state.players[0];
    state.hostId = nextHuman.id;
  }
}

function rollOffWinner(playerIds: string[], rng: RngFn): { winnerIdx: number; rolls: Record<string, number> } {
  for (let attempt = 0; attempt < 20; attempt++) {
    const rolls: Record<string, number> = {};
    for (const pid of playerIds) {
      rolls[pid] = rollDie(rng);
    }
    const counts = new Map<number, number>();
    for (const v of Object.values(rolls)) {
      counts.set(v, (counts.get(v) ?? 0) + 1);
    }
    // Highest unique roll wins (if tie for highest, next highest unique wins)
    const uniqueValues = [...counts.entries()]
      .filter(([, c]) => c === 1)
      .map(([v]) => v)
      .sort((a, b) => b - a);
    if (uniqueValues.length > 0) {
      const winningVal = uniqueValues[0];
      const winnerIdx = playerIds.findIndex((pid) => rolls[pid] === winningVal);
      return { winnerIdx, rolls };
    }
  }
  const fallback: Record<string, number> = {};
  playerIds.forEach((pid, i) => {
    fallback[pid] = ((i + 1) % 6) + 1;
  });
  return { winnerIdx: 0, rolls: fallback };
}

function buildSnakeOrder(playerIds: string[], startIdx: number, twoPlayerDouble = false): string[] {
  const n = playerIds.length;
  const ordered: string[] = [];
  for (let i = 0; i < n; i++) {
    ordered.push(playerIds[(startIdx + i) % n]);
  }
  if (twoPlayerDouble && n === 2) {
    // Official 2-player variant (p.26): ABBAABBA
    const [a, b] = ordered;
    return [a, b, b, a, a, b, b, a];
  }
  return [...ordered, ...[...ordered].reverse()];
}

export function startGame(
  state: GameState,
  rng: RngFn = Math.random
): { ok: true } | { ok: false; error: string } {
  if (state.players.length < 2 || state.players.length > 6) {
    return { ok: false, error: 'Magical Athlete requires 2 to 6 players.' };
  }

  state.trackOrder = getTrackOrder(state.settings.trackSchedule);
  state.currentTrack = state.trackOrder[0];
  state.goldStack = [...DEFAULT_GOLD_STACK];
  state.silverStack = [...DEFAULT_SILVER_STACK];
  state.previousRaceWinners = [];
  state.raceHistory = [];
  state.raceNumber = 0;
  state.activeRacers = [];
  state.pendingChoice = null;
  state.lastDieRoll = null;
  state.extraTurnsQueue = [];
  state.nextTurnOverridePlayerId = null;
  state.log = [];

  for (const p of state.players) {
    p.points = 0;
    p.goldChips = [];
    p.silverChips = [];
    p.bronzeChips = 0;
    p.hand = [];
    p.usedRacers = [];
    p.pickedForRace = [];
  }

  state.deck = shuffle([...ALL_RACER_IDS], rng);
  const playerIds = state.players.map((p) => p.id);
  const { winnerIdx, rolls } = rollOffWinner(playerIds, rng);

  const is2P = state.players.length === 2;
  const is3PDouble = state.players.length === 3 && state.settings.doubleRacerThreePlayer;
  const totalRounds = is3PDouble ? 4 : 2;
  const cardsPerRound = is2P ? 8 : state.players.length * 2;
  const pool = state.deck.splice(0, cardsPerRound);
  const pickOrder = buildSnakeOrder(playerIds, winnerIdx, is2P);

  state.draft = {
    round: 1,
    totalRounds,
    pool,
    pickOrder,
    pickIndex: 0,
    firstDrafterIndex: winnerIdx,
    rollOffRolls: rolls,
  };
  state.phase = 'DRAFTING';

  const firstDrafter = state.players[winnerIdx];
  addLog(
    state,
    'draft',
    `Draft roll-off complete! ${firstDrafter.name} drafts first (Round 1 of ${totalRounds}).`,
    { playerId: firstDrafter.id }
  );
  return { ok: true };
}

function getPlayer(state: GameState, playerId: string): PlayerState | undefined {
  return state.players.find((p) => p.id === playerId);
}

function getRacerInst(state: GameState, instanceId: string): ActiveRacer | undefined {
  return state.activeRacers.find((r) => r.instanceId === instanceId);
}

export function getActiveOnTrack(state: GameState): ActiveRacer[] {
  return state.activeRacers.filter((r) => !r.eliminated && r.finishedPlace === null);
}

export function getLeadRacers(state: GameState): ActiveRacer[] {
  const onTrack = getActiveOnTrack(state);
  if (onTrack.length === 0) return [];
  const maxPos = Math.max(...onTrack.map((r) => r.position));
  return onTrack.filter((r) => r.position === maxPos);
}

export function getLastPlaceRacers(state: GameState): ActiveRacer[] {
  const onTrack = getActiveOnTrack(state);
  if (onTrack.length === 0) return [];
  const minPos = Math.min(...onTrack.map((r) => r.position));
  return onTrack.filter((r) => r.position === minPos);
}

export function getEffectivePower(state: GameState, racer: ActiveRacer): RacerId {
  if (racer.eliminated || racer.finishedPlace !== null) {
    return racer.effectivePowerId;
  }
  if (racer.effectivePowerId === 'copycat') {
    const leaders = getLeadRacers(state).filter((l) => l.instanceId !== racer.instanceId);
    if (leaders.length === 0) return 'copycat';
    const chosen =
      leaders.find((l) => l.racerId === racer.copiedRacerId) ?? leaders[0];
    const leaderPower =
      chosen.effectivePowerId === 'copycat' ? 'copycat' : chosen.effectivePowerId;
    // Copycat never copies "before my race" powers (Egg, Twin, Sisyphus)
    if (leaderPower === 'egg' || leaderPower === 'twin' || leaderPower === 'sisyphus') {
      return 'copycat';
    }
    return leaderPower;
  }
  return racer.effectivePowerId;
}

function hasActivePower(state: GameState, powerId: RacerId, excludeInstanceId?: string): ActiveRacer[] {
  return getActiveOnTrack(state).filter(
    (r) => r.instanceId !== excludeInstanceId && getEffectivePower(state, r) === powerId
  );
}

function awardBronzePoints(state: GameState, playerId: string, delta: number, reason: string): void {
  const p = getPlayer(state, playerId);
  if (!p) return;
  if (delta < 0) {
    const lost = Math.min(p.points, Math.abs(delta));
    p.points = Math.max(0, p.points - lost);
    p.bronzeChips = Math.max(0, p.bronzeChips - lost);
    if (lost > 0) {
      addLog(state, 'power', `${p.name} loses ${lost} point chip (${reason}).`, { playerId });
    }
  } else if (delta > 0) {
    p.points += delta;
    p.bronzeChips += delta;
    addLog(state, 'power', `${p.name} earns +${delta} bronze point chip (${reason}).`, { playerId });
  }
}

function getClockwiseRacers(state: GameState, startPlayerId: string): ActiveRacer[] {
  const n = state.turnOrder.length;
  const startIdx = Math.max(0, state.turnOrder.indexOf(startPlayerId));
  const ordered: ActiveRacer[] = [];
  for (let offset = 0; offset < n; offset++) {
    const pid = state.turnOrder[(startIdx + offset) % n];
    const racers = getActiveOnTrack(state).filter((r) => r.ownerId === pid);
    ordered.push(...racers);
  }
  return ordered;
}

function triggerScoochers(state: GameState, sourceRacer: ActiveRacer, reason: string, rng: RngFn): void {
  if (state.phase !== 'RACING') return;
  if (state.loopGuardCounter >= 24) return;
  const scoochers = hasActivePower(state, 'scoocher', sourceRacer.instanceId);
  for (const sc of scoochers) {
    if (state.phase !== 'RACING') return;
    if (state.loopGuardCounter >= 24) return;
    state.loopGuardCounter += 1;
    addLog(state, 'power', `Scoocher scooches +1 (${reason})!`, {
      racerId: sc.racerId,
      playerId: sc.ownerId,
    });
    moveRacer(state, sc, 1, { isMainMove: false, source: 'power' }, rng);
  }
}

function enforceHugeBaby(state: GameState, arrivedRacer: ActiveRacer, rng: RngFn): void {
  if (arrivedRacer.position === 0 || arrivedRacer.position >= 30) return;
  if (arrivedRacer.eliminated || arrivedRacer.finishedPlace !== null) return;

  // Check if Huge Baby is on this space (original Huge Baby takes priority over Copycat)
  const hugeBabies = getActiveOnTrack(state)
    .filter((r) => r.position === arrivedRacer.position && getEffectivePower(state, r) === 'huge_baby')
    .sort((a, b) => (a.effectivePowerId === 'huge_baby' ? -1 : b.effectivePowerId === 'huge_baby' ? 1 : 0));

  if (hugeBabies.length === 0) return;

  const primaryHB = hugeBabies[0];
  const othersOnSpace = getActiveOnTrack(state).filter(
    (r) => r.position === primaryHB.position && r.instanceId !== primaryHB.instanceId
  );

  for (const other of othersOnSpace) {
    const pushPos = Math.max(0, primaryHB.position - 1);
    other.position = pushPos;
    addLog(
      state,
      'power',
      `Huge Baby bumps ${RACERS[other.racerId].name} back to space ${pushPos} (doesn't count as a move)!`,
      { racerId: primaryHB.racerId, playerId: primaryHB.ownerId }
    );
    triggerScoochers(state, primaryHB, 'Huge Baby bump', rng);
    // Recursively check landing triggers for the bumped racer
    if (state.loopGuardCounter < 24) {
      state.loopGuardCounter += 1;
      resolveStopTriggers(state, other, rng);
    }
  }
}

function checkRaceFinish(state: GameState, finisher: ActiveRacer): boolean {
  if (finisher.position < 30 || finisher.finishedPlace !== null || finisher.eliminated) {
    return false;
  }
  finisher.position = 30;
  const alreadyFirst = state.activeRacers.find((r) => r.finishedPlace === 1);

  if (!alreadyFirst) {
    finisher.finishedPlace = 1;
    const goldVal = state.goldStack.shift() ?? 3;
    const owner = getPlayer(state, finisher.ownerId);
    if (owner) {
      owner.goldChips.push(goldVal);
      owner.points += goldVal;
    }
    state.previousRaceWinners.push(finisher.racerId);
    addLog(
      state,
      'finish',
      `🏆 ${RACERS[finisher.racerId].name} (${owner?.name}) crosses the finish line in 1ST PLACE for ${goldVal} pts!`,
      { racerId: finisher.racerId, playerId: finisher.ownerId }
    );

    // Check Mastermind prediction!
    const masterminds = state.activeRacers.filter(
      (r) =>
        !r.eliminated &&
        getEffectivePower(state, r) === 'mastermind' &&
        r.mastermindPrediction === finisher.instanceId
    );
    if (masterminds.length > 0) {
      const mm = masterminds[0];
      const silverVal = state.silverStack.shift() ?? 1;
      const mmOwner = getPlayer(state, mm.ownerId);
      if (mmOwner) {
        mmOwner.silverChips.push(silverVal);
        mmOwner.points += silverVal;
      }
      if (mm.finishedPlace === null) {
        mm.finishedPlace = 2;
      }
      addLog(
        state,
        'finish',
        `🦉 Mastermind (${mmOwner?.name}) predicted ${RACERS[finisher.racerId].name} to win! Race ends immediately and Mastermind takes 2ND PLACE (+${silverVal} pts)!`,
        { racerId: mm.racerId, playerId: mm.ownerId }
      );
      concludeRace(
        state,
        finisher,
        mm,
        goldVal,
        silverVal,
        `Mastermind correctly predicted ${RACERS[finisher.racerId].name} to win!`,
        { playerId: mm.ownerId, predictedRacerId: finisher.racerId }
      );
      return true;
    }

    // Check if no other active racers remain (e.g., M.O.U.T.H. eliminated everyone else)
    const remaining = getActiveOnTrack(state);
    if (remaining.length === 0) {
      // Discard silver rosette per M.O.U.T.H. rule (p.24)
      state.silverStack.shift();
      addLog(state, 'finish', 'No other racers remain on the track — silver rosette discarded!');
      concludeRace(
        state,
        finisher,
        null,
        goldVal,
        0,
        'Only one racer survived to cross the finish line.'
      );
      return true;
    }
    return false;
  } else {
    finisher.finishedPlace = 2;
    const silverVal = state.silverStack.shift() ?? 1;
    const owner = getPlayer(state, finisher.ownerId);
    if (owner) {
      owner.silverChips.push(silverVal);
      owner.points += silverVal;
    }
    addLog(
      state,
      'finish',
      `🥈 ${RACERS[finisher.racerId].name} (${owner?.name}) takes 2ND PLACE for ${silverVal} pts! Race over!`,
      { racerId: finisher.racerId, playerId: finisher.ownerId }
    );
    const firstGold =
      getPlayer(state, alreadyFirst.ownerId)?.goldChips.slice(-1)[0] ?? 3;
    concludeRace(
      state,
      alreadyFirst,
      finisher,
      firstGold,
      silverVal,
      `${RACERS[alreadyFirst.racerId].name} took 1st and ${RACERS[finisher.racerId].name} took 2nd.`
    );
    return true;
  }
}

function concludeRace(
  state: GameState,
  first: ActiveRacer | null,
  second: ActiveRacer | null,
  goldVal: number,
  silverVal: number,
  reason: string,
  mastermindHit?: { playerId: string; predictedRacerId: RacerId }
): void {
  const result: RaceResult = {
    raceNumber: state.raceNumber,
    track: state.currentTrack,
    firstPlace: first
      ? { playerId: first.ownerId, racerId: first.racerId, points: goldVal }
      : null,
    secondPlace: second
      ? { playerId: second.ownerId, racerId: second.racerId, points: silverVal }
      : null,
    eliminatedRacers: state.activeRacers
      .filter((r) => r.eliminated)
      .map((r) => ({ playerId: r.ownerId, racerId: r.racerId })),
    mastermindHit,
    reason,
  };
  state.raceHistory.push(result);
  state.pendingChoice = null;
  state.extraTurnsQueue = [];
  state.nextTurnOverridePlayerId = null;

  if (state.raceNumber >= 4) {
    state.phase = 'GAME_OVER';
    const maxPts = Math.max(...state.players.map((p) => p.points));
    const winners = state.players.filter((p) => p.points === maxPts).map((p) => p.name);
    addLog(
      state,
      'finish',
      winners.length > 1
        ? `🎉 Championship Tie! ${winners.join(' & ')} celebrate together with ${maxPts} pts!`
        : `🏆 ${winners[0]} wins the Magical Athlete Championship with ${maxPts} pts!`
    );
  } else {
    state.phase = 'RACE_SUMMARY';
  }
}

function resolveStopTriggers(state: GameState, stoppedRacer: ActiveRacer, rng: RngFn): void {
  if (state.phase !== 'RACING') return;
  if (stoppedRacer.eliminated || stoppedRacer.finishedPlace !== null) return;

  // Enforce Huge Baby first so positions settle before stopping triggers
  enforceHugeBaby(state, stoppedRacer, rng);
  if (state.phase !== 'RACING' || stoppedRacer.eliminated || stoppedRacer.finishedPlace !== null) return;

  // 1. RACETRACK SPACES (Wild Wilds)
  const track = TRACKS[state.currentTrack];
  const space = track.spaces[stoppedRacer.position];
  if (space) {
    if (space.type === 'star') {
      awardBronzePoints(state, stoppedRacer.ownerId, 1, `Star space ${space.index}`);
    } else if (space.type === 'trip') {
      if (!stoppedRacer.tripped) {
        stoppedRacer.tripped = true;
        addLog(
          state,
          'track',
          `🪨 ${RACERS[stoppedRacer.racerId].name} hits a Trip Rock on space ${space.index} and trips!`,
          { racerId: stoppedRacer.racerId, playerId: stoppedRacer.ownerId }
        );
      }
    } else if (space.type === 'arrow' && space.arrowDelta) {
      addLog(
        state,
        'track',
        `➡️ ${RACERS[stoppedRacer.racerId].name} hits a ${space.arrowDelta > 0 ? `+${space.arrowDelta}` : space.arrowDelta} arrow on space ${space.index}!`,
        { racerId: stoppedRacer.racerId, playerId: stoppedRacer.ownerId }
      );
      if (state.loopGuardCounter < 24) {
        state.loopGuardCounter += 1;
        moveRacer(state, stoppedRacer, space.arrowDelta, { isMainMove: false, source: 'track' }, rng);
      }
      return; // Arrow moved racer to a new space, whose own stop triggers already fired
    }
  }

  if (state.phase !== 'RACING' || stoppedRacer.eliminated || stoppedRacer.finishedPlace !== null) return;

  // 2. CURRENT PLAYER -> 3. OTHER PLAYERS clockwise
  const activePlayerId = state.turnOrder[state.currentTurnPlayerIndex] ?? stoppedRacer.ownerId;
  const orderedRacers = getClockwiseRacers(state, activePlayerId);

  const racersOnSameSpace = getActiveOnTrack(state).filter(
    (r) => r.position === stoppedRacer.position
  );

  for (const r of orderedRacers) {
    if (state.phase !== 'RACING') return;
    if (r.eliminated || r.finishedPlace !== null) continue;
    const eff = getEffectivePower(state, r);

    // Baba Yaga: trip any racer that stops on my space, or when I stop on theirs
    if (eff === 'baba_yaga' && stoppedRacer.position > 0) {
      if (r.instanceId === stoppedRacer.instanceId) {
        const others = racersOnSameSpace.filter((o) => o.instanceId !== r.instanceId);
        for (const victim of others) {
          if (!victim.tripped) {
            victim.tripped = true;
            addLog(state, 'power', `🏚️ Baba Yaga lands on ${RACERS[victim.racerId].name} and trips them!`, {
              racerId: r.racerId,
              playerId: r.ownerId,
            });
            triggerScoochers(state, r, 'Baba Yaga', rng);
          }
        }
      } else if (r.position === stoppedRacer.position && !stoppedRacer.tripped) {
        stoppedRacer.tripped = true;
        addLog(
          state,
          'power',
          `🏚️ ${RACERS[stoppedRacer.racerId].name} stops on Baba Yaga and trips!`,
          { racerId: r.racerId, playerId: r.ownerId }
        );
        triggerScoochers(state, r, 'Baba Yaga', rng);
      }
    }

    // M.O.U.T.H.: when I stop on a space with exactly one other racer, eliminate them
    if (
      eff === 'mouth' &&
      r.instanceId === stoppedRacer.instanceId &&
      stoppedRacer.position > 0 &&
      stoppedRacer.position < 30
    ) {
      const currentSame = getActiveOnTrack(state).filter(
        (o) => o.position === stoppedRacer.position && o.instanceId !== r.instanceId
      );
      if (currentSame.length === 1) {
        const victim = currentSame[0];
        victim.eliminated = true;
        state.eliminationCounter += 1;
        victim.eliminatedOrder = state.eliminationCounter;
        addLog(
          state,
          'power',
          `👄 M.O.U.T.H. CHOMPS ${RACERS[victim.racerId].name} on space ${stoppedRacer.position}! Eliminated from the race!`,
          { racerId: r.racerId, playerId: r.ownerId }
        );
        triggerScoochers(state, r, 'M.O.U.T.H. Chomp', rng);
        // Check if only 1 or 0 racers left
        const survivors = getActiveOnTrack(state);
        if (survivors.length === 0) {
          concludeRace(state, null, null, 0, 0, 'All racers were eliminated!');
          return;
        }
      }
    }

    // Romantic: when anyone stops on a space with exactly one other racer, I move 2
    if (eff === 'romantic' && stoppedRacer.position > 0 && stoppedRacer.position < 30) {
      const currentSame = getActiveOnTrack(state).filter(
        (o) => o.position === stoppedRacer.position
      );
      if (currentSame.length === 2 && state.loopGuardCounter < 24) {
        state.loopGuardCounter += 1;
        addLog(
          state,
          'power',
          `💘 Ah, Love! Two racers share space ${stoppedRacer.position} — Romantic moves +2!`,
          { racerId: r.racerId, playerId: r.ownerId }
        );
        moveRacer(state, r, 2, { isMainMove: false, source: 'power' }, rng);
        triggerScoochers(state, r, 'Romantic', rng);
      }
    }

    // Duelist: when sharing a space (non-Start), shout DUEL! (auto-roll duel for crisp flow)
    if (eff === 'duelist' && stoppedRacer.position > 0 && stoppedRacer.position < 30) {
      const opponents = getActiveOnTrack(state).filter(
        (o) => o.position === r.position && o.instanceId !== r.instanceId
      );
      if (
        (r.instanceId === stoppedRacer.instanceId || r.position === stoppedRacer.position) &&
        opponents.length > 0 &&
        state.loopGuardCounter < 20
      ) {
        const opponent =
          r.instanceId === stoppedRacer.instanceId ? opponents[0] : stoppedRacer;
        if (!opponent.eliminated && opponent.finishedPlace === null && opponent.position === r.position) {
          state.loopGuardCounter += 1;
          const duelistRoll = rollDie(rng);
          const oppRoll = rollDie(rng);
          const winner = duelistRoll >= oppRoll ? r : opponent;
          addLog(
            state,
            'power',
            `⚔️ DUEL! Duelist (${duelistRoll}) vs ${RACERS[opponent.racerId].name} (${oppRoll}) — ${RACERS[winner.racerId].name} wins and moves +2!`,
            { racerId: r.racerId, playerId: r.ownerId }
          );
          triggerScoochers(state, r, 'Duelist Duel', rng);
          moveRacer(state, winner, 2, { isMainMove: false, source: 'power' }, rng);
        }
      }
    }
  }
}

export function moveRacer(
  state: GameState,
  racer: ActiveRacer,
  delta: number,
  opts: { isMainMove: boolean; source: 'main' | 'power' | 'track' },
  rng: RngFn = Math.random
): void {
  if (state.phase !== 'RACING') return;
  if (racer.eliminated || racer.finishedPlace !== null) return;
  if (delta === 0) return; // Moving 0 does not count as moving!

  const startPos = racer.position;
  const eff = getEffectivePower(state, racer);
  let targetPos = startPos;
  let leaptoadSkips = 0;

  if (delta > 0 && eff === 'leaptoad') {
    // Leaptoad skips occupied spaces while moving forward!
    let stepsLeft = delta;
    let cursor = startPos;
    while (stepsLeft > 0 && cursor < 30) {
      cursor += 1;
      const occupied =
        cursor < 30 &&
        getActiveOnTrack(state).some(
          (o) => o.instanceId !== racer.instanceId && o.position === cursor
        );
      if (occupied) {
        leaptoadSkips += 1;
        continue;
      }
      stepsLeft -= 1;
    }
    targetPos = cursor;
  } else {
    targetPos = startPos + delta;
  }

  // Stickler check: other racers must land on 30 exactly to cross finish!
  const sticklers = hasActivePower(state, 'stickler', racer.instanceId);
  if (sticklers.length > 0 && targetPos > 30) {
    addLog(
      state,
      'power',
      `📏 Stickler says "ACTUALLY..." — ${RACERS[racer.racerId].name} overshot Finish (${targetPos}) and doesn't move!`,
      { racerId: sticklers[0].racerId, playerId: sticklers[0].ownerId }
    );
    triggerScoochers(state, sticklers[0], 'Stickler', rng);
    return;
  }

  targetPos = Math.max(0, Math.min(30, targetPos));
  if (targetPos === startPos) return;

  // Snapshot racers at startPos for Suckerfish before moving
  const suckerfishRiders = getActiveOnTrack(state).filter(
    (o) =>
      o.instanceId !== racer.instanceId &&
      o.position === startPos &&
      getEffectivePower(state, o) === 'suckerfish'
  );

  // Snapshot passed racers (started behind, ended ahead)
  const passedRacers =
    targetPos > startPos
      ? getActiveOnTrack(state).filter(
          (o) =>
            o.instanceId !== racer.instanceId &&
            startPos < o.position &&
            targetPos > o.position
        )
      : [];

  racer.position = targetPos;
  racer.movedThisTurn = true;
  addLog(
    state,
    'move',
    `${RACERS[racer.racerId].badge} ${RACERS[racer.racerId].name} moves ${delta > 0 ? `+${delta}` : delta} → space ${targetPos === 30 ? 'FINISH' : targetPos}.`,
    { racerId: racer.racerId, playerId: racer.ownerId }
  );

  // Leaptoad skipped spaces trigger Scoocher once per space skipped (p.25)
  for (let i = 0; i < leaptoadSkips; i++) {
    triggerScoochers(state, racer, 'Leaptoad skip', rng);
  }

  // Passing triggers: Banana & Centaur
  for (const passed of passedRacers) {
    if (state.phase !== 'RACING') return;
    if (getEffectivePower(state, passed) === 'banana') {
      if (!racer.tripped) {
        racer.tripped = true;
        addLog(
          state,
          'power',
          `🍌 ${RACERS[racer.racerId].name} passed Banana and TRIPS!`,
          { racerId: passed.racerId, playerId: passed.ownerId }
        );
        triggerScoochers(state, passed, 'Banana slip', rng);
      }
    }
    if (eff === 'centaur' && !passed.eliminated && passed.finishedPlace === null) {
      addLog(
        state,
        'power',
        `🐎 Centaur HOOFWHACKS ${RACERS[passed.racerId].name} back 2 spaces!`,
        { racerId: racer.racerId, playerId: racer.ownerId }
      );
      triggerScoochers(state, racer, 'Centaur Hoofwhack', rng);
      if (state.loopGuardCounter < 24) {
        state.loopGuardCounter += 1;
        moveRacer(state, passed, -2, { isMainMove: false, source: 'power' }, rng);
      }
    }
  }

  // Suckerfish ride-along (auto-rides forward when beneficial, including across finish!)
  for (const sf of suckerfishRiders) {
    if (state.phase !== 'RACING') return;
    if (targetPos > startPos && !sf.eliminated && sf.finishedPlace === null) {
      sf.position = targetPos;
      addLog(
        state,
        'power',
        `🐟 Suckerfish hitches a ride with ${RACERS[racer.racerId].name} to space ${targetPos === 30 ? 'FINISH' : targetPos}!`,
        { racerId: sf.racerId, playerId: sf.ownerId }
      );
      triggerScoochers(state, sf, 'Suckerfish ride', rng);
      if (checkRaceFinish(state, sf)) return;
    }
  }

  // Check if mover crossed Finish
  if (checkRaceFinish(state, racer)) return;

  // Resolve stopping triggers on destination space
  resolveStopTriggers(state, racer, rng);
}

function warpRacer(state: GameState, racer: ActiveRacer, destSpace: number, reason: string, rng: RngFn): void {
  if (state.phase !== 'RACING') return;
  const clamped = Math.max(0, Math.min(30, destSpace));
  racer.position = clamped;
  addLog(
    state,
    'power',
    `🌀 ${RACERS[racer.racerId].name} warps to space ${clamped} (${reason}).`,
    { racerId: racer.racerId, playerId: racer.ownerId }
  );
  if (checkRaceFinish(state, racer)) return;
  resolveStopTriggers(state, racer, rng);
}

function beginRacePickPhase(state: GameState): void {
  state.raceNumber += 1;
  state.currentTrack = state.trackOrder[state.raceNumber - 1] ?? 'mild';
  state.activeRacers = [];
  state.pendingChoice = null;
  state.lastDieRoll = null;
  state.extraTurnsQueue = [];
  state.nextTurnOverridePlayerId = null;
  state.racersActedThisTurn = [];
  state.isFirstRoundOfRace = true;
  state.eliminationCounter = 0;

  for (const p of state.players) {
    p.pickedForRace = [];
  }
  state.phase = 'RACE_PICK';
  addLog(
    state,
    'system',
    `🏁 Race ${state.raceNumber} of 4 — ${TRACKS[state.currentTrack].name}! Pick ${racersPerRaceForPlayer(state)} racer${racersPerRaceForPlayer(state) > 1 ? 's' : ''} in secret.`
  );
}

function startRaceFromPicks(state: GameState, rng: RngFn): void {
  const playerIds = state.players.map((p) => p.id);

  // Determine who goes first
  let startIdx = 0;
  if (state.raceNumber === 1) {
    const { winnerIdx } = rollOffWinner(playerIds, rng);
    startIdx = winnerIdx;
  } else {
    // Official rule (p.18 & p.26):
    // In 2-player variant, player who received lower points in last race goes first
    // In 3-6 players, player with farthest behind (or first eliminated) racer in last race goes first
    const lastRace = state.raceHistory[state.raceHistory.length - 1];
    if (state.players.length === 2 && lastRace) {
      const p0Pts =
        (lastRace.firstPlace?.playerId === playerIds[0] ? lastRace.firstPlace.points : 0) +
        (lastRace.secondPlace?.playerId === playerIds[0] ? lastRace.secondPlace.points : 0);
      const p1Pts =
        (lastRace.firstPlace?.playerId === playerIds[1] ? lastRace.firstPlace.points : 0) +
        (lastRace.secondPlace?.playerId === playerIds[1] ? lastRace.secondPlace.points : 0);
      if (p0Pts < p1Pts) startIdx = 0;
      else if (p1Pts < p0Pts) startIdx = 1;
      else startIdx = rollOffWinner(playerIds, rng).winnerIdx;
    } else if (state.activeRacers.length > 0) {
      const eliminated = state.activeRacers
        .filter((r) => r.eliminated)
        .sort((a, b) => (a.eliminatedOrder ?? 99) - (b.eliminatedOrder ?? 99));
      if (eliminated.length > 0) {
        startIdx = Math.max(0, playerIds.indexOf(eliminated[0].ownerId));
      } else {
        const unfinished = state.activeRacers
          .filter((r) => r.finishedPlace === null)
          .sort((a, b) => a.position - b.position);
        if (unfinished.length > 0) {
          startIdx = Math.max(0, playerIds.indexOf(unfinished[0].ownerId));
        }
      }
    }
  }

  state.turnOrder = playerIds;
  state.currentTurnPlayerIndex = startIdx;
  state.activeRacers = [];
  state.preRaceQueue = [];

  for (const p of state.players) {
    p.pickedForRace.forEach((rid, idx) => {
      // Remove from hand, add to usedRacers
      const handIdx = p.hand.indexOf(rid);
      if (handIdx >= 0) p.hand.splice(handIdx, 1);
      p.usedRacers.push(rid);

      const inst: ActiveRacer = {
        instanceId: `${p.id}:r${state.raceNumber}_${idx}`,
        ownerId: p.id,
        racerId: rid,
        effectivePowerId: rid,
        position: 0,
        tripped: false,
        finishedPlace: null,
        eliminated: false,
        turnStartPos: 0,
        movedThisTurn: false,
        firstTurnTaken: false,
      };
      state.activeRacers.push(inst);

      // Queue pre-race powers
      if (rid === 'sisyphus') {
        awardBronzePoints(state, p.id, 4, 'Sisyphus Keep Rollin\'');
      } else if (rid === 'egg' || (rid === 'twin' && state.previousRaceWinners.length > 0)) {
        state.preRaceQueue.push(inst.instanceId);
      }
    });
    p.pickedForRace = [];
  }

  addLog(
    state,
    'system',
    `Racers revealed on Start! ${state.players[startIdx].name} goes first.`
  );

  processPreRaceQueue(state, rng);
}

function processPreRaceQueue(state: GameState, rng: RngFn): void {
  while (state.preRaceQueue.length > 0) {
    const instId = state.preRaceQueue.shift()!;
    const inst = getRacerInst(state, instId);
    if (!inst) continue;

    if (inst.effectivePowerId === 'egg') {
      const drawn = state.deck.splice(0, 3);
      if (drawn.length > 0) {
        state.phase = 'PRE_RACE';
        state.pendingChoice = {
          id: uid('choice'),
          type: 'EGG_PICK',
          playerId: inst.ownerId,
          racerInstanceId: inst.instanceId,
          prompt: '🥚 Egg — Scramble! Pick 1 of these 3 racers to adopt its powers:',
          options: drawn.map((rid) => ({
            id: rid,
            label: RACERS[rid].name,
            detail: RACERS[rid].powerText,
            racerId: rid,
          })),
        };
        return;
      }
    } else if (inst.effectivePowerId === 'twin' && state.previousRaceWinners.length > 0) {
      const uniqueWinners = [...new Set(state.previousRaceWinners)];
      state.phase = 'PRE_RACE';
      state.pendingChoice = {
        id: uid('choice'),
        type: 'TWIN_PICK',
        playerId: inst.ownerId,
        racerInstanceId: inst.instanceId,
        prompt: '👯 Twin — Double Dip! Pick a previous race winner to copy:',
        options: [
          ...uniqueWinners.map((rid) => ({
            id: rid,
            label: RACERS[rid].name,
            detail: RACERS[rid].powerText,
            racerId: rid,
          })),
          { id: 'skip', label: 'Keep No Power', detail: 'Skip copying' },
        ],
      };
      return;
    }
  }

  state.phase = 'RACING';
  startPlayerTurn(state, rng);
}

function startPlayerTurn(state: GameState, rng: RngFn): void {
  if (state.phase !== 'RACING') return;
  state.loopGuardCounter = 0;

  const currentPlayerId = state.turnOrder[state.currentTurnPlayerIndex];
  const myActiveRacers = getActiveOnTrack(state).filter(
    (r) => r.ownerId === currentPlayerId && !state.racersActedThisTurn.includes(r.instanceId)
  );

  // If current player has no active racers left (finished or eliminated), advance
  if (myActiveRacers.length === 0) {
    if (getActiveOnTrack(state).length === 0) {
      concludeRace(state, null, null, 0, 0, 'No active racers remain.');
      return;
    }
    advanceToNextPlayer(state, rng);
    return;
  }

  if (myActiveRacers.length > 1) {
    state.currentTurnRacerInstanceId = null;
    state.pendingChoice = {
      id: uid('choice'),
      type: 'CHOOSE_ACTIVE_RACER',
      playerId: currentPlayerId,
      racerInstanceId: myActiveRacers[0].instanceId,
      prompt: 'Choose which of your racers takes a turn first:',
      options: myActiveRacers.map((r) => ({
        id: r.instanceId,
        label: `${RACERS[r.racerId].badge} ${RACERS[r.racerId].name} (Space ${r.position})`,
        detail: r.tripped ? 'Tripped — will recover this turn' : RACERS[r.effectivePowerId].powerText,
        racerId: r.racerId,
        targetInstanceId: r.instanceId,
      })),
    };
    return;
  }

  beginRacerTurn(state, myActiveRacers[0], rng);
}

function beginRacerTurn(state: GameState, racer: ActiveRacer, rng: RngFn): void {
  state.currentTurnRacerInstanceId = racer.instanceId;
  racer.turnStartPos = racer.position;
  racer.movedThisTurn = false;
  state.pendingChoice = null;

  const eff = getEffectivePower(state, racer);

  // Mastermind first-turn prediction
  if (eff === 'mastermind' && !racer.firstTurnTaken && !racer.mastermindPrediction) {
    state.pendingChoice = {
      id: uid('choice'),
      type: 'MASTERMIND_PREDICT',
      playerId: racer.ownerId,
      racerInstanceId: racer.instanceId,
      prompt: '🦉 Mastermind — Predict which racer will win this race!',
      options: state.activeRacers
        .filter((r) => !r.eliminated)
        .map((r) => ({
          id: r.instanceId,
          label: `${RACERS[r.racerId].badge} ${RACERS[r.racerId].name} (${getPlayer(state, r.ownerId)?.name})`,
          detail: RACERS[r.effectivePowerId].powerText,
          racerId: r.racerId,
          targetInstanceId: r.instanceId,
        })),
    };
    return;
  }

  racer.firstTurnTaken = true;

  // Check Tripped recovery (p.21: skip main move, stand upright)
  if (racer.tripped) {
    racer.tripped = false;
    addLog(
      state,
      'system',
      `💫 ${RACERS[racer.racerId].name} recovers from tripping and stands back up (skips main move).`,
      { racerId: racer.racerId, playerId: racer.ownerId }
    );
    finishRacerTurn(state, racer, rng);
    return;
  }

  // Hare: when starting turn alone in the lead, skip main move and get 1 bronze chip
  if (eff === 'hare') {
    const leaders = getLeadRacers(state);
    if (leaders.length === 1 && leaders[0].instanceId === racer.instanceId) {
      awardBronzePoints(state, racer.ownerId, 1, 'Hare Hubris (alone in lead)');
      addLog(
        state,
        'power',
        `🐰 Hare is alone in the lead — Hubris kicks in! Skips main move and takes +1 bronze chip.`,
        { racerId: racer.racerId, playerId: racer.ownerId }
      );
      triggerScoochers(state, racer, 'Hare Hubris', rng);
      finishRacerTurn(state, racer, rng);
      return;
    }
  }

  // Lovable Loser: before main move, get 1 bronze chip if alone in last place
  if (eff === 'lovable_loser') {
    const lasts = getLastPlaceRacers(state);
    if (lasts.length === 1 && lasts[0].instanceId === racer.instanceId) {
      awardBronzePoints(state, racer.ownerId, 1, "Lovable Loser D'Aww");
      triggerScoochers(state, racer, 'Lovable Loser', rng);
    }
  }

  // Party Animal: mandatory before main move — all other racers move 1 space towards Party Animal
  if (eff === 'party_animal') {
    const others = getActiveOnTrack(state).filter((o) => o.instanceId !== racer.instanceId);
    let anyMoved = false;
    for (const o of others) {
      if (state.phase !== 'RACING') return;
      if (o.position > racer.position) {
        anyMoved = true;
        moveRacer(state, o, -1, { isMainMove: false, source: 'power' }, rng);
      } else if (o.position < racer.position) {
        anyMoved = true;
        moveRacer(state, o, 1, { isMainMove: false, source: 'power' }, rng);
      }
    }
    if (anyMoved) {
      addLog(state, 'power', `🥳 Party Animal pulls all racers 1 space closer!`, {
        racerId: racer.racerId,
        playerId: racer.ownerId,
      });
      triggerScoochers(state, racer, 'Party Animal', rng);
    }
    if (state.phase !== 'RACING') return;
  }

  offerBeforeMainMoveOrRoll(state, racer, false);
}

function offerBeforeMainMoveOrRoll(
  state: GameState,
  racer: ActiveRacer,
  usedBeforePower: boolean
): void {
  const eff = getEffectivePower(state, racer);
  const options: NonNullable<PendingChoice['options']> = [];

  if (!usedBeforePower) {
    if (eff === 'cheerleader') {
      options.push({
        id: 'cheerleader',
        label: '📣 Cheer Last Place (+2) & Move +1',
        detail: 'Make racer(s) in last place move 2, then you move 1',
      });
    }
    if (eff === 'hypnotist') {
      const targets = getActiveOnTrack(state).filter(
        (o) => o.instanceId !== racer.instanceId && o.position !== racer.position
      );
      for (const t of targets) {
        options.push({
          id: `hypnotist:${t.instanceId}`,
          label: `🌀 Warp ${RACERS[t.racerId].name} (Space ${t.position}) to your space`,
          targetInstanceId: t.instanceId,
          racerId: t.racerId,
        });
      }
    }
    if (eff === 'third_wheel') {
      const counts = new Map<number, number>();
      for (const o of getActiveOnTrack(state)) {
        counts.set(o.position, (counts.get(o.position) ?? 0) + 1);
      }
      const validSpaces = [...counts.entries()]
        .filter(([pos, c]) => c === 2 && pos !== racer.position)
        .map(([pos]) => pos)
        .sort((a, b) => b - a);
      for (const sp of validSpaces) {
        options.push({
          id: `third_wheel:${sp}`,
          label: `🛞 Warp to Space ${sp} (2 racers)`,
          spaceIndex: sp,
        });
      }
    }
  }

  if (eff === 'legs') {
    options.push({
      id: 'legs',
      label: '🦵 Jog 5 (Skip Rolling)',
      detail: 'Move 5 as your main move (affected by Gunk/Coach)',
    });
  }

  if (eff === 'flip_flop') {
    const others = getActiveOnTrack(state).filter((o) => o.instanceId !== racer.instanceId);
    for (const o of others) {
      options.push({
        id: `flip_flop:${o.instanceId}`,
        label: `🩴 Swap Spaces with ${RACERS[o.racerId].name} (Space ${o.position})`,
        targetInstanceId: o.instanceId,
        racerId: o.racerId,
      });
    }
  }

  if (eff === 'genius') {
    state.pendingChoice = {
      id: uid('choice'),
      type: 'GENIUS_PREDICT',
      playerId: racer.ownerId,
      racerInstanceId: racer.instanceId,
      prompt: '🧠 Genius — Predict your die roll (1–6) for an extra turn, or skip:',
      options: [1, 2, 3, 4, 5, 6].map((n) => ({
        id: `predict:${n}`,
        label: `Predict ${n}`,
        dieValue: n,
      })),
    };
    return;
  }

  if (options.length > 0) {
    options.unshift({
      id: 'roll',
      label: '🎲 Roll Die (Main Move)',
      detail: 'Roll your d6 normally',
    });
    state.pendingChoice = {
      id: uid('choice'),
      type: 'BEFORE_MAIN_MOVE',
      playerId: racer.ownerId,
      racerInstanceId: racer.instanceId,
      prompt: `${RACERS[racer.racerId].badge} ${RACERS[racer.racerId].name}'s turn — use a power or roll:`,
      options,
    };
  } else {
    state.pendingChoice = null; // Ready for direct ROLL_DIE action
  }
}

function executeDieRoll(
  state: GameState,
  racer: ActiveRacer,
  rng: RngFn,
  predicted?: number,
  rerollsRemaining?: number,
  dicemongerRerollUsed = false
): void {
  const eff = getEffectivePower(state, racer);
  const roll = rollDie(rng);
  state.lastDieRoll = {
    playerId: racer.ownerId,
    racerInstanceId: racer.instanceId,
    value: roll,
    predicted,
  };

  const magicianLeft =
    rerollsRemaining !== undefined ? rerollsRemaining : eff === 'magician' ? 2 : 0;
  const dicemongers = hasActivePower(state, 'dicemonger');
  const canDicemongerReroll = dicemongers.length > 0 && !dicemongerRerollUsed;
  const canAlchemist = eff === 'alchemist' && (roll === 1 || roll === 2);
  const canRocket = eff === 'rocket_scientist';

  addLog(
    state,
    'roll',
    `🎲 ${RACERS[racer.racerId].name} rolled a ${roll}${predicted ? ` (predicted ${predicted})` : ''}!`,
    { racerId: racer.racerId, playerId: racer.ownerId }
  );

  if (magicianLeft > 0 || canDicemongerReroll || canAlchemist || canRocket) {
    const options: NonNullable<PendingChoice['options']> = [
      {
        id: 'confirm',
        label: `Move ${roll} (Keep Roll)`,
        detail: 'Use this die roll for your main move',
      },
    ];
    if (canAlchemist) {
      options.push({
        id: 'alchemist_4',
        label: "⚗️ Transmute 'n' Scoot — Move 4 Instead",
        detail: 'Replace your 1 or 2 with a 4-space move',
      });
    }
    if (canRocket) {
      options.push({
        id: 'rocket_double',
        label: `🚀 Kablooey — Move ${roll * 2} & Trip After`,
        detail: 'Double your roll, then trip at the end of your move',
      });
    }
    if (magicianLeft > 0) {
      options.push({
        id: 'magician_reroll',
        label: `🪄 Magician Reroll (${magicianLeft} left)`,
        detail: 'Discard this roll and roll again (must use last roll)',
      });
    }
    if (canDicemongerReroll) {
      options.push({
        id: 'dicemonger_reroll',
        label: '🎲 Dicemonger Reroll (Once/turn)',
        detail: 'Reroll your die; Dicemonger moves +1 if you are not Dicemonger',
      });
    }

    state.pendingChoice = {
      id: uid('choice'),
      type: 'ROLL_DECISION',
      playerId: racer.ownerId,
      racerInstanceId: racer.instanceId,
      prompt: `You rolled a ${roll}! Choose how to resolve your main move:`,
      options,
      currentRoll: roll,
      rerollsRemaining: magicianLeft,
      dicemongerRerollUsed,
      canAlchemist,
      canRocketScientist: canRocket,
    };
    return;
  }

  finalizeMainMove(state, racer, roll, { overrideBaseMove: undefined, rocketTrip: false, predicted }, rng);
}

function finalizeMainMove(
  state: GameState,
  racer: ActiveRacer,
  dieRoll: number | null,
  opts: { overrideBaseMove?: number; rocketTrip?: boolean; predicted?: number },
  rng: RngFn
): void {
  state.pendingChoice = null;
  const eff = getEffectivePower(state, racer);

  // Genius extra turn check
  if (opts.predicted !== undefined && dieRoll !== null && opts.predicted === dieRoll) {
    state.extraTurnsQueue.push(racer.ownerId);
    addLog(
      state,
      'power',
      `🧠 Genius predicted ${dieRoll} correctly! ${getPlayer(state, racer.ownerId)?.name} gets another turn after this one!`,
      { racerId: racer.racerId, playerId: racer.ownerId }
    );
    triggerScoochers(state, racer, 'Genius prediction', rng);
  }

  // Sisyphus: rolling a 6 warps to Start and loses 1 point chip instead of moving
  if (eff === 'sisyphus' && dieRoll === 6) {
    awardBronzePoints(state, racer.ownerId, -1, 'Sisyphus rolled a 6');
    warpRacer(state, racer, 0, 'Sisyphus rolled a 6', rng);
    triggerScoochers(state, racer, 'Sisyphus', rng);
    finishRacerTurn(state, racer, rng);
    return;
  }

  // Roll === 1 triggers: Skipper & Inchworm
  if (dieRoll === 1) {
    const skippers = hasActivePower(state, 'skipper');
    if (skippers.length > 0) {
      state.nextTurnOverridePlayerId = skippers[0].ownerId;
      addLog(
        state,
        'power',
        `⚓ Salty Dog! Someone rolled a 1 — Skipper (${getPlayer(state, skippers[0].ownerId)?.name}) goes next!`,
        { racerId: skippers[0].racerId, playerId: skippers[0].ownerId }
      );
      triggerScoochers(state, skippers[0], 'Skipper', rng);
    }

    const inchworms = hasActivePower(state, 'inchworm', racer.instanceId);
    if (inchworms.length > 0) {
      addLog(
        state,
        'power',
        `🐛 Inchworm Wriggle! ${RACERS[racer.racerId].name} skips their 1-roll move and Inchworm moves +1!`,
        { racerId: inchworms[0].racerId, playerId: inchworms[0].ownerId }
      );
      for (const iw of inchworms) {
        if (state.phase !== 'RACING') return;
        moveRacer(state, iw, 1, { isMainMove: false, source: 'power' }, rng);
        triggerScoochers(state, iw, 'Inchworm', rng);
      }
      finishRacerTurn(state, racer, rng);
      return;
    }
  }

  // Roll === 6 trigger: Lackey moves 2 BEFORE roller moves
  if (dieRoll === 6) {
    const lackeys = hasActivePower(state, 'lackey', racer.instanceId);
    for (const lk of lackeys) {
      if (state.phase !== 'RACING') return;
      addLog(
        state,
        'power',
        `🎩 Very Good Sire! Lackey moves +2 before ${RACERS[racer.racerId].name}'s 6-move!`,
        { racerId: lk.racerId, playerId: lk.ownerId }
      );
      moveRacer(state, lk, 2, { isMainMove: false, source: 'power' }, rng);
      triggerScoochers(state, lk, 'Lackey', rng);
    }
    if (state.phase !== 'RACING') return;
  }

  // Compute main move distance with modifiers
  let moveAmt = opts.overrideBaseMove ?? dieRoll ?? 0;

  if (eff === 'blimp') {
    const corner2 = TRACKS[state.currentTrack].corner2Index;
    const bonus = racer.turnStartPos < corner2 ? 3 : -1;
    moveAmt += bonus;
    addLog(
      state,
      'power',
      `🎈 Blimp ${bonus > 0 ? '+3 (before corner 2)' : '-1 (past corner 2)'}!`,
      { racerId: racer.racerId, playerId: racer.ownerId }
    );
    triggerScoochers(state, racer, 'Blimp', rng);
  }

  if (eff === 'hare') {
    moveAmt += 2;
    triggerScoochers(state, racer, 'Hare +2', rng);
  }

  // Coach on same space gives +1 to everyone on space (including Coach)
  const coachesHere = getActiveOnTrack(state).filter(
    (o) => o.position === racer.position && getEffectivePower(state, o) === 'coach'
  );
  for (const ch of coachesHere) {
    moveAmt += 1;
    addLog(state, 'power', `📢 Coach Good Hustle gives ${RACERS[racer.racerId].name} +1!`, {
      racerId: ch.racerId,
      playerId: ch.ownerId,
    });
    triggerScoochers(state, ch, 'Coach', rng);
  }

  // Party Animal bonus: +1 for each other racer on Party Animal's space
  if (eff === 'party_animal') {
    const buddies = getActiveOnTrack(state).filter(
      (o) => o.instanceId !== racer.instanceId && o.position === racer.position
    ).length;
    if (buddies > 0) {
      moveAmt += buddies;
      addLog(state, 'power', `🥳 Party Animal gets +${buddies} from ${buddies} racer(s) on their space!`, {
        racerId: racer.racerId,
        playerId: racer.ownerId,
      });
    }
  }

  // Gunk: other racers get -1 to main move
  const gunks = hasActivePower(state, 'gunk', racer.instanceId);
  for (const gk of gunks) {
    moveAmt -= 1;
    triggerScoochers(state, gk, 'Gunk -1', rng);
  }

  moveAmt = Math.max(0, moveAmt);

  if (moveAmt > 0) {
    moveRacer(state, racer, moveAmt, { isMainMove: true, source: 'main' }, rng);
  } else {
    addLog(state, 'move', `${RACERS[racer.racerId].name} moves 0 spaces.`, {
      racerId: racer.racerId,
      playerId: racer.ownerId,
    });
  }

  // Rocket Scientist trips AFTER completing the doubled move
  if (opts.rocketTrip && state.phase === 'RACING' && !racer.eliminated && racer.finishedPlace === null) {
    racer.tripped = true;
    addLog(state, 'power', `🚀 Rocket Scientist goes KABLOOEY and trips after landing!`, {
      racerId: racer.racerId,
      playerId: racer.ownerId,
    });
  }

  if (state.phase === 'RACING') {
    finishRacerTurn(state, racer, rng);
  }
}

function finishRacerTurn(state: GameState, racer: ActiveRacer, rng: RngFn): void {
  if (state.phase !== 'RACING') return;

  // Heckler: when a racer ends their turn within 1 space of where they started, Heckler moves 2
  const netDelta = Math.abs(racer.position - racer.turnStartPos);
  if (netDelta <= 1 && !racer.eliminated && racer.finishedPlace === null) {
    const hecklers = hasActivePower(state, 'heckler', racer.instanceId);
    for (const hk of hecklers) {
      if (state.phase !== 'RACING') return;
      addLog(
        state,
        'power',
        `😈 Heckler mocks ${RACERS[racer.racerId].name} for barely moving and moves +2!`,
        { racerId: hk.racerId, playerId: hk.ownerId }
      );
      moveRacer(state, hk, 2, { isMainMove: false, source: 'power' }, rng);
      triggerScoochers(state, hk, 'Heckler', rng);
    }
  }

  if (state.phase !== 'RACING') return;

  state.racersActedThisTurn.push(racer.instanceId);

  // Check if player has a second racer to act in double-racer mode
  // Note: in 2-player variant (p.26), on each player's first turn they only move 1 racer!
  const is2PFirstTurn = state.players.length === 2 && state.isFirstRoundOfRace;
  const remainingMyRacers = getActiveOnTrack(state).filter(
    (r) => r.ownerId === racer.ownerId && !state.racersActedThisTurn.includes(r.instanceId)
  );

  if (!is2PFirstTurn && remainingMyRacers.length > 0) {
    beginRacerTurn(state, remainingMyRacers[0], rng);
    return;
  }

  advanceToNextPlayer(state, rng);
}

function advanceToNextPlayer(state: GameState, rng: RngFn): void {
  if (state.phase !== 'RACING') return;
  state.racersActedThisTurn = [];

  // Genius extra turn queue
  if (state.extraTurnsQueue.length > 0) {
    const extraPid = state.extraTurnsQueue.shift()!;
    const idx = state.turnOrder.indexOf(extraPid);
    if (idx >= 0) {
      state.currentTurnPlayerIndex = idx;
      startPlayerTurn(state, rng);
      return;
    }
  }

  // Skipper turn-order override
  if (state.nextTurnOverridePlayerId) {
    const skipperPid = state.nextTurnOverridePlayerId;
    state.nextTurnOverridePlayerId = null;
    const idx = state.turnOrder.indexOf(skipperPid);
    if (idx >= 0) {
      state.currentTurnPlayerIndex = idx;
      startPlayerTurn(state, rng);
      return;
    }
  }

  const prevIdx = state.currentTurnPlayerIndex;
  state.currentTurnPlayerIndex = (state.currentTurnPlayerIndex + 1) % state.turnOrder.length;
  if (state.isFirstRoundOfRace && state.currentTurnPlayerIndex <= prevIdx) {
    state.isFirstRoundOfRace = false;
  }

  startPlayerTurn(state, rng);
}

export function applyAction(
  state: GameState,
  playerId: string,
  action: GameAction,
  rng: RngFn = Math.random
): { ok: true } | { ok: false; error: string } {
  if (action.type === 'DRAFT_PICK') {
    if (state.phase !== 'DRAFTING' || !state.draft) {
      return { ok: false, error: 'Not in drafting phase.' };
    }
    const expectedPlayerId = state.draft.pickOrder[state.draft.pickIndex];
    if (playerId !== expectedPlayerId) {
      return { ok: false, error: 'It is not your turn to draft.' };
    }
    const poolIdx = state.draft.pool.indexOf(action.racerId);
    if (poolIdx < 0) {
      return { ok: false, error: 'Racer is not available in the draft pool.' };
    }
    const player = getPlayer(state, playerId);
    if (!player) return { ok: false, error: 'Player not found.' };

    state.draft.pool.splice(poolIdx, 1);
    player.hand.push(action.racerId);
    state.draft.pickIndex += 1;

    addLog(state, 'draft', `${player.name} drafted ${RACERS[action.racerId].badge} ${RACERS[action.racerId].name}!`, {
      playerId,
      racerId: action.racerId,
    });

    // Randomize the remaining draft pool from the undrafted deck on every single pick
    if (state.draft.pickIndex < state.draft.pickOrder.length) {
      const nextPoolSize = state.draft.pool.length;
      if (nextPoolSize > 0) {
        const combined = shuffle([...state.draft.pool, ...state.deck], rng);
        state.draft.pool = combined.slice(0, nextPoolSize);
        state.deck = combined.slice(nextPoolSize);
      }
    }

    // Check if round finished
    if (state.draft.pickIndex >= state.draft.pickOrder.length) {
      if (state.draft.round < state.draft.totalRounds) {
        const nextRound = state.draft.round + 1;
        const playerIds = state.players.map((p) => p.id);
        const is2P = state.players.length === 2;
        const nextStartIdx = (state.draft.firstDrafterIndex + 1) % playerIds.length;
        const cardsPerRound = is2P ? 8 : playerIds.length * 2;
        const nextPool = state.deck.splice(0, cardsPerRound);
        state.draft = {
          round: nextRound,
          totalRounds: state.draft.totalRounds,
          pool: nextPool,
          pickOrder: buildSnakeOrder(playerIds, nextStartIdx, is2P),
          pickIndex: 0,
          firstDrafterIndex: nextStartIdx,
          rollOffRolls: state.draft.rollOffRolls,
        };
        addLog(
          state,
          'draft',
          `Draft Round ${nextRound} of ${state.draft.totalRounds} begins — ${state.players[nextStartIdx].name} picks first!`
        );
      } else {
        state.draft = null;
        beginRacePickPhase(state);
      }
    }
    return { ok: true };
  }

  if (action.type === 'RACE_PICK_SUBMIT') {
    if (state.phase !== 'RACE_PICK') {
      return { ok: false, error: 'Not in racer pick phase.' };
    }
    const player = getPlayer(state, playerId);
    if (!player) return { ok: false, error: 'Player not found.' };
    const needed = racersPerRaceForPlayer(state);
    if (action.racerIds.length !== needed) {
      return { ok: false, error: `Please pick exactly ${needed} racer(s).` };
    }
    const unique = new Set(action.racerIds);
    if (unique.size !== needed) {
      return { ok: false, error: 'You must pick distinct racers.' };
    }
    for (const rid of action.racerIds) {
      if (!player.hand.includes(rid)) {
        return { ok: false, error: `Racer ${rid} is not in your remaining hand.` };
      }
    }
    player.pickedForRace = [...action.racerIds];
    const allPicked = state.players.every((p) => p.pickedForRace.length === needed);
    if (allPicked) {
      startRaceFromPicks(state, rng);
    }
    return { ok: true };
  }

  if (action.type === 'ROLL_DIE') {
    if (state.phase !== 'RACING') {
      return { ok: false, error: 'Not in racing phase.' };
    }
    if (state.pendingChoice) {
      return { ok: false, error: 'Resolve the pending power choice first.' };
    }
    const activePlayerId = state.turnOrder[state.currentTurnPlayerIndex];
    if (playerId !== activePlayerId) {
      return { ok: false, error: 'It is not your turn.' };
    }
    const racer = state.currentTurnRacerInstanceId
      ? getRacerInst(state, state.currentTurnRacerInstanceId)
      : undefined;
    if (!racer) return { ok: false, error: 'No active racer selected.' };

    executeDieRoll(state, racer, rng);
    return { ok: true };
  }

  if (action.type === 'RESOLVE_CHOICE') {
    const choice = state.pendingChoice;
    if (!choice) return { ok: false, error: 'No pending choice.' };
    if (choice.playerId !== playerId) {
      return { ok: false, error: 'This choice belongs to another player.' };
    }
    if (choice.id !== action.choiceId) {
      return { ok: false, error: 'Stale choice ID.' };
    }

    const racer = getRacerInst(state, choice.racerInstanceId);
    if (!racer) return { ok: false, error: 'Racer not found.' };

    if (choice.type === 'EGG_PICK') {
      const picked = action.optionId as RacerId;
      const valid = choice.options?.some((o) => o.id === picked);
      if (!valid) return { ok: false, error: 'Invalid Egg pick.' };
      racer.effectivePowerId = picked;
      racer.copiedRacerId = picked;
      // Return unpicked cards to bottom of deck
      for (const opt of choice.options ?? []) {
        if (opt.racerId && opt.racerId !== picked) {
          state.deck.push(opt.racerId);
        }
      }
      addLog(
        state,
        'power',
        `🥚 Egg hatched into ${RACERS[picked].badge} ${RACERS[picked].name}'s powers!`,
        { racerId: 'egg', playerId }
      );
      if (picked === 'sisyphus') {
        awardBronzePoints(state, racer.ownerId, 4, 'Egg → Sisyphus');
      }
      state.pendingChoice = null;
      processPreRaceQueue(state, rng);
      return { ok: true };
    }

    if (choice.type === 'TWIN_PICK') {
      if (action.optionId !== 'skip') {
        const picked = action.optionId as RacerId;
        if (!choice.options?.some((o) => o.id === picked)) {
          return { ok: false, error: 'Invalid Twin pick.' };
        }
        racer.effectivePowerId = picked;
        racer.copiedRacerId = picked;
        addLog(
          state,
          'power',
          `👯 Twin copies previous winner ${RACERS[picked].badge} ${RACERS[picked].name}!`,
          { racerId: 'twin', playerId }
        );
        if (picked === 'sisyphus') {
          awardBronzePoints(state, racer.ownerId, 4, 'Twin → Sisyphus');
        }
      }
      state.pendingChoice = null;
      processPreRaceQueue(state, rng);
      return { ok: true };
    }

    if (choice.type === 'CHOOSE_ACTIVE_RACER') {
      const chosen = getRacerInst(state, action.optionId);
      if (!chosen || chosen.ownerId !== playerId) {
        return { ok: false, error: 'Invalid racer selection.' };
      }
      state.pendingChoice = null;
      beginRacerTurn(state, chosen, rng);
      return { ok: true };
    }

    if (choice.type === 'MASTERMIND_PREDICT') {
      const target = getRacerInst(state, action.optionId);
      if (!target) return { ok: false, error: 'Invalid prediction target.' };
      racer.mastermindPrediction = target.instanceId;
      addLog(
        state,
        'power',
        `🦉 Mastermind predicts ${RACERS[target.racerId].name} will win Race ${state.raceNumber}!`,
        { racerId: racer.racerId, playerId }
      );
      state.pendingChoice = null;
      beginRacerTurn(state, racer, rng);
      return { ok: true };
    }

    if (choice.type === 'GENIUS_PREDICT') {
      const val = Number(action.optionId.replace('predict:', ''));
      const predicted = val >= 1 && val <= 6 ? val : undefined;
      state.pendingChoice = null;
      executeDieRoll(state, racer, rng, predicted);
      return { ok: true };
    }

    if (choice.type === 'BEFORE_MAIN_MOVE') {
      state.pendingChoice = null;
      if (action.optionId === 'roll') {
        executeDieRoll(state, racer, rng);
        return { ok: true };
      }
      if (action.optionId === 'legs') {
        addLog(state, 'power', `🦵 Legs skips rolling and jogs 5!`, {
          racerId: racer.racerId,
          playerId,
        });
        triggerScoochers(state, racer, 'Legs Jog', rng);
        finalizeMainMove(state, racer, null, { overrideBaseMove: 5 }, rng);
        return { ok: true };
      }
      if (action.optionId === 'cheerleader') {
        const lasts = getLastPlaceRacers(state);
        addLog(state, 'power', `📣 Cheerleader cheers last place (+2) and moves +1!`, {
          racerId: racer.racerId,
          playerId,
        });
        for (const l of lasts) {
          if (state.phase !== 'RACING') return { ok: true };
          moveRacer(state, l, 2, { isMainMove: false, source: 'power' }, rng);
        }
        if (state.phase === 'RACING') {
          moveRacer(state, racer, 1, { isMainMove: false, source: 'power' }, rng);
          triggerScoochers(state, racer, 'Cheerleader', rng);
          if (state.phase === 'RACING') {
            offerBeforeMainMoveOrRoll(state, racer, true);
          }
        }
        return { ok: true };
      }
      if (action.optionId.startsWith('hypnotist:')) {
        const targetId = action.optionId.slice('hypnotist:'.length);
        const target = getRacerInst(state, targetId);
        if (target && !target.eliminated && target.finishedPlace === null) {
          warpRacer(state, target, racer.position, 'Hypnotist Hssssst', rng);
          triggerScoochers(state, racer, 'Hypnotist', rng);
        }
        if (state.phase === 'RACING') {
          offerBeforeMainMoveOrRoll(state, racer, true);
        }
        return { ok: true };
      }
      if (action.optionId.startsWith('third_wheel:')) {
        const sp = Number(action.optionId.slice('third_wheel:'.length));
        warpRacer(state, racer, sp, 'Third Wheel Roll Through', rng);
        triggerScoochers(state, racer, 'Third Wheel', rng);
        if (state.phase === 'RACING') {
          offerBeforeMainMoveOrRoll(state, racer, true);
        }
        return { ok: true };
      }
      if (action.optionId.startsWith('flip_flop:')) {
        const targetId = action.optionId.slice('flip_flop:'.length);
        const target = getRacerInst(state, targetId);
        if (target && !target.eliminated && target.finishedPlace === null) {
          const myPos = racer.position;
          const theirPos = target.position;
          racer.position = theirPos;
          target.position = myPos;
          addLog(
            state,
            'power',
            `🩴 Flip Flop swaps spaces with ${RACERS[target.racerId].name} (${myPos} ⇄ ${theirPos})!`,
            { racerId: racer.racerId, playerId }
          );
          triggerScoochers(state, racer, 'Flip Flop swap', rng);
          resolveStopTriggers(state, racer, rng);
          if (state.phase === 'RACING') {
            resolveStopTriggers(state, target, rng);
          }
          if (state.phase === 'RACING') {
            finishRacerTurn(state, racer, rng);
          }
        }
        return { ok: true };
      }
      return { ok: false, error: 'Unknown before-main-move option.' };
    }

    if (choice.type === 'ROLL_DECISION') {
      const roll = choice.currentRoll ?? 1;
      const predicted = state.lastDieRoll?.predicted;
      if (action.optionId === 'confirm') {
        finalizeMainMove(state, racer, roll, { predicted }, rng);
        return { ok: true };
      }
      if (action.optionId === 'alchemist_4' && choice.canAlchemist) {
        addLog(state, 'power', `⚗️ Alchemist transmutes ${roll} into a 4-space move!`, {
          racerId: racer.racerId,
          playerId,
        });
        triggerScoochers(state, racer, 'Alchemist', rng);
        finalizeMainMove(state, racer, roll, { overrideBaseMove: 4, predicted }, rng);
        return { ok: true };
      }
      if (action.optionId === 'rocket_double' && choice.canRocketScientist) {
        addLog(
          state,
          'power',
          `🚀 Rocket Scientist activates KABLOOEY — doubling ${roll} to ${roll * 2}!`,
          { racerId: racer.racerId, playerId }
        );
        triggerScoochers(state, racer, 'Rocket Scientist', rng);
        finalizeMainMove(
          state,
          racer,
          roll,
          { overrideBaseMove: roll * 2, rocketTrip: true, predicted },
          rng
        );
        return { ok: true };
      }
      if (action.optionId === 'magician_reroll' && (choice.rerollsRemaining ?? 0) > 0) {
        addLog(state, 'power', `🪄 Magician casts POOF and rerolls!`, {
          racerId: racer.racerId,
          playerId,
        });
        triggerScoochers(state, racer, 'Magician reroll', rng);
        executeDieRoll(
          state,
          racer,
          rng,
          predicted,
          (choice.rerollsRemaining ?? 1) - 1,
          choice.dicemongerRerollUsed
        );
        return { ok: true };
      }
      if (action.optionId === 'dicemonger_reroll' && !choice.dicemongerRerollUsed) {
        const dicemongers = hasActivePower(state, 'dicemonger', racer.instanceId);
        addLog(state, 'power', `🎲 ${RACERS[racer.racerId].name} takes a Dicemonger reroll!`, {
          racerId: racer.racerId,
          playerId,
        });
        for (const dm of dicemongers) {
          if (state.phase !== 'RACING') return { ok: true };
          moveRacer(state, dm, 1, { isMainMove: false, source: 'power' }, rng);
          triggerScoochers(state, dm, 'Dicemonger reroll', rng);
        }
        if (state.phase === 'RACING') {
          executeDieRoll(state, racer, rng, predicted, choice.rerollsRemaining, true);
        }
        return { ok: true };
      }
      return { ok: false, error: 'Unknown roll decision option.' };
    }

    return { ok: false, error: 'Unhandled choice type.' };
  }

  if (action.type === 'NEXT_RACE') {
    if (state.phase !== 'RACE_SUMMARY') {
      return { ok: false, error: 'Not at race summary.' };
    }
    beginRacePickPhase(state);
    return { ok: true };
  }

  if (action.type === 'PLAY_AGAIN') {
    if (state.phase !== 'GAME_OVER') {
      return { ok: false, error: 'Game is not over yet.' };
    }
    return startGame(state, rng);
  }

  return { ok: false, error: 'Unknown action.' };
}

export function toPublicState(state: GameState, viewerId: string | null): PublicGameState {
  const { players, deck, ...rest } = state;
  const publicPlayers = players.map((p) => {
    const isViewer = viewerId === p.id;
    return {
      ...p,
      pickedForRace:
        state.phase === 'RACE_PICK' && !isViewer ? [] : [...p.pickedForRace],
      hasPickedForRace: p.pickedForRace.length >= racersPerRaceForPlayer(state),
    };
  });

  // Mask Egg options from other players
  let publicChoice = state.pendingChoice;
  if (publicChoice && publicChoice.type === 'EGG_PICK' && publicChoice.playerId !== viewerId) {
    publicChoice = {
      ...publicChoice,
      prompt: `🥚 ${getPlayer(state, publicChoice.playerId)?.name ?? 'Player'} is hatching their Egg (picking 1 of 3 racers)...`,
      options: [],
    };
  }

  return {
    ...rest,
    pendingChoice: publicChoice,
    players: publicPlayers,
    deckCount: deck.length,
    viewerId,
  };
}
