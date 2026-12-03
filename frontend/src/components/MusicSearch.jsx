import { useEffect, useState } from 'react';
import { Music, Plus, Loader2, X, Check } from 'lucide-react';
import { beatPartyApi } from '../api/beatPartyApi';

function formatDuration(sec) {
  const s = Math.max(0, Math.floor(sec || 30));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export default function MusicSearch({ clubId, accentColor, guestHandle, guestColor, onClubUpdate }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [addingId, setAddingId] = useState('');
  const [addedFeedback, setAddedFeedback] = useState(false);
  const [error, setError] = useState('');

  const accent = accentColor || '#6366F1';

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults([]);
      setSearching(false);
      return;
    }

    setSearching(true);
    setError('');
    const timer = setTimeout(async () => {
      try {
        const tracks = await beatPartyApi.searchItunes(trimmed);
        setResults(tracks);
      } catch {
        setError('Could not search iTunes right now.');
      } finally {
        setSearching(false);
      }
    }, 350);

    return () => clearTimeout(timer);
  }, [query]);

  const handleQueueTrack = async (track) => {
    if (addingId) return;
    setAddingId(track.id);
    setError('');
    try {
      const updatedClub = await beatPartyApi.suggestTrack(clubId, {
        title: track.title,
        artist: track.artist,
        albumArtUrl: track.albumArtUrl,
        previewUrl: track.previewUrl,
        durationSec: track.durationSec || 30,
        suggestedBy: guestHandle,
        suggestedByColor: guestColor,
      });
      if (onClubUpdate && updatedClub) onClubUpdate(updatedClub);
      setQuery('');
      setResults([]);
      setAddedFeedback(true);
      setTimeout(() => setAddedFeedback(false), 2000);
    } catch (err) {
      setError(err.message || 'Failed to add track.');
    } finally {
      setAddingId('');
    }
  };

  const clearSearch = () => {
    setQuery('');
    setResults([]);
    setError('');
  };

  return (
    <div className="rounded-xl bg-[#111114] border border-white/[0.08] p-3 flex flex-col gap-2">
      {/* Search Input */}
      <div className="flex items-center bg-[#18181B] border border-white/10 focus-within:border-[#6366F1] rounded-lg px-3 h-10 transition-colors">
        <Music className="w-4 h-4 text-[#71717A] mr-2.5 shrink-0" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') clearSearch();
          }}
          placeholder="Search any song to queue (e.g., Daft Punk, M83, Frank Ocean)..."
          className="w-full bg-transparent text-[13px] text-[#FAFAFA] placeholder:text-[#52525B] outline-none"
        />
        {searching ? (
          <Loader2 className="w-4 h-4 animate-spin text-[#71717A] ml-2 shrink-0" />
        ) : query ? (
          <button
            type="button"
            onClick={clearSearch}
            title="Clear (ESC)"
            className="p-1 rounded text-[#71717A] hover:text-[#FAFAFA] cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        ) : addedFeedback ? (
          <span className="text-[11px] font-mono text-emerald-400 flex items-center gap-1 ml-2 shrink-0">
            <Check className="w-3.5 h-3.5" />
            Queued
          </span>
        ) : (
          <kbd className="text-[10px] font-mono text-[#71717A] bg-[#111114] border border-white/10 px-1.5 py-0.5 rounded ml-2 shrink-0">
            ESC
          </kbd>
        )}
      </div>

      {error && <p className="text-[12px] text-rose-400 px-1">{error}</p>}

      {/* Results Drawer */}
      {results.length > 0 && (
        <div className="rounded-lg bg-[#09090B] border border-white/[0.06] p-1.5 flex flex-col gap-1 max-h-60 overflow-y-auto">
          {results.map((track) => {
            const isAdding = addingId === track.id;

            return (
              <div
                key={track.id}
                className="flex items-center justify-between gap-3 p-2 rounded-md hover:bg-[#18181B] transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  {track.albumArtUrl ? (
                    <img
                      src={track.albumArtUrl}
                      alt={track.title}
                      className="w-9 h-9 rounded object-cover bg-[#27272A] shrink-0"
                    />
                  ) : (
                    <div className="w-9 h-9 rounded bg-[#27272A] flex items-center justify-center text-[#71717A] shrink-0">
                      <Music className="w-4 h-4" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="text-[13px] font-medium text-[#FAFAFA] truncate">
                      {track.title}
                    </p>
                    <p className="text-[12px] text-[#71717A] truncate">
                      {track.artist} •{' '}
                      <span className="font-mono">{formatDuration(track.durationSec)}</span>
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={isAdding}
                  onClick={() => handleQueueTrack(track)}
                  style={{ backgroundColor: accent, color: '#FFFFFF' }}
                  className="h-7 px-2.5 rounded-md text-[12px] font-medium flex items-center gap-1 shrink-0 transition-opacity hover:opacity-90 cursor-pointer disabled:opacity-60"
                >
                  {isAdding ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Plus className="w-3.5 h-3.5" />
                  )}
                  <span>Queue</span>
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}