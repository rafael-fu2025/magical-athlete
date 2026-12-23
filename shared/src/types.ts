export type RacerId =
  | 'alchemist'
  | 'baba_yaga'
  | 'banana'
  | 'blimp'
  | 'centaur'
  | 'cheerleader'
  | 'coach'
  | 'copycat'
  | 'dicemonger'
  | 'duelist'
  | 'egg'
  | 'flip_flop'
  | 'genius'
  | 'gunk'
  | 'hare'
  | 'heckler'
  | 'huge_baby'
  | 'hypnotist'
  | 'inchworm'
  | 'lackey'
  | 'leaptoad'
  | 'legs'
  | 'lovable_loser'
  | 'magician'
  | 'mastermind'
  | 'mouth'
  | 'party_animal'
  | 'rocket_scientist'
  | 'romantic'
  | 'scoocher'
  | 'sisyphus'
  | 'skipper'
  | 'stickler'
  | 'suckerfish'
  | 'third_wheel'
  | 'twin';

export type TrackSide = 'mild' | 'wild';

export type TrackSchedulePreset = 'standard' | 'all_mild' | 'all_wild' | 'wild_first';

export type SpaceEffectType = 'normal' | 'start' | 'finish' | 'arrow' | 'trip' | 'star';

export interface TrackSpace {
  index: number;
  type: SpaceEffectType;
  color: 'pink' | 'yellow' | 'green' | 'blue' | 'red' | 'start' | 'finish';
  milestone?: number;
  arrowDelta?: number; // positive = forward, negative = backward
  label?: string;
}

export interface TrackDefinition {
  id: TrackSide;
  name: string;
  subtitle: string;
  length: number; // 30 (spaces 0..30 => 31 total spaces)
  corner1Index: number; // 12
  corner2Index: number; // 15 (Blimp corner)
  spaces: TrackSpace[];
}

export interface RacerDefinition {
  id: RacerId;
  name: string;
  powerTitle: string;
  powerText: string;
  bio: string;
  rulesNote?: string;
  accent: string; // hex color matching CMYK card art
  badge: string; // short icon/emoji motif
  tierScore: number; // heuristic draft strength for bots (1-10)
  tags: Array<'movement' | 'chaos' | 'points' | 'warp' | 'dice' | 'elimination' | 'copy'>;
}

export type GamePhase =
  | 'LOBBY'
  | 'DRAFTING'
  | 'RACE_PICK'
  | 'PRE_RACE'
  | 'RACING'
  | 'RACE_SUMMARY'
  | 'GAME_OVER';

export interface GameSettings {
  trackSchedule: TrackSchedulePreset;
  doubleRacerThreePlayer: boolean; // official 3-player double racer variant (p.26)
  turnTimerSeconds: number;
}

export interface PlayerState {
  id: string;
  name: string;
  avatarId: string;
  color: string;
  isBot: boolean;
  connected: boolean;
  points: number;
  goldChips: number[];
  silverChips: number[];
  bronzeChips: number; // total bronze chip points (can be reduced by Sisyphus)
  hand: RacerId[]; // remaining undrafted-out racers
  usedRacers: RacerId[];
  pickedForRace: RacerId[]; // secret picks for current race
}

export interface ActiveRacer {
  instanceId: string; // e.g. "p1:r0"
  ownerId: string;
  racerId: RacerId; // visual token identity (Egg/Twin keep their own token!)
  effectivePowerId: RacerId; // actual power ID (Egg/Twin adopt chosen racer; Copycat resolves dynamically)
  copiedRacerId?: RacerId; // for Egg, Twin, or Copycat tie-break
  position: number; // 0 = Start, 30 = Finish
  tripped: boolean;
  finishedPlace: 1 | 2 | null;
  eliminated: boolean;
  eliminatedOrder?: number;
  mastermindPrediction?: string; // instanceId predicted to win
  turnStartPos: number;
  movedThisTurn: boolean;
  firstTurnTaken: boolean;
}

export type PendingChoiceType =
  | 'EGG_PICK'
  | 'TWIN_PICK'
  | 'CHOOSE_ACTIVE_RACER' // 2P / 3P double-racer: pick which racer acts next on your turn
  | 'MASTERMIND_PREDICT'
  | 'GENIUS_PREDICT'
  | 'BEFORE_MAIN_MOVE' // Cheerleader, Hypnotist, Third Wheel, Flip Flop, Legs, or proceed to Roll
  | 'ROLL_DECISION' // After rolling: Alchemist (4 instead), Rocket Scientist (double+trip), Magician/Dicemonger reroll, or Confirm Move
  | 'DUEL_OFFER' // Duelist optional DUEL!
  | 'SUCKERFISH_OFFER' // Suckerfish optional ride-along
  | 'COPYCAT_TIE_PICK'; // Copycat tie-breaker when multiple racers share the lead

export interface PendingChoice {
  id: string;
  type: PendingChoiceType;
  playerId: string;
  racerInstanceId: string;
  prompt: string;
  options?: Array<{
    id: string;
    label: string;
    detail?: string;
    racerId?: RacerId;
    spaceIndex?: number;
    targetInstanceId?: string;
    dieValue?: number;
  }>;
  // Context for resuming after decision
  currentRoll?: number;
  rerollsRemaining?: number;
  dicemongerRerollUsed?: boolean;
  canAlchemist?: boolean;
  canRocketScientist?: boolean;
  canFlipFlop?: boolean;
  canLegs?: boolean;
  canCheerleader?: boolean;
  canHypnotist?: boolean;
  canThirdWheel?: boolean;
  thirdWheelSpaces?: number[];
  duelOpponentIds?: string[];
  suckerfishTargetSpace?: number;
  suckerfishMoverId?: string;
}

export interface RaceResult {
  raceNumber: number; // 1..4
  track: TrackSide;
  firstPlace: { playerId: string; racerId: RacerId; points: number } | null;
  secondPlace: { playerId: string; racerId: RacerId; points: number } | null;
  eliminatedRacers: Array<{ playerId: string; racerId: RacerId }>;
  mastermindHit?: { playerId: string; predictedRacerId: RacerId };
  reason: string;
}

export interface GameLogEntry {
  id: string;
  timestamp: number;
  raceNumber: number;
  kind: 'system' | 'roll' | 'move' | 'power' | 'track' | 'finish' | 'draft';
  text: string;
  racerId?: RacerId;
  playerId?: string;
}

export interface DraftState {
  round: number; // 1..2 (or 1..4 in 3P double racer)
  totalRounds: number;
  pool: RacerId[];
  pickOrder: string[]; // playerIds in snake order for current round
  pickIndex: number;
  firstDrafterIndex: number;
  rollOffRolls: Record<string, number>;
}

export interface GameState {
  roomCode: string;
  hostId: string;
  phase: GamePhase;
  settings: GameSettings;
  players: PlayerState[];
  deck: RacerId[];
  raceNumber: number; // 1..4
  trackOrder: TrackSide[];
  currentTrack: TrackSide;
  goldStack: number[]; // top is index 0: [3, 4, 4, 5]
  silverStack: number[]; // top is index 0: [1, 2, 2, 3]
  previousRaceWinners: RacerId[]; // for Twin
  draft: DraftState | null;
  activeRacers: ActiveRacer[];
  turnOrder: string[]; // playerIds in clockwise order
  currentTurnPlayerIndex: number;
  currentTurnRacerInstanceId: string | null;
  racersActedThisTurn: string[]; // for 2P / 3P double-racer
  isFirstRoundOfRace: boolean; // for 2P first-turn single-racer rule
  extraTurnsQueue: string[]; // playerIds (Genius)
  nextTurnOverridePlayerId: string | null; // Skipper
  pendingChoice: PendingChoice | null;
  lastDieRoll: { playerId: string; racerInstanceId: string; value: number; predicted?: number } | null;
  preRaceQueue: string[]; // racer instanceIds that need Egg or Twin pick
  raceHistory: RaceResult[];
  eliminationCounter: number;
  loopGuardCounter: number;
  log: GameLogEntry[];
  turnDeadlineAt: number | null;
}

export interface PublicPlayerState extends Omit<PlayerState, 'pickedForRace'> {
  pickedForRace: RacerId[]; // empty/masked for other players during RACE_PICK
  hasPickedForRace: boolean;
}

export interface PublicGameState extends Omit<GameState, 'players' | 'deck'> {
  players: PublicPlayerState[];
  deckCount: number;
  viewerId: string | null;
}

export type GameAction =
  | { type: 'DRAFT_PICK'; racerId: RacerId }
  | { type: 'RACE_PICK_SUBMIT'; racerIds: RacerId[] }
  | { type: 'RESOLVE_CHOICE'; choiceId: string; optionId: string; targetId?: string; dieValue?: number; spaceIndex?: number }
  | { type: 'ROLL_DIE' }
  | { type: 'NEXT_RACE' }
  | { type: 'PLAY_AGAIN' };

export interface ChatMessage {
  id: string;
  playerId: string;
  playerName: string;
  color: string;
  text: string;
  timestamp: number;
}
