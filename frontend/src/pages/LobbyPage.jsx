import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AudioLines,
  Search,
  Plus,
  ArrowRight,
  Pencil,
  Shuffle,
  Disc3,
  Users,
  RefreshCw,
} from 'lucide-react';
import { beatPartyApi } from '../api/beatPartyApi';
import CreateClubModal from '../components/CreateClubModal';

function getInitials(handle) {
  const clean = (handle || '').replace(/[^a-zA-Z]/g, '');
  if (clean.length >= 2) return clean.substring(0, 2).toUpperCase();
  if (clean.length === 1) return clean.toUpperCase() + 'X';
  return 'BP';
}

export default function LobbyPage({ guest, onEditGuest, onJoinClub }) {
  const [clubs, setClubs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [activeGenre, setActiveGenre] = useState('All');
  const [modalOpen, setModalOpen] = useState(false);

  const searchInputRef = useRef(null);

  const fetchClubs = async () => {
    try {
      setError('');
      const data = await beatPartyApi.listClubs();
      setClubs(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err.message || 'Could not reach Beat Party server.');
    } finally {
      setLoading(false);
    }
  };

  // Load initial clubs + subscribe to live /ws/lobby JMS updates
  useEffect(() => {
    fetchClubs();

    let ws;
    let closed = false;
    let reconnectTimer;

    const connectLobbyWs = () => {
      if (closed) return;
      ws = new WebSocket(beatPartyApi.getLobbyWsUrl());

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.eventType === 'CLUB_CREATED' && msg.payload) {
            setClubs((prev) => {
              if (prev.some((c) => c.id === msg.payload.id)) return prev;
              return [...prev, msg.payload];
            });
          } else if (
            ['QUEUE_UPDATED', 'TRACK_CHANGED', 'GUEST_LIST_UPDATED', 'SKIP_VOTE_UPDATED'].includes(
              msg.eventType
            ) &&
            msg.payload
          ) {
            setClubs((prev) =>
              prev.map((c) => (c.id === msg.payload.id ? msg.payload : c))
            );
          }
        } catch {
          // Ignore malformed frame
        }
      };

      ws.onclose = () => {
        if (!closed) {
          reconnectTimer = setTimeout(connectLobbyWs, 3000);
        }
      };
    };

    connectLobbyWs();

    return () => {
      closed = true;
      clearTimeout(reconnectTimer);
      if (ws) ws.close();
    };
  }, []);

  // Ctrl+K / Cmd+K shortcut to focus search
  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Build genre tabs dynamically from live clubs
  const genreCounts = useMemo(() => {
    const counts = { All: clubs.length };
    for (const club of clubs) {
      const g = club.genre || 'Other';
      counts[g] = (counts[g] || 0) + 1;
    }
    return counts;
  }, [clubs]);

  const genres = useMemo(() => Object.keys(genreCounts), [genreCounts]);

  const filteredClubs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return clubs.filter((club) => {
      const matchesGenre = activeGenre === 'All' || (club.genre || 'Other') === activeGenre;
      if (!matchesGenre) return false;
      if (!q) return true;
      const trackText = club.currentTrack
        ? `${club.currentTrack.title} ${club.currentTrack.artist}`
        : '';
      return (
        club.name.toLowerCase().includes(q) ||
        (club.genre || '').toLowerCase().includes(q) ||
        (club.description || '').toLowerCase().includes(q) ||
        trackText.toLowerCase().includes(q)
      );
    });
  }, [clubs, activeGenre, search]);

  const totalOnline = useMemo(
    () => clubs.reduce((sum, c) => sum + (c.listenerCount || 0), 0),
    [clubs]
  );

  const handleQuickJump = () => {
    const pool = filteredClubs.length > 0 ? filteredClubs : clubs;
    if (pool.length === 0) return;
    const pick = pool[Math.floor(Math.random() * pool.length)];
    onJoinClub(pick.id);
  };

  return (
    <div className="min-h-screen bg-[#09090B] text-[#FAFAFA] flex flex-col">
      {/* Top Sticky Header */}
      <header className="sticky top-0 z-40 h-16 bg-[#09090B]/90 backdrop-blur-md border-b border-white/[0.08]">
        <div className="max-w-7xl mx-auto h-full px-6 flex items-center justify-between gap-4">
          {/* Brand */}
          <div className="flex items-center gap-2.5 shrink-0">
            <div className="w-8 h-8 rounded-lg bg-[#18181B] border border-white/10 flex items-center justify-center text-[#818CF8]">
              <AudioLines className="w-4 h-4" strokeWidth={1.8} />
            </div>
            <span className="text-[16px] font-semibold tracking-tight text-[#FAFAFA]">
              Beat Party
            </span>
          </div>

          {/* Search Bar */}
          <div className="hidden md:flex items-center w-full max-w-md h-9 px-3 rounded-lg bg-[#111114] border border-white/10 focus-within:border-[#6366F1] transition-colors">
            <Search className="w-4 h-4 text-[#71717A] mr-2 shrink-0" />
            <input
              ref={searchInputRef}
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search clubs, genres, or current tracks..."
              className="w-full bg-transparent text-[13px] text-[#FAFAFA] placeholder:text-[#52525B] outline-none"
            />
            <kbd className="text-[11px] font-mono text-[#71717A] bg-[#18181B] border border-white/10 px-1.5 py-0.5 rounded ml-2 shrink-0">
              Ctrl K
            </kbd>
          </div>

          {/* Guest Pill + Create Club */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onEditGuest}
              title="Edit guest profile"
              className="flex items-center gap-2 h-9 px-2.5 rounded-lg bg-[#111114] border border-white/10 hover:border-white/20 transition-colors cursor-pointer"
            >
              <span
                className="w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-semibold text-white"
                style={{ backgroundColor: guest.color }}
              >
                {getInitials(guest.handle)}
              </span>
              <span className="text-[13px] font-mono text-[#E4E4E7] hidden sm:inline">
                {guest.handle}
              </span>
              <Pencil className="w-3.5 h-3.5 text-[#71717A]" />
            </button>

            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="h-9 px-3.5 rounded-lg bg-[#6366F1] hover:bg-[#5558E6] text-white text-[13px] font-medium transition-colors flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Create Club</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-6 py-8 pb-24">
        {/* Mobile Search */}
        <div className="md:hidden mb-5 flex items-center h-10 px-3 rounded-lg bg-[#111114] border border-white/10 focus-within:border-[#6366F1]">
          <Search className="w-4 h-4 text-[#71717A] mr-2 shrink-0" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search clubs, genres, or tracks..."
            className="w-full bg-transparent text-[13px] text-[#FAFAFA] placeholder:text-[#52525B] outline-none"
          />
        </div>

        {/* Title & Live Summary */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
          <div>
            <h1 className="text-[22px] font-semibold tracking-tight text-[#FAFAFA]">
              Live Clubs
            </h1>
            <p className="text-[13px] text-[#A1A1AA] mt-1">
              Join any room to listen in sync, suggest tracks, and vote on the queue.
            </p>
          </div>
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#111114] border border-white/[0.08] text-[12px] font-mono text-[#A1A1AA] self-start sm:self-auto">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
            <span>
              {clubs.length} clubs • {totalOnline} listening
            </span>
          </div>
        </div>

        {/* Genre Filter Pills */}
        <div className="flex items-center gap-2 overflow-x-auto pb-2 mb-6">
          {genres.map((g) => {
            const active = g === activeGenre;
            return (
              <button
                key={g}
                type="button"
                onClick={() => setActiveGenre(g)}
                className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-[12px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#6366F1] text-white'
                    : 'bg-[#111114] border border-white/[0.08] text-[#A1A1AA] hover:text-[#FAFAFA] hover:border-white/15'
                }`}
              >
                <span>{g}</span>
                <span
                  className={`font-mono text-[11px] px-1.5 py-0.2 rounded ${
                    active ? 'bg-black/20 text-white' : 'bg-[#18181B] text-[#71717A]'
                  }`}
                >
                  {genreCounts[g]}
                </span>
              </button>
            );
          })}
        </div>

        {/* Error Banner */}
        {error && (
          <div className="mb-6 p-4 rounded-xl bg-rose-950/30 border border-rose-500/30 flex items-center justify-between gap-4">
            <p className="text-[13px] text-rose-300">{error}</p>
            <button
              type="button"
              onClick={fetchClubs}
              className="px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 text-[12px] font-medium flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Retry</span>
            </button>
          </div>
        )}

        {/* Loading State */}
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-[230px] rounded-xl bg-[#111114] border border-white/[0.08] p-5 animate-pulse"
              />
            ))}
          </div>
        ) : filteredClubs.length === 0 ? (
          <div className="rounded-xl bg-[#111114] border border-white/[0.08] p-12 text-center">
            <p className="text-[14px] text-[#A1A1AA]">
              No clubs match your filter.
            </p>
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setActiveGenre('All');
              }}
              className="mt-3 text-[13px] text-[#818CF8] hover:underline cursor-pointer"
            >
              Reset filters
            </button>
          </div>
        ) : (
          /* 3-Column Clubs Grid */
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {filteredClubs.map((club) => {
              const accent = club.accentColor || '#6366F1';
              const isBrightAccent = ['#F59E0B', '#10B981', '#0EA5E9'].includes(accent.toUpperCase());
              const online = club.onlineGuests || [];
              const previewGuests = online.slice(0, 3);
              const extraGuests = Math.max(0, (club.listenerCount || 0) - previewGuests.length);

              return (
                <div
                  key={club.id}
                  onClick={() => onJoinClub(club.id)}
                  style={{ '--club-accent': accent }}
                  className="group relative overflow-hidden rounded-xl bg-[#111114] border border-white/[0.08] hover:border-white/20 p-5 flex flex-col justify-between transition-all duration-200 cursor-pointer"
                >
                  {/* Subtle top accent hairline */}
                  <div
                    className="absolute inset-x-0 top-0 h-[2px] opacity-35 group-hover:opacity-100 transition-opacity duration-200"
                    style={{ backgroundColor: accent }}
                  />
                  <div>
                    {/* Top Row: Genre & Listener Count */}
                    <div className="flex items-center justify-between gap-2 mb-3">
                      <span
                        className="px-2 py-0.5 rounded-md text-[11px] font-medium border"
                        style={{
                          color: accent,
                          backgroundColor: `${accent}15`,
                          borderColor: `${accent}30`,
                        }}
                      >
                        {club.genre || 'Music'}
                      </span>
                      <div className="flex items-center gap-1.5 text-[12px] font-mono text-[#A1A1AA]">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                        <span>{club.listenerCount || 0} listening</span>
                      </div>
                    </div>

                    {/* Title & Description */}
                    <h2 className="text-[16px] font-semibold text-[#FAFAFA] group-hover:text-white tracking-tight">
                      {club.name}
                    </h2>
                    <p className="text-[13px] text-[#71717A] mt-1 line-clamp-2 min-h-[38px]">
                      {club.description || 'Live collaborative listening room.'}
                    </p>

                    {/* Now Playing Mini Strip */}
                    <div className="mt-4 p-2.5 rounded-lg bg-[#18181B] border border-white/[0.06] flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        {club.currentTrack?.albumArtUrl ? (
                          <img
                            src={club.currentTrack.albumArtUrl}
                            alt={club.currentTrack.title}
                            className="w-9 h-9 rounded-md object-cover shrink-0 bg-[#27272A]"
                          />
                        ) : (
                          <div className="w-9 h-9 rounded-md bg-[#27272A] flex items-center justify-center text-[#71717A] shrink-0">
                            <Disc3 className="w-4 h-4" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <span className="block text-[10px] font-mono uppercase tracking-wider text-[#71717A]">
                            {club.currentTrack ? 'Now Playing' : 'Idle'}
                          </span>
                          <p className="text-[13px] font-medium text-[#E4E4E7] truncate">
                            {club.currentTrack
                              ? `${club.currentTrack.title} - ${club.currentTrack.artist}`
                              : 'Queue is empty'}
                          </p>
                        </div>
                      </div>

                      {club.currentTrack && (
                        <div className="flex items-end gap-0.5 h-4 shrink-0 pr-1">
                          <span
                            className="w-0.5 rounded-full animate-pulse h-3"
                            style={{ backgroundColor: accent }}
                          />
                          <span
                            className="w-0.5 rounded-full animate-pulse h-4"
                            style={{ backgroundColor: accent, animationDelay: '150ms' }}
                          />
                          <span
                            className="w-0.5 rounded-full animate-pulse h-2"
                            style={{ backgroundColor: accent, animationDelay: '300ms' }}
                          />
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Card Footer */}
                  <div className="mt-4 pt-3.5 border-t border-white/[0.06] flex items-center justify-between">
                    <div className="flex items-center">
                      {previewGuests.length > 0 ? (
                        <div className="flex items-center">
                          <div className="flex -space-x-1.5">
                            {previewGuests.map((g) => (
                              <div
                                key={g.handle}
                                title={g.handle}
                                className="w-6 h-6 rounded-full border border-[#111114] flex items-center justify-center text-[10px] font-semibold text-white"
                                style={{ backgroundColor: g.color || '#6366F1' }}
                              >
                                {getInitials(g.handle)}
                              </div>
                            ))}
                          </div>
                          {extraGuests > 0 && (
                            <span className="ml-2 text-[11px] font-mono text-[#71717A]">
                              +{extraGuests}
                            </span>
                          )}
                        </div>
                      ) : (
                        <div className="flex items-center gap-1.5 text-[12px] text-[#71717A]">
                          <Users className="w-3.5 h-3.5" />
                          <span>Be first to join</span>
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onJoinClub(club.id);
                      }}
                      style={{
                        backgroundColor: `${accent}18`,
                        borderColor: `${accent}45`,
                        color: accent,
                      }}
                      className={`h-8 px-3.5 rounded-lg border text-[12px] font-medium transition-all duration-200 flex items-center gap-1.5 cursor-pointer group-hover:!bg-[var(--club-accent)] group-hover:!border-[var(--club-accent)] ${
                        isBrightAccent ? 'group-hover:!text-[#09090B]' : 'group-hover:!text-white'
                      }`}
                    >
                      <span>Join</span>
                      <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>

      {/* Bottom Floating Quick-Jump Bar */}
      {clubs.length > 0 && (
        <div className="fixed bottom-4 inset-x-0 px-4 z-30 pointer-events-none">
          <div className="max-w-2xl mx-auto pointer-events-auto rounded-xl bg-[#111114]/95 backdrop-blur-md border border-white/10 px-4 py-2.5 flex items-center justify-between gap-4 shadow-2xl">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
              <span className="text-[13px] text-[#A1A1AA] truncate">
                Not sure where to start? Jump straight into a live room.
              </span>
            </div>
            <button
              type="button"
              onClick={handleQuickJump}
              className="h-8 px-3 rounded-lg bg-[#18181B] hover:bg-[#27272A] border border-white/10 text-[12px] font-medium text-[#FAFAFA] flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer"
            >
              <Shuffle className="w-3.5 h-3.5 text-[#818CF8]" />
              <span>Quick Jump</span>
            </button>
          </div>
        </div>
      )}

      {/* Create Club Modal */}
      <CreateClubModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        onCreated={(createdClub) => {
          setModalOpen(false);
          onJoinClub(createdClub.id);
        }}
      />
    </div>
  );
}