import { useEffect, useState } from 'react';
import { ArrowRight, AudioLines, Shuffle, Hash, Loader2 } from 'lucide-react';
import { beatPartyApi } from '../api/beatPartyApi';

const COLORS = [
  { hex: '#6366F1', name: 'Indigo' },
  { hex: '#10B981', name: 'Emerald' },
  { hex: '#0EA5E9', name: 'Sky' },
  { hex: '#F59E0B', name: 'Amber' },
  { hex: '#EC4899', name: 'Rose' },
  { hex: '#8B5CF6', name: 'Violet' },
];

const PREFIXES = ['Alex', 'Sam', 'Kai', 'Milo', 'Jude', 'Nova', 'Echo', 'Theo', 'Liam', 'Zoe'];
const SUFFIXES = ['Beats', 'FM', 'Sound', 'Vinyl', 'Audio', 'Wave', 'Mix', 'Jam', 'Live', 'Club'];

function generateRandomHandle() {
  const p = PREFIXES[Math.floor(Math.random() * PREFIXES.length)];
  const s = SUFFIXES[Math.floor(Math.random() * SUFFIXES.length)];
  const num = Math.floor(Math.random() * 89 + 10);
  return `${p}${s}_${num}`;
}

function getInitials(val) {
  const clean = (val || '').replace(/[^a-zA-Z]/g, '');
  if (clean.length >= 2) return clean.substring(0, 2).toUpperCase();
  if (clean.length === 1) return clean.toUpperCase() + 'X';
  return 'BP';
}

export default function GuestEntry({ initialGuest, onEnter }) {
  const [handle, setHandle] = useState(initialGuest?.handle || generateRandomHandle);
  const [selectedColor, setSelectedColor] = useState(initialGuest?.color || COLORS[0].hex);
  const [error, setError] = useState('');
  const [entering, setEntering] = useState(false);
  const [stats, setStats] = useState({ clubs: 4, listeners: 0 });

  useEffect(() => {
    let cancelled = false;
    beatPartyApi
      .listClubs()
      .then((clubs) => {
        if (cancelled || !Array.isArray(clubs)) return;
        const listeners = clubs.reduce((sum, c) => sum + (c.listenerCount || 0), 0);
        setStats({ clubs: clubs.length, listeners });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const handleSubmit = (e) => {
    e.preventDefault();
    const trimmed = handle.trim();
    if (!trimmed) {
      setError('Enter a guest name to continue.');
      return;
    }
    setError('');
    setEntering(true);
    setTimeout(() => {
      onEnter({ handle: trimmed, color: selectedColor });
    }, 200);
  };

  return (
    <div
      className="min-h-screen w-full bg-[#09090B] text-[#FAFAFA] flex flex-col items-center justify-center px-4 py-10"
      style={{
        backgroundImage:
          'radial-gradient(ellipse 80% 50% at 50% 0%, rgba(99, 102, 241, 0.08), transparent 70%)',
      }}
    >
      <div className="w-full max-w-[400px] flex flex-col gap-6">
        {/* Clean Brand Header */}
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-lg bg-[#18181B] border border-white/10 flex items-center justify-center text-[#818CF8]">
            <AudioLines className="w-5 h-5" strokeWidth={1.8} />
          </div>
          <span className="text-[18px] font-semibold tracking-tight text-[#FAFAFA]">
            Beat Party
          </span>
        </div>

        {/* Main Card */}
        <form
          onSubmit={handleSubmit}
          className="rounded-xl bg-[#111114] border border-white/[0.08] p-6 flex flex-col gap-5"
        >
          <div className="flex flex-col gap-1">
            <h1 className="text-[20px] font-semibold tracking-tight text-[#FAFAFA]">
              Join a listening room
            </h1>
            <p className="text-[13px] text-[#A1A1AA] leading-relaxed">
              Choose a guest name to browse clubs, queue tracks, and listen together. No sign-up required.
            </p>
          </div>

          {/* Guest Identity Box */}
          <div className="flex flex-col gap-4 pt-1">
            {/* Avatar + Chat Color */}
            <div className="flex items-center gap-4">
              <div
                className="w-12 h-12 rounded-full flex items-center justify-center text-[15px] font-semibold text-white shrink-0 transition-colors"
                style={{ backgroundColor: selectedColor }}
              >
                {getInitials(handle)}
              </div>

              <div className="flex flex-col gap-1.5">
                <span className="text-[12px] font-medium text-[#A1A1AA]">
                  Badge Color
                </span>
                <div className="flex items-center gap-2">
                  {COLORS.map((c) => {
                    const active = c.hex === selectedColor;
                    return (
                      <button
                        key={c.hex}
                        type="button"
                        title={c.name}
                        onClick={() => setSelectedColor(c.hex)}
                        className={`w-5 h-5 rounded-full transition-transform cursor-pointer ${
                          active ? 'ring-2 ring-white ring-offset-2 ring-offset-[#111114] scale-110' : 'opacity-70 hover:opacity-100'
                        }`}
                        style={{ backgroundColor: c.hex }}
                      />
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Guest Name Input */}
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="guestHandle"
                className="text-[12px] font-medium text-[#A1A1AA]"
              >
                Guest Name
              </label>
              <div className="flex items-center bg-[#18181B] border border-white/10 rounded-lg px-3 h-10 focus-within:border-[#6366F1] transition-colors">
                <Hash className="w-4 h-4 text-[#71717A] mr-2 shrink-0" />
                <input
                  id="guestHandle"
                  type="text"
                  maxLength={20}
                  spellCheck={false}
                  value={handle}
                  onChange={(e) => setHandle(e.target.value)}
                  className="w-full bg-transparent text-[14px] font-mono text-[#FAFAFA] outline-none placeholder:text-[#52525B]"
                  placeholder="Enter a name"
                />
                <button
                  type="button"
                  title="Generate random name"
                  onClick={() => setHandle(generateRandomHandle())}
                  className="p-1.5 -mr-1 rounded-md text-[#A1A1AA] hover:text-[#FAFAFA] hover:bg-white/5 transition-colors cursor-pointer"
                >
                  <Shuffle className="w-4 h-4" />
                </button>
              </div>
              {error && <p className="text-[12px] text-rose-400">{error}</p>}
            </div>
          </div>

          <button
            type="submit"
            disabled={entering}
            className="w-full h-10 rounded-lg bg-[#6366F1] hover:bg-[#5558E6] active:bg-[#4F46E5] text-white text-[14px] font-medium transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-70"
          >
            {entering ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Entering...</span>
              </>
            ) : (
              <>
                <span>Continue to Clubs</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </form>

        {/* Minimal Telemetry Strip */}
        <div className="flex items-center justify-center gap-2 text-[12px] font-mono text-[#71717A]">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
          <span>
            {stats.clubs} active clubs • {stats.listeners} online
          </span>
        </div>
      </div>
    </div>
  );
}