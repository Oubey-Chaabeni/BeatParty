import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Users,
  Volume2,
  VolumeX,
  RotateCcw,
  Loader2,
  Clock,
} from 'lucide-react';
import { beatPartyApi } from '../api/beatPartyApi';
import NowPlayingCard from '../components/NowPlayingCard';
import MusicSearch from '../components/MusicSearch';
import VotingQueue from '../components/VotingQueue';
import LiveChat from '../components/LiveChat';

function getInitials(handle) {
  const clean = (handle || '').replace(/[^a-zA-Z]/g, '');
  if (clean.length >= 2) return clean.substring(0, 2).toUpperCase();
  if (clean.length === 1) return clean.toUpperCase() + 'X';
  return 'BP';
}

function formatTime(totalSec) {
  const sec = Math.max(0, Math.floor(totalSec || 0));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export default function ClubRoom({
  clubId,
  guest,
  onBackToLobby,
}) {
  const [club, setClub] = useState(null);
  const [recentlyPlayed, setRecentlyPlayed] = useState([]);
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [wsConnected, setWsConnected] = useState(false);
  const [volume, setVolume] = useState(0.75);
  const [muted, setMuted] = useState(false);
  const [lastHypeTag, setLastHypeTag] = useState('');

  const wsRef = useRef(null);
  const lastTrackRef = useRef(null);

  // Record finished tracks in Recently Played when currentTrack changes
  useEffect(() => {
    const current = club?.currentTrack || null;
    const prev = lastTrackRef.current;
    if (prev && (!current || prev.id !== current.id)) {
      setRecentlyPlayed((hist) => [prev, ...hist.filter((t) => t.id !== prev.id)].slice(0, 8));
    }
    lastTrackRef.current = current;
  }, [club?.currentTrack?.id]);

  useEffect(() => {
    let active = true;
    let reconnectTimer;
    let hypeTimer;

    setLoading(true);
    setError('');
    setMessages([]);
    setRecentlyPlayed([]);
    lastTrackRef.current = null;

    // 1. Join the club
    beatPartyApi
      .joinClub(clubId, guest)
      .then((joinedClub) => {
        if (!active) return;
        setClub(joinedClub);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setError(err.message || 'Could not enter club.');
        setLoading(false);
      });

    // 2. Connect Room WebSocket (/ws/clubs/{id})
    const connectWs = () => {
      if (!active) return;
      const ws = new WebSocket(beatPartyApi.getClubWsUrl(clubId, guest.handle));
      wsRef.current = ws;

      ws.onopen = () => {
        if (!active) return;
        setWsConnected(true);
        beatPartyApi
          .joinClub(clubId, guest)
          .then((freshClub) => {
            if (active && freshClub) setClub(freshClub);
          })
          .catch(() => {});
      };

      ws.onmessage = (event) => {
        if (!active) return;
        try {
          const msg = JSON.parse(event.data);
          switch (msg.eventType) {
            case 'SYNC_TICK': {
              const tick = msg.payload;
              if (!tick) break;
              setClub((prev) =>
                prev
                  ? {
                      ...prev,
                      currentTrack: tick.currentTrack,
                      elapsedSec: tick.elapsedSec,
                      skipVotes: tick.skipVotes,
                      skipThreshold: tick.skipThreshold,
                    }
                  : prev
              );
              break;
            }
            case 'QUEUE_UPDATED':
            case 'TRACK_CHANGED':
            case 'GUEST_LIST_UPDATED':
            case 'SKIP_VOTE_UPDATED': {
              if (msg.payload) setClub(msg.payload);
              break;
            }
            case 'HYPE_TRIGGERED': {
              const hype = msg.payload;
              if (!hype) break;
              setClub((prev) =>
                prev ? { ...prev, hypeCounts: hype.counts || prev.hypeCounts } : prev
              );
              setLastHypeTag(hype.tag || '');
              clearTimeout(hypeTimer);
              hypeTimer = setTimeout(() => setLastHypeTag(''), 700);
              break;
            }
            case 'CHAT_MESSAGE': {
              if (msg.payload) {
                setMessages((prev) => [...prev.slice(-99), msg.payload]);
              }
              break;
            }
            default:
              break;
          }
        } catch {
          // Ignore malformed WS frame
        }
      };

      ws.onclose = () => {
        if (!active) return;
        setWsConnected(false);
        reconnectTimer = setTimeout(connectWs, 3000);
      };
    };

    connectWs();

    return () => {
      active = false;
      clearTimeout(reconnectTimer);
      clearTimeout(hypeTimer);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      beatPartyApi.leaveClub(clubId, guest.handle).catch(() => {});
    };
  }, [clubId, guest]);

  const accent = club?.accentColor || '#6366F1';
  const guests = club?.onlineGuests || [];
  const currentDj = club?.currentTrack?.suggestedBy || '';

  const handleSendChat = (content) => {
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
      return false;
    }
    wsRef.current.send(
      JSON.stringify({
        sender: guest.handle,
        senderColor: guest.color,
        content,
      })
    );
    return true;
  };

  return (
    <div className="h-screen bg-[#09090B] text-[#FAFAFA] flex flex-col overflow-hidden">
      {/* Top Header Bar */}
      <header className="h-14 shrink-0 bg-[#111114] border-b border-white/[0.08] px-4 flex items-center justify-between gap-4">
        {/* Left: Back & Club Identity */}
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBackToLobby}
            className="h-8 px-2.5 rounded-lg text-[13px] font-medium text-[#A1A1AA] hover:text-[#FAFAFA] hover:bg-white/5 flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Clubs</span>
          </button>

          <div className="h-4 w-px bg-white/10 shrink-0" />

          <h1 className="text-[15px] font-semibold text-[#FAFAFA] truncate">
            {club?.name || 'Loading club...'}
          </h1>

          {club?.genre && (
            <span
              className="hidden sm:inline-block px-2 py-0.5 rounded-md text-[11px] font-medium border shrink-0"
              style={{
                color: accent,
                backgroundColor: `${accent}15`,
                borderColor: `${accent}30`,
              }}
            >
              {club.genre}
            </span>
          )}
        </div>

        {/* Center: Live Sync Pill */}
        <div className="hidden md:flex items-center gap-2">
          <div className="h-7 px-2.5 rounded-md bg-[#18181B] border border-white/[0.08] flex items-center gap-2 text-[11px] font-mono">
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                wsConnected ? 'bg-emerald-500' : 'bg-amber-500'
              }`}
            />
            <span className="text-[#D4D4D8]">
              {wsConnected ? 'SYNCED' : 'RECONNECTING'}
            </span>
            {club?.currentTrack && (
              <span className="text-[#71717A]">
                {formatTime(club.elapsedSec)} / {formatTime(club.currentTrack.durationSec)}
              </span>
            )}
          </div>

          <div className="h-7 px-2.5 rounded-md bg-[#18181B] border border-white/[0.08] flex items-center gap-1.5 text-[11px] font-mono text-[#A1A1AA]">
            <Users className="w-3.5 h-3.5" />
            <span>{club?.listenerCount || 0}</span>
          </div>
        </div>

        {/* Right: Volume + Guest Pill */}
        <div className="flex items-center gap-3 shrink-0">
          <div className="hidden sm:flex items-center gap-2">
            <button
              type="button"
              onClick={() => setMuted((m) => !m)}
              className="p-1.5 rounded-md text-[#A1A1AA] hover:text-[#FAFAFA] hover:bg-white/5 cursor-pointer"
              title={muted ? 'Unmute' : 'Mute'}
            >
              {muted || volume === 0 ? (
                <VolumeX className="w-4 h-4" />
              ) : (
                <Volume2 className="w-4 h-4" />
              )}
            </button>
            <input
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={muted ? 0 : volume}
              onChange={(e) => {
                setMuted(false);
                setVolume(parseFloat(e.target.value));
              }}
              className="w-20 accent-[#6366F1] cursor-pointer"
            />
          </div>

          <div className="h-8 px-2.5 rounded-lg bg-[#18181B] border border-white/[0.08] flex items-center gap-2">
            <span
              className="w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-semibold text-white"
              style={{ backgroundColor: guest.color }}
            >
              {getInitials(guest.handle)}
            </span>
            <span className="text-[12px] font-mono text-[#E4E4E7] hidden sm:inline">
              {guest.handle}
            </span>
          </div>
        </div>
      </header>

      {/* Main 3-Column Body */}
      <div className="flex-1 flex flex-col sm:flex-row min-h-0">
        {/* LEFT SIDEBAR: Room Info + Recently Played + Room Listeners */}
        <aside className="hidden lg:flex w-56 shrink-0 bg-[#111114] border-r border-white/[0.08] flex-col">
          {/* Room Details & Session History */}
          <div className="p-3.5 border-b border-white/[0.08] flex-1 min-h-0 flex flex-col gap-3">
            <div className="rounded-lg bg-[#18181B] border border-white/[0.06] p-3 flex flex-col gap-1.5">
              <span className="text-[10px] font-mono uppercase tracking-wider text-[#71717A]">
                About This Room
              </span>
              <p className="text-[12px] text-[#D4D4D8] leading-relaxed">
                {club?.description || 'Synced collaborative listening room.'}
              </p>
              <div className="pt-1.5 mt-1 border-t border-white/[0.06] flex items-center justify-between text-[11px] font-mono text-[#71717A]">
                <span>Skip rule</span>
                <span className="text-[#A1A1AA]">{club?.skipThreshold || 1} votes</span>
              </div>
            </div>

            <div className="flex items-center justify-between px-0.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#71717A] flex items-center gap-1.5">
                <Clock className="w-3 h-3" />
                Recently Played
              </span>
              <span className="text-[11px] font-mono text-[#52525B]">
                {recentlyPlayed.length}
              </span>
            </div>

            <div className="flex-1 overflow-y-auto flex flex-col gap-1.5 pr-1">
              {recentlyPlayed.length === 0 ? (
                <p className="text-[12px] text-[#52525B] px-1">
                  Tracks finished in this session appear here for quick replay.
                </p>
              ) : (
                recentlyPlayed.map((t) => (
                  <div
                    key={t.id}
                    className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-md bg-[#18181B]/60 border border-white/[0.04]"
                  >
                    <div className="min-w-0">
                      <p className="text-[12px] font-medium text-[#D4D4D8] truncate">
                        {t.title}
                      </p>
                      <p className="text-[11px] text-[#71717A] truncate">{t.artist}</p>
                    </div>
                    <button
                      type="button"
                      title="Re-queue track"
                      onClick={() =>
                        beatPartyApi
                          .suggestTrack(clubId, {
                            title: t.title,
                            artist: t.artist,
                            albumArtUrl: t.albumArtUrl,
                            previewUrl: t.previewUrl,
                            durationSec: t.durationSec || 30,
                            suggestedBy: guest.handle,
                            suggestedByColor: guest.color,
                          })
                          .catch(() => {})
                      }
                      className="p-1 rounded text-[#71717A] hover:text-[#FAFAFA] hover:bg-white/5 shrink-0 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Online Guests in Room */}
          <div className="p-3 h-1/2 flex flex-col min-h-0">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#71717A] px-1 mb-2">
              In This Room ({guests.length})
            </span>
            <div className="flex-1 overflow-y-auto flex flex-col gap-1.5 pr-1">
              {guests.map((g) => (
                <div
                  key={g.handle}
                  className="flex items-center justify-between gap-2 px-1.5 py-1 rounded-md"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-semibold text-white shrink-0"
                      style={{ backgroundColor: g.color || '#6366F1' }}
                    >
                      {getInitials(g.handle)}
                    </span>
                    <span className="text-[12px] font-mono text-[#D4D4D8] truncate">
                      {g.handle}
                    </span>
                  </div>
                  {currentDj && currentDj === g.handle && (
                    <span
                      className="px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold text-white shrink-0"
                      style={{ backgroundColor: accent }}
                    >
                      DJ
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>
        </aside>

        {/* CENTER STAGE */}
        <main className="flex-1 min-w-0 overflow-y-auto p-5 flex flex-col gap-5">
          {loading ? (
            <div className="flex-1 flex items-center justify-center">
              <Loader2 className="w-6 h-6 animate-spin text-[#6366F1]" />
            </div>
          ) : error ? (
            <div className="rounded-xl bg-rose-950/30 border border-rose-500/30 p-5 text-[13px] text-rose-300">
              {error}
            </div>
          ) : (
            <>
              <NowPlayingCard
                club={club}
                guest={guest}
                volume={volume}
                muted={muted}
                lastHypeTag={lastHypeTag}
              />

              <MusicSearch
                clubId={clubId}
                accentColor={accent}
                guestHandle={guest.handle}
                guestColor={guest.color}
                onClubUpdate={setClub}
              />

              <VotingQueue
                clubId={clubId}
                queue={club?.queue || []}
                accentColor={accent}
                guestHandle={guest.handle}
                onClubUpdate={setClub}
              />
            </>
          )}
        </main>

        <LiveChat
          clubName={club?.name}
          guestHandle={guest.handle}
          onlineGuests={guests}
          accentColor={accent}
          messages={messages}
          wsConnected={wsConnected}
          onSendMessage={handleSendChat}
        />
      </div>
    </div>
  );
}