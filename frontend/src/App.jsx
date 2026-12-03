import { useState } from 'react';
import GuestEntry from './pages/guestEntry';
import LobbyPage from './pages/LobbyPage';
import ClubRoom from './pages/ClubRoom';
import CreateClubModal from './components/CreateClubModal';

const STORAGE_KEY = 'beatparty_guest';

export default function App() {
  const [guest, setGuest] = useState(() => {
    try {
      const saved = sessionStorage.getItem(STORAGE_KEY);
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [editingGuest, setEditingGuest] = useState(false);
  const [activeClubId, setActiveClubId] = useState(null);
  const [createModalOpen, setCreateModalOpen] = useState(false);

  const handleEnter = (newGuest) => {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(newGuest));
    setGuest(newGuest);
    setEditingGuest(false);
  };

  if (!guest || editingGuest) {
    return <GuestEntry initialGuest={guest} onEnter={handleEnter} />;
  }

  if (!activeClubId) {
    return (
      <LobbyPage
        guest={guest}
        onEditGuest={() => setEditingGuest(true)}
        onJoinClub={(clubId) => setActiveClubId(clubId)}
      />
    );
  }

  return (
    <>
      <ClubRoom
        clubId={activeClubId}
        guest={guest}
        onSelectClub={(id) => setActiveClubId(id)}
        onBackToLobby={() => setActiveClubId(null)}
        onOpenCreateClub={() => setCreateModalOpen(true)}
      />
      <CreateClubModal
        isOpen={createModalOpen}
        onClose={() => setCreateModalOpen(false)}
        onCreated={(created) => {
          setCreateModalOpen(false);
          setActiveClubId(created.id);
        }}
      />
    </>
  );
}