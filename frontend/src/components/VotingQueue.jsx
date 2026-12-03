import { useLayoutEffect, useRef, useState } from 'react';
import { ThumbsUp, ThumbsDown, Disc3, Info, ArrowUpRight, ArrowDownRight } from 'lucide-react';
import { beatPartyApi } from '../api/beatPartyApi';

function formatDuration(sec) {
  const s = Math.max(0, Math.floor(sec || 30));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export default function VotingQueue({ clubId, queue = [], accentColor, guestHandle, onClubUpdate }) {
  const [pendingTracks, setPendingTracks] = useState({});
  const [movedDirection, setMovedDirection] = useState({});

  const rowRefs = useRef({});
  const prevPositionsRef = useRef({});
  const prevRanksRef = useRef({});

  const accent = accentColor || '#6366F1';

  // Smooth FLIP slide animation whenever track order changes
  useLayoutEffect(() => {
    const nextPositions = {};
    const nextRanks = {};
    const rankChanges = {};

    queue.forEach((track, idx) => {
      const el = rowRefs.current[track.id];
      if (!el) return;
      const rect = el.getBoundingClientRect();
      nextPositions[track.id] = rect.top;
      nextRanks[track.id] = idx;

      const prevTop = prevPositionsRef.current[track.id];
      const prevIdx = prevRanksRef.current[track.id];

      if (prevTop !== undefined && prevTop !== rect.top) {
        const deltaY = prevTop - rect.top;
        el.style.transition = 'none';
        el.style.transform = `translateY(${deltaY}px)`;
        requestAnimationFrame(() => {
          el.style.transition = 'transform 420ms cubic-bezier(0.22, 1, 0.36, 1)';
          el.style.transform = 'translateY(0)';
        });
      }

      if (prevIdx !== undefined && prevIdx !== idx) {
        rankChanges[track.id] = idx < prevIdx ? 'up' : 'down';
      }
    });

    prevPositionsRef.current = nextPositions;
    prevRanksRef.current = nextRanks;

    if (Object.keys(rankChanges).length > 0) {
      setMovedDirection(rankChanges);
      const timer = setTimeout(() => setMovedDirection({}), 950);
      return () => clearTimeout(timer);
    }
  }, [queue]);

  const handleVote = async (trackId, delta) => {
    if (pendingTracks[trackId]) return;
    setPendingTracks((prev) => ({ ...prev, [trackId]: true }));
    try {
      const updatedClub = await beatPartyApi.voteTrack(clubId, trackId, guestHandle, delta);
      if (onClubUpdate && updatedClub) {
        onClubUpdate(updatedClub);
      }
    } catch {
      // Server state remains authoritative via WS
    } finally {
      setPendingTracks((prev) => {
        const copy = { ...prev };
        delete copy[trackId];
        return copy;
      });
    }
  };

  return (
    <div className="rounded-xl bg-[#111114] border border-white/[0.08] p-4 flex flex-col gap-3 flex-1 min-h-0">
      {/* Queue Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h3 className="text-[14px] font-semibold text-[#FAFAFA]">Up Next</h3>
          <span className="px-2 py-0.5 rounded-md bg-[#18181B] border border-white/[0.06] text-[11px] font-mono text-[#A1A1AA]">
            {queue.length} {queue.length === 1 ? 'track' : 'tracks'}
          </span>
        </div>
        <span className="text-[11px] font-mono text-[#71717A] flex items-center gap-1">
          <Info className="w-3.5 h-3.5" />
          Highest net score plays next
        </span>
      </div>

      {/* Queue List */}
      {queue.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center py-8 text-center">
          <p className="text-[13px] text-[#A1A1AA]">The queue is empty.</p>
          <p className="text-[12px] text-[#71717A] mt-0.5">
            Search for a song above to add the next track.
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-2 overflow-y-auto pr-1">
          {queue.map((track, idx) => {
            const isTop = idx === 0;
            const votesMap = track.userVotes || {};
            const userVote = votesMap[guestHandle] || 0;

            let upvotes = 0;
            let downvotes = 0;
            Object.values(votesMap).forEach((v) => {
              if (v > 0) upvotes += 1;
              if (v < 0) downvotes += 1;
            });
            const totalVotes = upvotes + downvotes;
            const approvalPct = totalVotes > 0 ? Math.round((upvotes / totalVotes) * 100) : 50;
            const moved = movedDirection[track.id];
            const suggesterColor = track.suggestedByColor || '#A1A1AA';
            const isBusy = Boolean(pendingTracks[track.id]);

            return (
              <div
                key={track.id}
                ref={(el) => {
                  if (el) rowRefs.current[track.id] = el;
                  else delete rowRefs.current[track.id];
                }}
                className={`relative overflow-hidden flex items-center justify-between gap-3 p-3 rounded-xl border transition-colors ${
                  moved === 'up'
                    ? 'bg-emerald-500/[0.08] border-emerald-500/40'
                    : moved === 'down'
                      ? 'bg-rose-500/[0.06] border-rose-500/30'
                      : isTop
                        ? 'bg-[#18181B] border-white/15'
                        : 'bg-[#18181B]/50 border-white/[0.06] hover:bg-[#18181B]'
                }`}
              >
                {isTop && (
                  <span
                    className="absolute left-0 top-2 bottom-2 w-[2px] rounded-full"
                    style={{ backgroundColor: accent }}
                  />
                )}

                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-7 flex flex-col items-center shrink-0">
                    <span
                      className="font-mono text-[12px] font-semibold"
                      style={isTop ? { color: accent } : { color: '#71717A' }}
                    >
                      #{idx + 1}
                    </span>
                    {moved === 'up' && <ArrowUpRight className="w-3 h-3 text-emerald-400" />}
                    {moved === 'down' && <ArrowDownRight className="w-3 h-3 text-rose-400" />}
                  </div>

                  {track.albumArtUrl ? (
                    <img
                      src={track.albumArtUrl}
                      alt={track.title}
                      className="w-10 h-10 rounded-md object-cover bg-[#27272A] shrink-0"
                    />
                  ) : (
                    <div className="w-10 h-10 rounded-md bg-[#27272A] flex items-center justify-center text-[#71717A] shrink-0">
                      <Disc3 className="w-4 h-4" />
                    </div>
                  )}

                  <div className="min-w-0">
                    <p className="text-[13px] font-medium text-[#FAFAFA] truncate">
                      {track.title}{' '}
                      <span className="text-[#71717A] font-normal">• {track.artist}</span>
                    </p>
                    <div className="flex items-center gap-1.5 text-[11px] font-mono text-[#71717A] truncate mt-0.5">
                      <span>by</span>
                      <span
                        className="inline-flex items-center gap-1 font-medium"
                        style={{ color: suggesterColor }}
                      >
                        <span
                          className="w-1.5 h-1.5 rounded-full inline-block"
                          style={{ backgroundColor: suggesterColor }}
                        />
                        {track.suggestedBy || 'Guest'}
                      </span>
                      <span>• {formatDuration(track.durationSec)}</span>
                    </div>
                  </div>
                </div>

                {/* Tactile Voting Controls */}
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleVote(track.id, 1)}
                    title="Boost track"
                    style={
                      userVote === 1
                        ? {
                            backgroundColor: accent,
                            borderColor: accent,
                            color: '#FFFFFF',
                          }
                        : undefined
                    }
                    className={`h-8 px-2.5 rounded-lg border text-[12px] font-mono flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer disabled:opacity-60 ${
                      userVote === 1
                        ? 'font-semibold'
                        : 'bg-[#111114] border-white/[0.08] text-[#A1A1AA] hover:text-[#FAFAFA] hover:border-white/20'
                    }`}
                  >
                    <ThumbsUp className="w-3.5 h-3.5" />
                    <span>{upvotes}</span>
                  </button>

                  <span
                    className={`font-mono text-[12px] font-semibold min-w-[30px] text-center ${
                      track.score > 0
                        ? 'text-emerald-400'
                        : track.score < 0
                          ? 'text-rose-400'
                          : 'text-[#71717A]'
                    }`}
                  >
                    {track.score > 0 ? `+${track.score}` : track.score}
                  </span>

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleVote(track.id, -1)}
                    title="Pass track"
                    className={`h-8 px-2.5 rounded-lg border text-[12px] font-mono flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer disabled:opacity-60 ${
                      userVote === -1
                        ? 'bg-rose-500/20 border-rose-500/50 text-rose-300 font-semibold'
                        : 'bg-[#111114] border-white/[0.08] text-[#71717A] hover:text-rose-300 hover:border-rose-500/30'
                    }`}
                  >
                    <ThumbsDown className="w-3.5 h-3.5" />
                    <span>{downvotes}</span>
                  </button>
                </div>

                {/* Bottom Approval Ratio Hairline */}
                {totalVotes > 0 && (
                  <div className="absolute inset-x-0 bottom-0 h-[2px] bg-white/[0.04]">
                    <div
                      className="h-full transition-all duration-300"
                      style={{
                        width: `${approvalPct}%`,
                        backgroundColor: track.score >= 0 ? accent : '#F43F5E',
                      }}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}