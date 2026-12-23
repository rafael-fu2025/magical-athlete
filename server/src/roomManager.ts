import {
  addPlayer,
  applyAction,
  createInitialGameState,
  racersPerRaceForPlayer,
  removePlayer,
  startGame,
  toPublicState,
  type ChatMessage,
  type GameAction,
  type GameSettings,
  type GameState,
  type PublicGameState,
} from '@magical-athlete/shared';
import { chooseBotAction } from './botAi.js';

const BOT_NAMES = ['Turbo Toad', 'Slick Snail', 'Astro Cat', 'Dizzy Duck', 'Peppy Pig'];
const BOT_AVATARS = ['bolt', 'flame', 'crown', 'star', 'rocket'];

export interface RoomRecord {
  code: string;
  state: GameState;
  socketByPlayerId: Map<string, string>;
  playerIdBySocket: Map<string, string>;
  chat: ChatMessage[];
  botTimer: ReturnType<typeof setTimeout> | null;
  turnTimer: ReturnType<typeof setTimeout> | null;
  createdAt: number;
}

export interface RoomCallbacks {
  onStateChange: (room: RoomRecord) => void;
  onChatMessage: (roomCode: string, message: ChatMessage) => void;
}

function generateRoomCode(existing: Set<string>): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  for (let i = 0; i < 50; i++) {
    let code = '';
    for (let j = 0; j < 4; j++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
    if (!existing.has(code)) return code;
  }
  return `M${Date.now().toString(36).slice(-3).toUpperCase()}`;
}

export class RoomManager {
  private rooms = new Map<string, RoomRecord>();
  private roomBySocket = new Map<string, string>();
  private callbacks: RoomCallbacks;
  private botDelayMs: number;

  constructor(callbacks: RoomCallbacks, opts?: { botDelayMs?: number }) {
    this.callbacks = callbacks;
    this.botDelayMs = opts?.botDelayMs ?? 700;
  }

  getRoom(code: string): RoomRecord | undefined {
    return this.rooms.get(code.toUpperCase());
  }

  getRoomBySocket(socketId: string): RoomRecord | undefined {
    const code = this.roomBySocket.get(socketId);
    return code ? this.rooms.get(code) : undefined;
  }

  getPublicStateForSocket(room: RoomRecord, socketId: string): PublicGameState {
    const playerId = room.playerIdBySocket.get(socketId) ?? null;
    return toPublicState(room.state, playerId);
  }

  createRoom(
    socketId: string,
    playerName: string,
    avatarId?: string,
    settings?: Partial<GameSettings>
  ): { room: RoomRecord; playerId: string } {
    this.leaveCurrentRoom(socketId);
    const code = generateRoomCode(new Set(this.rooms.keys()));
    const playerId = `p_${Math.random().toString(36).slice(2, 10)}`;
    const state = createInitialGameState(
      code,
      { id: playerId, name: playerName.trim().slice(0, 20) || 'Player 1', avatarId },
      settings
    );
    const room: RoomRecord = {
      code,
      state,
      socketByPlayerId: new Map([[playerId, socketId]]),
      playerIdBySocket: new Map([[socketId, playerId]]),
      chat: [],
      botTimer: null,
      turnTimer: null,
      createdAt: Date.now(),
    };
    this.rooms.set(code, room);
    this.roomBySocket.set(socketId, code);
    this.callbacks.onStateChange(room);
    return { room, playerId };
  }

  joinRoom(
    socketId: string,
    roomCode: string,
    playerName: string,
    avatarId?: string
  ): { ok: true; room: RoomRecord; playerId: string } | { ok: false; error: string } {
    const room = this.getRoom(roomCode);
    if (!room) return { ok: false, error: 'Room not found.' };
    this.leaveCurrentRoom(socketId);

    const playerId = `p_${Math.random().toString(36).slice(2, 10)}`;
    const res = addPlayer(room.state, {
      id: playerId,
      name: playerName.trim().slice(0, 20) || `Player ${room.state.players.length + 1}`,
      avatarId,
    });
    if (!res.ok) return res;

    room.socketByPlayerId.set(playerId, socketId);
    room.playerIdBySocket.set(socketId, playerId);
    this.roomBySocket.set(socketId, room.code);
    this.callbacks.onStateChange(room);
    return { ok: true, room, playerId };
  }

  rejoinRoom(
    socketId: string,
    roomCode: string,
    playerId: string
  ): { ok: true; room: RoomRecord } | { ok: false; error: string } {
    const room = this.getRoom(roomCode);
    if (!room) return { ok: false, error: 'Room no longer exists.' };
    const player = room.state.players.find((p) => p.id === playerId && !p.isBot);
    if (!player) return { ok: false, error: 'Player seat not found in room.' };

    const oldSocket = room.socketByPlayerId.get(playerId);
    if (oldSocket && oldSocket !== socketId) {
      room.playerIdBySocket.delete(oldSocket);
      this.roomBySocket.delete(oldSocket);
    }

    player.connected = true;
    room.socketByPlayerId.set(playerId, socketId);
    room.playerIdBySocket.set(socketId, playerId);
    this.roomBySocket.set(socketId, room.code);
    this.callbacks.onStateChange(room);
    return { ok: true, room };
  }

  addBot(socketId: string): { ok: true } | { ok: false; error: string } {
    const room = this.getRoomBySocket(socketId);
    if (!room) return { ok: false, error: 'Not in a room.' };
    const pid = room.playerIdBySocket.get(socketId);
    if (room.state.hostId !== pid) return { ok: false, error: 'Only the host can add bots.' };

    const botCount = room.state.players.filter((p) => p.isBot).length;
    const botId = `bot_${Math.random().toString(36).slice(2, 8)}`;
    const res = addPlayer(room.state, {
      id: botId,
      name: BOT_NAMES[botCount % BOT_NAMES.length],
      avatarId: BOT_AVATARS[botCount % BOT_AVATARS.length],
      isBot: true,
    });
    if (!res.ok) return res;
    this.callbacks.onStateChange(room);
    return { ok: true };
  }

  removeBot(socketId: string, botId: string): { ok: true } | { ok: false; error: string } {
    const room = this.getRoomBySocket(socketId);
    if (!room) return { ok: false, error: 'Not in a room.' };
    const pid = room.playerIdBySocket.get(socketId);
    if (room.state.hostId !== pid) return { ok: false, error: 'Only the host can remove bots.' };
    if (room.state.phase !== 'LOBBY') return { ok: false, error: 'Cannot remove bots mid-game.' };

    removePlayer(room.state, botId);
    this.callbacks.onStateChange(room);
    return { ok: true };
  }

  updateSettings(
    socketId: string,
    patch: Partial<GameSettings>
  ): { ok: true } | { ok: false; error: string } {
    const room = this.getRoomBySocket(socketId);
    if (!room) return { ok: false, error: 'Not in a room.' };
    const pid = room.playerIdBySocket.get(socketId);
    if (room.state.hostId !== pid) return { ok: false, error: 'Only the host can change settings.' };
    if (room.state.phase !== 'LOBBY') return { ok: false, error: 'Cannot change settings mid-game.' };

    room.state.settings = { ...room.state.settings, ...patch };
    this.callbacks.onStateChange(room);
    return { ok: true };
  }

  startMatch(socketId: string): { ok: true } | { ok: false; error: string } {
    const room = this.getRoomBySocket(socketId);
    if (!room) return { ok: false, error: 'Not in a room.' };
    const pid = room.playerIdBySocket.get(socketId);
    if (room.state.hostId !== pid) return { ok: false, error: 'Only the host can start the game.' };

    const res = startGame(room.state);
    if (!res.ok) return res;
    this.scheduleAutomation(room);
    this.callbacks.onStateChange(room);
    return { ok: true };
  }

  handleAction(
    socketId: string,
    action: GameAction
  ): { ok: true } | { ok: false; error: string } {
    const room = this.getRoomBySocket(socketId);
    if (!room) return { ok: false, error: 'Not in a room.' };
    const playerId = room.playerIdBySocket.get(socketId);
    if (!playerId) return { ok: false, error: 'Player not found.' };

    if ((action.type === 'NEXT_RACE' || action.type === 'PLAY_AGAIN') && room.state.hostId !== playerId) {
      return { ok: false, error: 'Only the host can advance the match.' };
    }

    const res = applyAction(room.state, playerId, action);
    if (!res.ok) return res;

    this.scheduleAutomation(room);
    this.callbacks.onStateChange(room);
    return { ok: true };
  }

  sendChat(socketId: string, text: string): void {
    const room = this.getRoomBySocket(socketId);
    if (!room) return;
    const playerId = room.playerIdBySocket.get(socketId);
    const player = room.state.players.find((p) => p.id === playerId);
    if (!player) return;

    const clean = text.trim().slice(0, 240);
    if (!clean) return;

    const msg: ChatMessage = {
      id: `chat_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      playerId: player.id,
      playerName: player.name,
      color: player.color,
      text: clean,
      timestamp: Date.now(),
    };
    room.chat.push(msg);
    if (room.chat.length > 80) room.chat.shift();
    this.callbacks.onChatMessage(room.code, msg);
  }

  handleDisconnect(socketId: string): void {
    const room = this.getRoomBySocket(socketId);
    if (!room) return;
    const playerId = room.playerIdBySocket.get(socketId);
    if (!playerId) return;

    const player = room.state.players.find((p) => p.id === playerId);
    if (player) {
      if (room.state.phase === 'LOBBY') {
        removePlayer(room.state, playerId);
        room.socketByPlayerId.delete(playerId);
        room.playerIdBySocket.delete(socketId);
        this.roomBySocket.delete(socketId);
        if (room.state.players.every((p) => p.isBot)) {
          this.destroyRoom(room.code);
          return;
        }
      } else {
        player.connected = false;
      }
      this.callbacks.onStateChange(room);
    }
  }

  leaveCurrentRoom(socketId: string): void {
    const room = this.getRoomBySocket(socketId);
    if (!room) return;
    const playerId = room.playerIdBySocket.get(socketId);
    if (playerId) {
      room.socketByPlayerId.delete(playerId);
      if (room.state.phase === 'LOBBY') {
        removePlayer(room.state, playerId);
      } else {
        const p = room.state.players.find((pl) => pl.id === playerId);
        if (p) p.connected = false;
      }
    }
    room.playerIdBySocket.delete(socketId);
    this.roomBySocket.delete(socketId);

    const anyHumanConnected = room.state.players.some((p) => !p.isBot && p.connected);
    if (!anyHumanConnected && room.state.phase === 'LOBBY') {
      this.destroyRoom(room.code);
    } else {
      this.callbacks.onStateChange(room);
    }
  }

  private destroyRoom(code: string): void {
    const room = this.rooms.get(code);
    if (!room) return;
    if (room.botTimer) clearTimeout(room.botTimer);
    if (room.turnTimer) clearTimeout(room.turnTimer);
    this.rooms.delete(code);
  }

  private scheduleAutomation(room: RoomRecord): void {
    if (room.botTimer) {
      clearTimeout(room.botTimer);
      room.botTimer = null;
    }
    if (room.turnTimer) {
      clearTimeout(room.turnTimer);
      room.turnTimer = null;
    }

    const { state } = room;
    state.turnDeadlineAt = null;

    if (state.phase === 'LOBBY' || state.phase === 'RACE_SUMMARY' || state.phase === 'GAME_OVER') {
      return;
    }

    // Check if any bot needs to act right now
    const pendingBotId = this.findNextBotToAct(state);
    if (pendingBotId) {
      room.botTimer = setTimeout(() => {
        room.botTimer = null;
        const action = chooseBotAction(room.state, pendingBotId);
        if (action) {
          applyAction(room.state, pendingBotId, action);
          this.scheduleAutomation(room);
          this.callbacks.onStateChange(room);
        }
      }, state.phase === 'RACING' && !state.pendingChoice ? Math.round(this.botDelayMs * 3.8) : this.botDelayMs);
      return;
    }

    // Otherwise set authoritative AFK turn timer for active human
    const activeHumanId = this.findActiveHumanToAct(state);
    if (activeHumanId && state.settings.turnTimerSeconds > 0) {
      const ms = state.settings.turnTimerSeconds * 1000;
      state.turnDeadlineAt = Date.now() + ms;
      room.turnTimer = setTimeout(() => {
        room.turnTimer = null;
        const fallback = chooseBotAction(room.state, activeHumanId);
        if (fallback) {
          applyAction(room.state, activeHumanId, fallback);
          this.scheduleAutomation(room);
          this.callbacks.onStateChange(room);
        }
      }, ms);
    }
  }

  private findNextBotToAct(state: GameState): string | null {
    if (state.phase === 'DRAFTING' && state.draft) {
      const pid = state.draft.pickOrder[state.draft.pickIndex];
      const p = state.players.find((pl) => pl.id === pid);
      return p?.isBot ? p.id : null;
    }
    if (state.phase === 'RACE_PICK') {
      const needed = racersPerRaceForPlayer(state);
      const bot = state.players.find((p) => p.isBot && p.pickedForRace.length < needed);
      return bot?.id ?? null;
    }
    if (state.pendingChoice) {
      const p = state.players.find((pl) => pl.id === state.pendingChoice!.playerId);
      return p?.isBot ? p.id : null;
    }
    if (state.phase === 'RACING') {
      const pid = state.turnOrder[state.currentTurnPlayerIndex];
      const p = state.players.find((pl) => pl.id === pid);
      return p?.isBot ? p.id : null;
    }
    return null;
  }

  private findActiveHumanToAct(state: GameState): string | null {
    if (state.phase === 'DRAFTING' && state.draft) {
      const pid = state.draft.pickOrder[state.draft.pickIndex];
      const p = state.players.find((pl) => pl.id === pid);
      return p && !p.isBot ? p.id : null;
    }
    if (state.pendingChoice) {
      const p = state.players.find((pl) => pl.id === state.pendingChoice!.playerId);
      return p && !p.isBot ? p.id : null;
    }
    if (state.phase === 'RACING') {
      const pid = state.turnOrder[state.currentTurnPlayerIndex];
      const p = state.players.find((pl) => pl.id === pid);
      return p && !p.isBot ? p.id : null;
    }
    return null;
  }
}
