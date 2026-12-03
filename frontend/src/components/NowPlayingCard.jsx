import { useEffect, useRef, useState } from 'react';
import {
  Disc3,
  Flame,
  Zap,
  Headphones,
  Heart,
  SkipForward,
  Volume2,
} from 'lucide-react';
import { beatPartyApi } from '../api/beatPartyApi';

const HYPE_BUTTONS = [
  { tag: 'fire', label: 'Fire', Icon: Flame },
  { tag: 'hype', label: 'Hype', Icon: Zap },
  { tag: 'chill', label: 'Chill', Icon: Headphones },
  { tag: 'heart', label: 'Love', Icon: Heart },
];

function formatTime(totalSec) {
  const sec = Math.max(0, Math.floor(totalSec || 0));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export default function NowPlayingCard({
  club,
  guest,
  volume,
  muted,
  lastHypeTag,
}) {
  const audioRef = useRef(null);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const [skipping, setSkipping] = useState(false);
  const [hypeLoading, setHypeLoading] = useState('');
  const [myHypes, setMyHypes] = useState({});
  const [justChanged, setJustChanged] = useState(false);

  const track = club?.currentTrack || null;

  useEffect(() => {
    setMyHypes({});
    if (!track?.id) return;
    setJustChanged(true);
    const timer = setTimeout(() => setJustChanged(false), 2000);
    return () => clearTimeout(timer);
  }, [track?.id]);
  const accent = club?.accentColor || '#6366F1';
  const duration = track?.durationSec || 30;
  const elapsed = Math.min(duration, Math.max(0, club?.elapsedSec || 0));
  const progressPct = track ? Math.min(100, (elapsed / duration) * 100) : 0;
  const hypeCounts = club?.hypeCounts || {};

  // Sync audio source when track changes
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    if (!track || !track.previewUrl) {
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
      setAutoplayBlocked(false);
      return;
    }

    if (audio.src !== track.previewUrl) {
      audio.src = track.previewUrl;
      audio.load();
    }

    const tryPlay = async () => {
      try {
        if (Math.abs(audio.currentTime - elapsed) > 1.8) {
          audio.currentTime = elapsed;
        }
        await audio.play();
        setAutoplayBlocked(false);
      } catch {
        setAutoplayBlocked(true);
      }
    };

    tryPlay();
  }, [track?.id, track?.previewUrl]);

  // Correct playback drift on incoming 1-second SYNC_TICK
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !track?.previewUrl || audio.paused) return;
    if (audio.readyState >= 2 && Math.abs(audio.currentTime - elapsed) > 1.8) {
      audio.currentTime = elapsed;
    }
  }, [elapsed, track?.previewUrl]);

  // Sync volume & mute
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.volume = volume;
    audio.muted = muted;
  }, [volume, muted]);

  const handleUnlockAudio = async () => {
    const audio = audioRef.current;
    if (!audio || !track?.previewUrl) return;
    try {
      audio.currentTime = elapsed;
      await audio.play();
      setAutoplayBlocked(false);
    } catch {
      setAutoplayBlocked(true);
    }
  };

  const handleVoteSkip = async () => {
    if (!track || skipping) return;
    setSkipping(true);
    try {
      await beatPartyApi.voteSkip(club.id, guest.handle);
    } catch {
      // Errors handled silently; state updates via WS
    } finally {
      setSkipping(false);
    }
  };

  const handleHype = async (tag) => {
    if (hypeLoading) return;
    setHypeLoading(tag);
    const wasActive = Boolean(myHypes[tag]);
    setMyHypes((prev) => ({ ...prev, [tag]: !wasActive }));
    try {
      await beatPartyApi.triggerHype(club.id, tag, guest.handle);
    } catch {
      setMyHypes((prev) => ({ ...prev, [tag]: wasActive }));
    } finally {
      setHypeLoading('');
    }
  };

  return (
    <div className="rounded-xl bg-[#111114] border border-white/[0.08] p-5 relative overflow-hidden">
      <audio ref={audioRef} preload="auto" />

      {/* Subtle top room accent */}
      <div
        className="absolute inset-x-0 top-0 h-[2px] opacity-60"
        style={{ backgroundColor: accent }}
      />

      {track ? (
        <div
          key={track.id}
          className="flex flex-col sm:flex-row gap-5 animate-track-enter"
        >
          {/* Album Artwork */}
          <div className="w-28 h-28 sm:w-32 sm:h-32 rounded-lg bg-[#18181B] border border-white/10 overflow-hidden shrink-0 flex items-center justify-center">
            {track.albumArtUrl ? (
              <img
                src={track.albumArtUrl}
                alt={track.title}
                className="w-full h-full object-cover"
              />
            ) : (
              <Disc3 className="w-10 h-10 text-[#52525B]" />
            )}
          </div>

          {/* Track Metadata & Controls */}
          <div className="flex-1 min-w-0 flex flex-col justify-between gap-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2 mb-1">
                  <span
                    className={`text-[11px] font-mono font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded transition-all duration-300 ${
                      justChanged ? 'text-white' : ''
                    }`}
                    style={
                      justChanged
                        ? { backgroundColor: accent }
                        : { color: accent }
                    }
                  >
                    {justChanged ? 'Starting Track' : 'Now Playing'}
                  </span>
                  {!track.previewUrl && (
                    <span className="text-[11px] font-mono text-[#71717A]">
                      (Timer mode - queue an iTunes track for audio)
                    </span>
                  )}
                </div>
                <h2 className="text-[20px] font-semibold text-[#FAFAFA] truncate leading-tight">
                  {track.title}
                </h2>
                <p className="text-[13px] text-[#A1A1AA] truncate mt-0.5">
                  {track.artist}
                  {track.suggestedBy && (
                    <span className="text-[#71717A] inline-flex items-center gap-1.5 ml-1.5">
                      <span>• Queued by</span>
                      <span
                        className="inline-flex items-center gap-1 font-mono font-medium"
                        style={{ color: track.suggestedByColor || '#E4E4E7' }}
                      >
                        <span
                          className="w-1.5 h-1.5 rounded-full inline-block"
                          style={{ backgroundColor: track.suggestedByColor || accent }}
                        />
                        {track.suggestedBy}
                      </span>
                    </span>
                  )}
                </p>
              </div>

              {autoplayBlocked && track.previewUrl && (
                <button
                  type="button"
                  onClick={handleUnlockAudio}
                  className="shrink-0 h-8 px-3 rounded-lg text-[12px] font-medium text-white flex items-center gap-1.5 cursor-pointer transition-opacity hover:opacity-90"
                  style={{ backgroundColor: accent }}
                >
                  <Volume2 className="w-3.5 h-3.5" />
                  <span>Click to Sync Audio</span>
                </button>
              )}
            </div>

            {/* Synced Progress Bar */}
            <div className="flex items-center gap-3">
              <span className="text-[11px] font-mono text-[#A1A1AA] w-10 shrink-0">
                {formatTime(elapsed)}
              </span>
              <div className="flex-1 h-1.5 rounded-full bg-[#27272A] overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-500"
                  style={{
                    width: `${progressPct}%`,
                    backgroundColor: accent,
                  }}
                />
              </div>
              <span className="text-[11px] font-mono text-[#71717A] w-10 text-right shrink-0">
                {formatTime(duration)}
              </span>
            </div>

            {/* Reactions + Vote Skip Row */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex items-center gap-1.5">
                {HYPE_BUTTONS.map(({ tag, label, Icon }) => {
                  const isActive = Boolean(myHypes[tag]);
                  const isPulsing = lastHypeTag === tag;
                  return (
                    <button
                      key={tag}
                      type="button"
                      title={label}
                      onClick={() => handleHype(tag)}
                      style={
                        isActive
                          ? {
                              backgroundColor: `${accent}1A`,
                              borderColor: `${accent}55`,
                              color: '#FAFAFA',
                            }
                          : undefined
                      }
                      className={`h-8 px-2.5 rounded-lg border text-[12px] font-mono flex items-center gap-1.5 transition-all cursor-pointer ${
                        isActive
                          ? ''
                          : 'bg-[#18181B] border-white/[0.08] text-[#A1A1AA] hover:text-[#FAFAFA] hover:border-white/20'
                      } ${isPulsing ? 'scale-105' : ''}`}
                    >
                      <Icon
                        className="w-3.5 h-3.5"
                        style={isActive || isPulsing ? { color: accent } : undefined}
                      />
                      <span>{hypeCounts[tag] || 0}</span>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                disabled={skipping}
                onClick={handleVoteSkip}
                className="h-8 px-3 rounded-lg bg-[#18181B] hover:bg-[#27272A] border border-white/10 text-[12px] font-medium text-[#E4E4E7] flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60"
              >
                <SkipForward className="w-3.5 h-3.5 text-[#A1A1AA]" />
                <span>
                  Vote Skip ({club.skipVotes || 0}/{club.skipThreshold || 1})
                </span>
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="py-8 flex flex-col items-center justify-center text-center gap-2">
          <div className="w-11 h-11 rounded-xl bg-[#18181B] border border-white/10 flex items-center justify-center text-[#71717A]">
            <Disc3 className="w-5 h-5" />
          </div>
          <p className="text-[14px] font-medium text-[#E4E4E7]">Nothing playing right now</p>
          <p className="text-[12px] text-[#71717A]">
            Search a song below or type /suggest in chat to start the room.
          </p>
        </div>
      )}
    </div>
  );
}