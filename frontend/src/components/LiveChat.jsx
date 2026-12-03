import { useEffect, useMemo, useRef, useState } from 'react';
import {
  MessageSquare,
  Send,
  Terminal,
  Flame,
  Zap,
  Headphones,
  Heart,
  ListPlus,
  SkipForward,
  Disc3,
  ListMusic,
  AlertCircle,
} from 'lucide-react';

const SLASH_COMMANDS = [
  {
    cmd: '/suggest',
    args: '<song>',
    desc: 'Search iTunes and queue top match',
    needsArg: true,
  },
  {
    cmd: '/skip',
    args: '',
    desc: 'Cast a vote to skip the current track',
    needsArg: false,
  },
  {
    cmd: '/vibe',
    args: '<fire|hype|chill|heart>',
    desc: 'Send a room reaction pulse',
    needsArg: true,
  },
  {
    cmd: '/queue',
    args: '',
    desc: 'Post top 3 queued tracks in chat',
    needsArg: false,
  },
];

const VIBE_STYLES = {
  fire: { Icon: Flame, color: '#F97316', bg: 'rgba(249, 115, 22, 0.10)', border: 'rgba(249, 115, 22, 0.25)' },
  hype: { Icon: Zap, color: '#EAB308', bg: 'rgba(234, 179, 8, 0.10)', border: 'rgba(234, 179, 8, 0.25)' },
  chill: { Icon: Headphones, color: '#06B6D4', bg: 'rgba(6, 182, 212, 0.10)', border: 'rgba(6, 182, 212, 0.25)' },
  heart: { Icon: Heart, color: '#EC4899', bg: 'rgba(236, 72, 153, 0.10)', border: 'rgba(236, 72, 153, 0.25)' },
};

function stripAt(text) {
  return (text || '').replace(/@([A-Za-z0-9_.-]+)/g, '$1');
}

function renderSystemCard(m, guestColorMap) {
  const clean = stripAt(m.content);

  // 1. Track Queued ("MiloClub_19 queued "Song - Artist"")
  const queueMatch = clean.match(/^(.+?)\s+queued\s+"(.+)"$/);
  if (queueMatch) {
    const suggester = queueMatch[1];
    const suggesterColor = guestColorMap[suggester] || '#FAFAFA';
    return (
      <div
        key={m.id}
        className="px-2.5 py-2 rounded-lg bg-emerald-500/[0.07] border border-emerald-500/20 flex items-start gap-2 text-[12px]"
      >
        <ListPlus className="w-3.5 h-3.5 text-emerald-400 mt-0.5 shrink-0" />
        <span className="text-[#A1A1AA] leading-snug break-words">
          <strong className="font-mono font-semibold" style={{ color: suggesterColor }}>
            {suggester}
          </strong>{' '}
          queued <span className="text-emerald-300 font-medium">{queueMatch[2]}</span>
        </span>
      </div>
    );
  }

  // 2. Skip Vote / Skipped
  if (clean.toLowerCase().includes('skip')) {
    return (
      <div
        key={m.id}
        className="px-2.5 py-2 rounded-lg bg-amber-500/[0.07] border border-amber-500/20 flex items-start gap-2 text-[12px]"
      >
        <SkipForward className="w-3.5 h-3.5 text-amber-400 mt-0.5 shrink-0" />
        <span className="text-[#D4D4D8] leading-snug break-words">{clean}</span>
      </div>
    );
  }

  // 3. Now Playing Transition
  if (clean.startsWith('Now playing:')) {
    const trackLabel = clean.replace('Now playing:', '').trim();
    return (
      <div key={m.id} className="flex items-center gap-2 py-1">
        <div className="h-px flex-1 bg-white/[0.06]" />
        <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#18181B] border border-white/[0.08] text-[11px] text-[#D4D4D8] max-w-[90%]">
          <Disc3 className="w-3 h-3 text-[#818CF8] shrink-0" />
          <span className="truncate">{trackLabel}</span>
        </div>
        <div className="h-px flex-1 bg-white/[0.06]" />
      </div>
    );
  }

  // 4. Queue Command / Empty Queue
  if (clean.startsWith('Top queued') || clean.includes('Queue finished') || clean.includes('queue is currently empty')) {
    return (
      <div
        key={m.id}
        className="px-2.5 py-2 rounded-lg bg-[#18181B]/70 border border-white/[0.06] flex items-start gap-2 text-[12px] text-[#A1A1AA]"
      >
        <ListMusic className="w-3.5 h-3.5 text-[#71717A] mt-0.5 shrink-0" />
        <span className="leading-snug break-words">{clean}</span>
      </div>
    );
  }

  // 5. Errors / Unknown Commands
  return (
    <div
      key={m.id}
      className="px-2.5 py-1.5 rounded-lg bg-white/[0.03] border border-white/[0.06] flex items-start gap-2 text-[12px] text-[#A1A1AA]"
    >
      <AlertCircle className="w-3.5 h-3.5 text-[#71717A] mt-0.5 shrink-0" />
      <span className="leading-snug break-words">{clean}</span>
    </div>
  );
}

function formatClock(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
}

export default function LiveChat({
  clubName,
  guestHandle,
  onlineGuests = [],
  accentColor,
  messages = [],
  wsConnected,
  onSendMessage,
}) {
  const guestColorMap = useMemo(() => {
    const map = {};
    for (const g of onlineGuests) {
      if (g.handle) map[g.handle] = g.color;
    }
    return map;
  }, [onlineGuests]);
  const [input, setInput] = useState('');
  const [menuForced, setMenuForced] = useState(false);

  const feedEndRef = useRef(null);
  const inputRef = useRef(null);
  const accent = accentColor || '#6366F1';

  useEffect(() => {
    feedEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const matchingCommands = useMemo(() => {
    if (menuForced && !input.startsWith('/')) {
      return SLASH_COMMANDS;
    }
    if (!input.startsWith('/') || input.includes(' ')) {
      return [];
    }
    const q = input.toLowerCase();
    return SLASH_COMMANDS.filter((c) => c.cmd.startsWith(q));
  }, [input, menuForced]);

  const showMenu = matchingCommands.length > 0;

  const handleSelectCommand = (item) => {
    setMenuForced(false);
    if (item.needsArg) {
      setInput(`${item.cmd} `);
      inputRef.current?.focus();
    } else {
      onSendMessage(item.cmd);
      setInput('');
      inputRef.current?.focus();
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || !wsConnected) return;

    const sent = onSendMessage(trimmed);
    if (sent) {
      setInput('');
      setMenuForced(false);
    }
  };

  return (
    <aside className="flex w-full h-72 sm:h-auto sm:w-72 md:w-80 lg:w-96 shrink-0 bg-[#111114] border-t sm:border-t-0 sm:border-l border-white/[0.08] flex-col relative">
      {/* Header */}
      <div className="h-12 shrink-0 px-4 border-b border-white/[0.08] flex items-center justify-between">
        <div className="flex items-center gap-2">
          <MessageSquare className="w-4 h-4 text-[#A1A1AA]" />
          <span className="text-[13px] font-semibold text-[#FAFAFA]">Club Chat</span>
        </div>
        <span className="text-[11px] font-mono text-[#71717A]">/suggest  /skip</span>
      </div>

      {/* Scrollable Feed */}
      <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-3.5">
        {messages.length === 0 ? (
          <div className="my-auto text-center px-3">
            <p className="text-[13px] text-[#A1A1AA]">No messages yet</p>
            <p className="text-[12px] text-[#71717A] mt-1">
              Say hello or type <span className="font-mono text-[#D4D4D8]">/</span> for commands.
            </p>
          </div>
        ) : (
          messages.map((m) => {
            if (m.type === 'SYSTEM') {
              return renderSystemCard(m, guestColorMap);
            }

            if (m.type === 'VIBE') {
              const vibe = VIBE_STYLES[m.vibeTag] || VIBE_STYLES.hype;
              const VibeIcon = vibe.Icon;
              return (
                <div
                  key={m.id}
                  style={{ backgroundColor: vibe.bg, borderColor: vibe.border }}
                  className="px-2.5 py-1.5 rounded-lg border flex items-center gap-2 text-[12px] text-[#E4E4E7]"
                >
                  <VibeIcon className="w-3.5 h-3.5 shrink-0" style={{ color: vibe.color }} />
                  <span className="truncate">{stripAt(m.content)}</span>
                </div>
              );
            }

            const isSelf = m.sender === guestHandle;
            const senderColor = m.senderColor || '#6366F1';

            return (
              <div
                key={m.id}
                className={`flex flex-col gap-1 ${isSelf ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`flex items-center gap-2 px-0.5 ${
                    isSelf ? 'flex-row-reverse' : ''
                  }`}
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: senderColor }}
                    />
                    <span
                      className="text-[12px] font-mono font-semibold truncate"
                      style={{ color: senderColor }}
                    >
                      {isSelf ? 'You' : m.sender}
                    </span>
                  </div>
                  <span className="text-[10px] font-mono text-[#71717A] shrink-0">
                    {formatClock(m.timestamp)}
                  </span>
                </div>

                <div
                  style={
                    isSelf
                      ? {
                          backgroundColor: `${accent}24`,
                          borderColor: `${accent}50`,
                        }
                      : undefined
                  }
                  className={`max-w-[92%] px-3.5 py-2 text-[13.5px] text-[#FAFAFA] leading-relaxed break-words border ${
                    isSelf
                      ? 'rounded-xl rounded-tr-sm'
                      : 'rounded-xl rounded-tl-sm bg-[#18181B] border-white/10'
                  }`}
                >
                  {m.content}
                </div>
              </div>
            );
          })
        )}
        <div ref={feedEndRef} />
      </div>

      {/* Slash Command Autocomplete Popover */}
      {showMenu && (
        <div className="mx-3 mb-2 rounded-lg bg-[#18181B] border border-white/10 p-1.5 shadow-2xl flex flex-col gap-0.5">
          <div className="px-2 py-1 flex items-center justify-between">
            <span className="text-[10px] font-mono uppercase tracking-wider text-[#71717A]">
              Slash Commands
            </span>
            <span className="text-[10px] font-mono text-[#52525B]">Click to insert</span>
          </div>
          {matchingCommands.map((item) => (
            <button
              key={item.cmd}
              type="button"
              onClick={() => handleSelectCommand(item)}
              className="w-full text-left px-2 py-1.5 rounded-md hover:bg-white/5 transition-colors flex flex-col gap-0.5 cursor-pointer"
            >
              <div className="flex items-center gap-1.5 font-mono text-[12px]">
                <span className="font-semibold" style={{ color: accent }}>
                  {item.cmd}
                </span>
                {item.args && <span className="text-[#71717A]">{item.args}</span>}
              </div>
              <span className="text-[11px] text-[#A1A1AA]">{item.desc}</span>
            </button>
          ))}
        </div>
      )}

      {/* Chat Input Bar */}
      <form
        onSubmit={handleSubmit}
        className="p-3 border-t border-white/[0.08] flex items-center gap-2 shrink-0"
      >
        <button
          type="button"
          title="Slash commands"
          onClick={() => {
            setMenuForced((prev) => !prev);
            inputRef.current?.focus();
          }}
          className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
            menuForced
              ? 'bg-[#27272A] border-white/20 text-[#FAFAFA]'
              : 'bg-[#18181B] border-white/10 text-[#71717A] hover:text-[#FAFAFA]'
          }`}
        >
          <Terminal className="w-4 h-4" />
        </button>

        <input
          ref={inputRef}
          type="text"
          maxLength={300}
          value={input}
          onChange={(e) => {
            setInput(e.target.value);
            if (menuForced) setMenuForced(false);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setMenuForced(false);
          }}
          placeholder={
            wsConnected
              ? `Message ${clubName || 'room'} or /...`
              : 'Reconnecting to chat...'
          }
          disabled={!wsConnected}
          className="flex-1 min-w-0 h-9 rounded-lg bg-[#18181B] border border-white/10 focus:border-[#6366F1] px-3 text-[13px] text-[#FAFAFA] placeholder:text-[#52525B] outline-none transition-colors disabled:opacity-50"
        />

        <button
          type="submit"
          disabled={!wsConnected || !input.trim()}
          style={{ backgroundColor: accent }}
          className="w-9 h-9 rounded-lg text-white flex items-center justify-center shrink-0 hover:opacity-90 transition-opacity cursor-pointer disabled:opacity-40"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>
    </aside>
  );
}