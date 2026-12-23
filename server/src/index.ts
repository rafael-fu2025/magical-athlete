import cors from 'cors';
import express from 'express';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import { Server } from 'socket.io';
import type { GameAction, GameSettings } from '@magical-athlete/shared';
import { RoomManager } from './roomManager.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT ?? 3001);
const CORS_ORIGIN = process.env.CORS_ORIGIN ?? '*';

const app = express();
app.use(cors({ origin: CORS_ORIGIN }));
app.use(express.json());

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'magical-athlete', timestamp: Date.now() });
});

// Serve built React client in production
const clientDist = path.resolve(__dirname, '../../client/dist');
if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(clientDist, 'index.html'));
  });
}

const httpServer = createServer(app);
const io = new Server(httpServer, {
  cors: {
    origin: CORS_ORIGIN,
    methods: ['GET', 'POST'],
  },
});

// Voice chat peer registry per room
interface VoicePeer {
  socketId: string;
  playerId: string;
  playerName: string;
  muted: boolean;
}
const voiceRooms = new Map<string, Map<string, VoicePeer>>();

function emitVoicePeers(roomCode: string): void {
  const peers = voiceRooms.get(roomCode);
  const list = peers ? [...peers.values()] : [];
  io.to(roomCode).emit('VOICE_PEERS', { peers: list });
}

const roomManager = new RoomManager({
  onStateChange: (room) => {
    for (const [socketId] of room.playerIdBySocket) {
      io.to(socketId).emit('ROOM_STATE', {
        state: roomManager.getPublicStateForSocket(room, socketId),
        chat: room.chat,
      });
    }
  },
  onChatMessage: (roomCode, message) => {
    io.to(roomCode).emit('CHAT_MESSAGE', message);
  },
});

io.on('connection', (socket) => {
  socket.on(
    'CREATE_ROOM',
    (
      payload: { playerName: string; avatarId?: string; settings?: Partial<GameSettings> },
      cb?: (res: unknown) => void
    ) => {
      const { room, playerId } = roomManager.createRoom(
        socket.id,
        payload?.playerName ?? 'Player 1',
        payload?.avatarId,
        payload?.settings
      );
      socket.join(room.code);
      cb?.({ ok: true, roomCode: room.code, playerId });
    }
  );

  socket.on(
    'JOIN_ROOM',
    (
      payload: { roomCode: string; playerName: string; avatarId?: string },
      cb?: (res: unknown) => void
    ) => {
      const res = roomManager.joinRoom(
        socket.id,
        payload?.roomCode ?? '',
        payload?.playerName ?? 'Player',
        payload?.avatarId
      );
      if (!res.ok) {
        cb?.(res);
        return;
      }
      socket.join(res.room.code);
      cb?.({ ok: true, roomCode: res.room.code, playerId: res.playerId });
    }
  );

  socket.on(
    'REJOIN_ROOM',
    (payload: { roomCode: string; playerId: string }, cb?: (res: unknown) => void) => {
      const res = roomManager.rejoinRoom(socket.id, payload?.roomCode ?? '', payload?.playerId ?? '');
      if (!res.ok) {
        cb?.(res);
        return;
      }
      socket.join(res.room.code);
      cb?.({ ok: true, roomCode: res.room.code, playerId: payload.playerId });
    }
  );

  socket.on('LEAVE_ROOM', () => {
    const room = roomManager.getRoomBySocket(socket.id);
    if (room) {
      socket.leave(room.code);
      const vp = voiceRooms.get(room.code);
      if (vp?.delete(socket.id)) emitVoicePeers(room.code);
    }
    roomManager.leaveCurrentRoom(socket.id);
  });

  socket.on('ADD_BOT', (cb?: (res: unknown) => void) => {
    cb?.(roomManager.addBot(socket.id));
  });

  socket.on('REMOVE_BOT', (payload: { botId: string }, cb?: (res: unknown) => void) => {
    cb?.(roomManager.removeBot(socket.id, payload?.botId ?? ''));
  });

  socket.on(
    'UPDATE_SETTINGS',
    (payload: Partial<GameSettings>, cb?: (res: unknown) => void) => {
      cb?.(roomManager.updateSettings(socket.id, payload ?? {}));
    }
  );

  socket.on('START_GAME', (cb?: (res: unknown) => void) => {
    cb?.(roomManager.startMatch(socket.id));
  });

  socket.on('GAME_ACTION', (action: GameAction, cb?: (res: unknown) => void) => {
    cb?.(roomManager.handleAction(socket.id, action));
  });

  socket.on('CHAT_MESSAGE', (payload: { text: string }) => {
    roomManager.sendChat(socket.id, payload?.text ?? '');
  });

  // WebRTC Voice Chat Signaling
  socket.on('VOICE_JOIN', () => {
    const room = roomManager.getRoomBySocket(socket.id);
    if (!room) return;
    const playerId = room.playerIdBySocket.get(socket.id);
    const player = room.state.players.find((p) => p.id === playerId);
    if (!player) return;

    if (!voiceRooms.has(room.code)) voiceRooms.set(room.code, new Map());
    voiceRooms.get(room.code)!.set(socket.id, {
      socketId: socket.id,
      playerId: player.id,
      playerName: player.name,
      muted: false,
    });
    emitVoicePeers(room.code);
  });

  socket.on('VOICE_LEAVE', () => {
    const room = roomManager.getRoomBySocket(socket.id);
    if (!room) return;
    if (voiceRooms.get(room.code)?.delete(socket.id)) {
      emitVoicePeers(room.code);
    }
  });

  socket.on('VOICE_MUTE_STATE', (payload: { muted: boolean }) => {
    const room = roomManager.getRoomBySocket(socket.id);
    if (!room) return;
    const peer = voiceRooms.get(room.code)?.get(socket.id);
    if (peer) {
      peer.muted = Boolean(payload?.muted);
      emitVoicePeers(room.code);
    }
  });

  socket.on('VOICE_SIGNAL', (payload: { toSocketId: string; data: unknown }) => {
    if (!payload?.toSocketId) return;
    io.to(payload.toSocketId).emit('VOICE_SIGNAL', {
      fromSocketId: socket.id,
      data: payload.data,
    });
  });

  socket.on('disconnect', () => {
    const room = roomManager.getRoomBySocket(socket.id);
    if (room) {
      if (voiceRooms.get(room.code)?.delete(socket.id)) {
        emitVoicePeers(room.code);
      }
    }
    roomManager.handleDisconnect(socket.id);
  });
});

httpServer.listen(PORT, '0.0.0.0', () => {
  console.log(`🏁 Magical Athlete server listening on http://localhost:${PORT}`);
});
