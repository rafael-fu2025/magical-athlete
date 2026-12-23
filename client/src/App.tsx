import { useCallback, useEffect, useRef, useState } from 'react';
import type { ChatMessage, GameAction, GameSettings, PublicGameState } from '@magical-athlete/shared';
import { getSocket } from './lib/socket';
import {
  loadProfile,
  loadSession,
  saveProfile,
  saveSession,
  type PlayerProfile,
} from './lib/profile';
import { Lobby } from './components/Lobby';
import { GameTable } from './components/GameTable';
import { RulesModal } from './components/RulesModal';

interface AckResponse {
  ok: boolean;
  error?: string;
  roomCode?: string;
  playerId?: string;
}

export function App() {
  const [profile, setProfile] = useState<PlayerProfile>(() => loadProfile());
  const [gameState, setGameState] = useState<PublicGameState | null>(null);
  const [myPlayerId, setMyPlayerId] = useState<string | null>(null);
  const [chat, setChat] = useState<ChatMessage[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [rulesOpen, setRulesOpen] = useState(false);

  const recordedGameRef = useRef<string | null>(null);

  const handleUpdateProfile = useCallback((patch: Partial<PlayerProfile>) => {
    setProfile((prev) => {
      const next = { ...prev, ...patch };
      saveProfile(next);
      return next;
    });
  }, []);

  useEffect(() => {
    const socket = getSocket();

    const onRoomState = (payload: { state: PublicGameState; chat: ChatMessage[] }) => {
      setGameState(payload.state);
      setChat(payload.chat ?? []);
      setError(null);
    };

    const onChatMessage = (msg: ChatMessage) => {
      setChat((prev) => [...prev.slice(-79), msg]);
    };

    const onConnect = () => {
      const saved = loadSession();
      if (saved) {
        socket.emit('REJOIN_ROOM', saved, (res: AckResponse) => {
          if (res?.ok && res.playerId) {
            setMyPlayerId(res.playerId);
          } else {
            saveSession(null);
          }
        });
      }
    };

    socket.on('ROOM_STATE', onRoomState);
    socket.on('CHAT_MESSAGE', onChatMessage);
    socket.on('connect', onConnect);
    if (socket.connected) onConnect();

    return () => {
      socket.off('ROOM_STATE', onRoomState);
      socket.off('CHAT_MESSAGE', onChatMessage);
      socket.off('connect', onConnect);
    };
  }, []);

  // Record career stats once per completed game
  useEffect(() => {
    if (!gameState || gameState.phase !== 'GAME_OVER' || !myPlayerId) return;
    const key = `${gameState.roomCode}:${gameState.raceHistory.length}:${gameState.players
      .map((p) => p.points)
      .join(',')}`;
    if (recordedGameRef.current === key) return;
    recordedGameRef.current = key;

    const me = gameState.players.find((p) => p.id === myPlayerId);
    if (!me) return;
    const topPts = Math.max(...gameState.players.map((p) => p.points));
    const won = me.points === topPts;

    setProfile((prev) => {
      const next: PlayerProfile = {
        ...prev,
        gamesPlayed: prev.gamesPlayed + 1,
        wins: prev.wins + (won ? 1 : 0),
        totalPoints: prev.totalPoints + me.points,
      };
      saveProfile(next);
      return next;
    });
  }, [gameState, myPlayerId]);

  const handleCreateRoom = (name: string, avatarId: string, autoBots?: number) => {
    setError(null);
    const socket = getSocket();
    socket.emit('CREATE_ROOM', { playerName: name, avatarId }, (res: AckResponse) => {
      if (!res?.ok || !res.roomCode || !res.playerId) {
        setError(res?.error ?? 'Could not create room.');
        return;
      }
      setMyPlayerId(res.playerId);
      saveSession({ roomCode: res.roomCode, playerId: res.playerId });

      if (autoBots && autoBots > 0) {
        let added = 0;
        const addNext = () => {
          if (added >= autoBots) {
            socket.emit('START_GAME', (startRes: AckResponse) => {
              if (!startRes?.ok) setError(startRes?.error ?? 'Could not start solo match.');
            });
            return;
          }
          added += 1;
          socket.emit('ADD_BOT', () => addNext());
        };
        addNext();
      }
    });
  };

  const handleJoinRoom = (roomCode: string, name: string, avatarId: string) => {
    setError(null);
    getSocket().emit(
      'JOIN_ROOM',
      { roomCode, playerName: name, avatarId },
      (res: AckResponse) => {
        if (!res?.ok || !res.roomCode || !res.playerId) {
          setError(res?.error ?? 'Could not join room.');
          return;
        }
        setMyPlayerId(res.playerId);
        saveSession({ roomCode: res.roomCode, playerId: res.playerId });
      }
    );
  };

  const handleLeaveRoom = () => {
    getSocket().emit('LEAVE_ROOM');
    saveSession(null);
    setGameState(null);
    setMyPlayerId(null);
    setChat([]);
    setError(null);
  };

  const handleAction = (action: GameAction) => {
    setError(null);
    getSocket().emit('GAME_ACTION', action, (res: AckResponse) => {
      if (res && !res.ok) setError(res.error ?? 'Action rejected.');
    });
  };

  return (
    <>
      {!gameState || gameState.phase === 'LOBBY' || !myPlayerId ? (
        <Lobby
          state={gameState}
          myPlayerId={myPlayerId}
          profile={profile}
          error={error}
          onUpdateProfile={handleUpdateProfile}
          onCreateRoom={handleCreateRoom}
          onJoinRoom={handleJoinRoom}
          onAddBot={() => getSocket().emit('ADD_BOT')}
          onRemoveBot={(botId) => getSocket().emit('REMOVE_BOT', { botId })}
          onUpdateSettings={(patch: Partial<GameSettings>) =>
            getSocket().emit('UPDATE_SETTINGS', patch)
          }
          onStartGame={() =>
            getSocket().emit('START_GAME', (res: AckResponse) => {
              if (res && !res.ok) setError(res.error ?? 'Cannot start game.');
            })
          }
          onLeaveRoom={handleLeaveRoom}
          onOpenRules={() => setRulesOpen(true)}
        />
      ) : (
        <GameTable
          state={gameState}
          myPlayerId={myPlayerId}
          chat={chat}
          error={error}
          onAction={handleAction}
          onSendChat={(text) => getSocket().emit('CHAT_MESSAGE', { text })}
          onLeaveRoom={handleLeaveRoom}
          onOpenRules={() => setRulesOpen(true)}
        />
      )}

      <RulesModal open={rulesOpen} onClose={() => setRulesOpen(false)} />
    </>
  );
}
