import { useState } from 'react';
import type { ChatMessage, GameLogEntry } from '@magical-athlete/shared';

interface ChatPanelProps {
  log: GameLogEntry[];
  chat: ChatMessage[];
  onSendChat: (text: string) => void;
}

export function ChatPanel({ log, chat, onSendChat }: ChatPanelProps) {
  const [tab, setTab] = useState<'feed' | 'chat'>('feed');
  const [text, setText] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    onSendChat(text);
    setText('');
  };

  return (
    <div className="ink-card bg-white rounded-2xl flex flex-col h-[320px] lg:h-[380px] overflow-hidden">
      <div className="flex border-b-2 border-ink">
        <button
          type="button"
          onClick={() => setTab('feed')}
          className={[
            'flex-1 py-2 text-xs font-mono font-bold uppercase tracking-wider',
            tab === 'feed' ? 'bg-marigold text-ink' : 'bg-paper text-ink/65 hover:text-ink',
          ].join(' ')}
        >
          Chaos Feed ({log.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('chat')}
          className={[
            'flex-1 py-2 text-xs font-mono font-bold uppercase tracking-wider border-l-2 border-ink',
            tab === 'chat' ? 'bg-cobalt text-white' : 'bg-paper text-ink/65 hover:text-ink',
          ].join(' ')}
        >
          Table Chat ({chat.length})
        </button>
      </div>

      {tab === 'feed' ? (
        <div className="flex-1 overflow-y-auto p-3 space-y-1.5 text-xs">
          {[...log].reverse().map((entry) => (
            <div
              key={entry.id}
              className={[
                'px-2.5 py-1.5 rounded-lg border leading-snug',
                entry.kind === 'finish'
                  ? 'bg-marigold/35 border-ink font-bold'
                  : entry.kind === 'power'
                  ? 'bg-orchid/20 border-ink/25'
                  : entry.kind === 'track'
                  ? 'bg-vermilion/15 border-ink/25'
                  : 'bg-paper border-ink/10',
              ].join(' ')}
            >
              {entry.text}
            </div>
          ))}
          {log.length === 0 && (
            <p className="text-ink/50 text-center py-6">Race events will appear here.</p>
          )}
        </div>
      ) : (
        <>
          <div className="flex-1 overflow-y-auto p-3 space-y-2 text-xs">
            {chat.map((m) => (
              <div key={m.id} className="leading-snug">
                <span className="font-bold mr-1.5" style={{ color: m.color }}>
                  {m.playerName}:
                </span>
                <span className="text-ink">{m.text}</span>
              </div>
            ))}
            {chat.length === 0 && (
              <p className="text-ink/50 text-center py-6">Trash-talk your rivals here.</p>
            )}
          </div>
          <form onSubmit={handleSubmit} className="flex border-t-2 border-ink">
            <input
              type="text"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Say something..."
              maxLength={240}
              className="flex-1 px-3 py-2 text-xs bg-paper focus:outline-none"
            />
            <button
              type="submit"
              className="px-3 py-2 bg-ink text-paper text-xs font-mono font-bold uppercase hover:bg-vermilion transition-colors"
            >
              Send
            </button>
          </form>
        </>
      )}
    </div>
  );
}
