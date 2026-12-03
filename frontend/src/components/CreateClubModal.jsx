import { useState } from 'react';
import { X, Loader2 } from 'lucide-react';
import { beatPartyApi } from '../api/beatPartyApi';

const GENRES = ['Electronic', 'Lo-Fi', 'Hip-Hop', 'Synthwave', 'Indie', 'Jazz'];

const ACCENTS = [
  { hex: '#6366F1', name: 'Indigo' },
  { hex: '#10B981', name: 'Emerald' },
  { hex: '#0EA5E9', name: 'Sky' },
  { hex: '#F59E0B', name: 'Amber' },
  { hex: '#EC4899', name: 'Rose' },
];

export default function CreateClubModal({ isOpen, onClose, onCreated }) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [genre, setGenre] = useState('Electronic');
  const [accentColor, setAccentColor] = useState(ACCENTS[0].hex);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('Club name is required.');
      return;
    }

    setError('');
    setSubmitting(true);
    try {
      const created = await beatPartyApi.createClub({
        name: trimmedName,
        genre,
        description: description.trim() || `${genre} listening room`,
        accentColor,
      });
      setName('');
      setDescription('');
      onCreated(created);
    } catch (err) {
      setError(err.message || 'Could not create club.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm px-4">
      <div className="w-full max-w-[440px] rounded-xl bg-[#111114] border border-white/10 p-6 shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 mb-5">
          <div>
            <h2 className="text-[18px] font-semibold text-[#FAFAFA] tracking-tight">
              Create a Club
            </h2>
            <p className="text-[13px] text-[#A1A1AA] mt-0.5">
              Start a synced room for others to queue tracks and listen live.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#71717A] hover:text-[#FAFAFA] hover:bg-white/5 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="clubName" className="text-[12px] font-medium text-[#A1A1AA]">
              Club Name
            </label>
            <input
              id="clubName"
              type="text"
              maxLength={40}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Afterhours Minimal"
              className="h-10 rounded-lg bg-[#18181B] border border-white/10 px-3 text-[14px] text-[#FAFAFA] placeholder:text-[#52525B] outline-none focus:border-[#6366F1] transition-colors"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="clubDesc" className="text-[12px] font-medium text-[#A1A1AA]">
              Description
            </label>
            <input
              id="clubDesc"
              type="text"
              maxLength={90}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Short description of the vibe"
              className="h-10 rounded-lg bg-[#18181B] border border-white/10 px-3 text-[14px] text-[#FAFAFA] placeholder:text-[#52525B] outline-none focus:border-[#6366F1] transition-colors"
            />
          </div>

          <div className="flex flex-col gap-2">
            <span className="text-[12px] font-medium text-[#A1A1AA]">Genre</span>
            <div className="flex flex-wrap gap-2">
              {GENRES.map((g) => {
                const active = g === genre;
                return (
                  <button
                    key={g}
                    type="button"
                    onClick={() => setGenre(g)}
                    className={`px-3 py-1.5 rounded-lg text-[12px] font-medium transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#6366F1] text-white'
                        : 'bg-[#18181B] border border-white/10 text-[#A1A1AA] hover:text-[#FAFAFA]'
                    }`}
                  >
                    {g}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <span className="text-[12px] font-medium text-[#A1A1AA]">Room Accent</span>
            <div className="flex items-center gap-2.5">
              {ACCENTS.map((a) => {
                const active = a.hex === accentColor;
                return (
                  <button
                    key={a.hex}
                    type="button"
                    title={a.name}
                    onClick={() => setAccentColor(a.hex)}
                    className={`w-6 h-6 rounded-full transition-transform cursor-pointer ${
                      active ? 'ring-2 ring-white ring-offset-2 ring-offset-[#111114] scale-110' : 'opacity-70 hover:opacity-100'
                    }`}
                    style={{ backgroundColor: a.hex }}
                  />
                );
              })}
            </div>
          </div>

          {error && <p className="text-[12px] text-rose-400">{error}</p>}

          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-white/[0.08] mt-1">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-4 rounded-lg text-[13px] font-medium text-[#A1A1AA] hover:text-[#FAFAFA] hover:bg-white/5 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="h-9 px-4 rounded-lg bg-[#6366F1] hover:bg-[#5558E6] text-white text-[13px] font-medium transition-colors flex items-center gap-2 cursor-pointer disabled:opacity-70"
            >
              {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{submitting ? 'Creating...' : 'Create & Join'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}