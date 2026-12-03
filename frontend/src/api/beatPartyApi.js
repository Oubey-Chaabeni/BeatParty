const API_BASE = import.meta.env.VITE_API_URL || '';
const WS_PROTOCOL = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
const WS_BASE = API_BASE
  ? API_BASE.replace(/^http/, 'ws')
  : `${WS_PROTOCOL}//${window.location.host}`;

async function request(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export const beatPartyApi = {
  listClubs: () => request('/api/clubs'),

  getClub: (clubId) => request(`/api/clubs/${encodeURIComponent(clubId)}`),

  createClub: (payload) =>
    request('/api/clubs', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  joinClub: (clubId, guest) =>
    request(`/api/clubs/${encodeURIComponent(clubId)}/join`, {
      method: 'POST',
      body: JSON.stringify(guest),
    }),

  leaveClub: (clubId, handle) =>
    request(`/api/clubs/${encodeURIComponent(clubId)}/leave`, {
      method: 'POST',
      body: JSON.stringify({ handle }),
    }),

  suggestTrack: (clubId, track) =>
    request(`/api/clubs/${encodeURIComponent(clubId)}/queue`, {
      method: 'POST',
      body: JSON.stringify(track),
    }),

  voteTrack: (clubId, trackId, guestHandle, delta) =>
    request(`/api/clubs/${encodeURIComponent(clubId)}/vote`, {
      method: 'POST',
      body: JSON.stringify({ trackId, guestHandle, delta }),
    }),

  voteSkip: (clubId, guestHandle) =>
    request(`/api/clubs/${encodeURIComponent(clubId)}/skip`, {
      method: 'POST',
      body: JSON.stringify({ guestHandle }),
    }),

  triggerHype: (clubId, tag, guestHandle) =>
    request(`/api/clubs/${encodeURIComponent(clubId)}/hype`, {
      method: 'POST',
      body: JSON.stringify({ tag, guestHandle }),
    }),

  getLobbyWsUrl: () => `${WS_BASE}/ws/lobby`,

  getClubWsUrl: (clubId, handle) =>
    `${WS_BASE}/ws/clubs/${encodeURIComponent(clubId)}?handle=${encodeURIComponent(handle)}`,

  searchItunes: async (query) => {
    const trimmed = query.trim();
    if (!trimmed) return [];
    const res = await fetch(
      `https://itunes.apple.com/search?term=${encodeURIComponent(trimmed)}&entity=song&limit=6`
    );
    if (!res.ok) throw new Error('Music search failed');
    const data = await res.json();
    return (data.results || []).map((item) => ({
      id: String(item.trackId),
      title: item.trackName,
      artist: item.artistName,
      albumArtUrl: (item.artworkUrl100 || '').replace('100x100bb', '400x400bb'),
      previewUrl: item.previewUrl || '',
      durationSec: 30,
    }));
  },
};