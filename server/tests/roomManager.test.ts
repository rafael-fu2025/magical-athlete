import { describe, expect, it } from 'vitest';
import { RoomManager } from '../src/roomManager.js';

describe('RoomManager', () => {
  it('creates a room, adds bots, starts a match, and runs draft picks', async () => {
    const states: string[] = [];
    const manager = new RoomManager(
      {
        onStateChange: (room) => states.push(room.state.phase),
        onChatMessage: () => {},
      },
      { botDelayMs: 10 }
    );

    const { room, playerId } = manager.createRoom('sock1', 'Rafael');
    expect(room.code).toHaveLength(4);
    expect(room.state.players).toHaveLength(1);

    expect(manager.addBot('sock1').ok).toBe(true);
    expect(manager.addBot('sock1').ok).toBe(true);
    expect(room.state.players).toHaveLength(3);

    expect(manager.startMatch('sock1').ok).toBe(true);
    expect(room.state.phase).toBe('DRAFTING');

    // Wait briefly for any initial bot draft turns to fire
    await new Promise((r) => setTimeout(r, 80));

    // Rejoin works with existing playerId
    const rejoin = manager.rejoinRoom('sock2', room.code, playerId);
    expect(rejoin.ok).toBe(true);
    expect(states.includes('DRAFTING')).toBe(true);
  });
});
