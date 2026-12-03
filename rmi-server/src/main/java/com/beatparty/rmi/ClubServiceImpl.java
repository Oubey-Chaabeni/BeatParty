package com.beatparty.rmi;

import com.beatparty.common.dto.ClubDTO;
import com.beatparty.common.dto.GuestDTO;
import com.beatparty.common.dto.PlaybackStateDTO;
import com.beatparty.common.dto.TrackDTO;
import com.beatparty.common.rmi.ClubService;

import java.rmi.RemoteException;
import java.rmi.server.UnicastRemoteObject;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

public class ClubServiceImpl extends UnicastRemoteObject implements ClubService {

    private static final long serialVersionUID = 1L;
    private static final int EXPORT_PORT = 1100;
    private static final int MAX_CLUBS = 50;
    private static final int MAX_QUEUE_SIZE = 50;
    private static final Set<String> ALLOWED_HYPE_TAGS = Set.of("fire", "hype", "chill", "heart");

    private final Map<String, ClubState> clubs = new ConcurrentHashMap<>();
    private final JmsEventPublisher publisher;

    private static class ClubState {
        final ClubDTO dto;
        final Set<String> skipVoters = new HashSet<>();
        final Map<String, Map<String, Integer>> trackVotes = new HashMap<>();
        final Map<String, Set<String>> hypeVoters = new HashMap<>();
        long trackStartedNano = System.nanoTime();
        long nextTrackOrder = 1L;

        ClubState(ClubDTO dto) {
            this.dto = dto;
            this.dto.getHypeCounts().put("fire", 0);
            this.dto.getHypeCounts().put("hype", 0);
            this.dto.getHypeCounts().put("chill", 0);
            this.dto.getHypeCounts().put("heart", 0);
        }
    }

    public ClubServiceImpl(JmsEventPublisher publisher) throws RemoteException {
        super(EXPORT_PORT);
        this.publisher = publisher;
        seedDefaultClubs();
    }

    private void seedDefaultClubs() {
        createSeedClub("club-synth", "Midnight Synthwave", "Synthwave",
                "Retro analog drives and late-night neon grooves.", "#6D5DF6",
                new TrackDTO("seed-1", "Midnight City", "M83",
                        "https://is1-ssl.mzstatic.com/image/thumb/Music124/v4/5c/7f/2e/5c7f2e70-6a8f-0e61-0b55-6802d6e5e07e/886443188860.jpg/400x400bb.jpg",
                        "", 30, "PixelWave", 14));

        createSeedClub("club-lofi", "Tokyo Lo-Fi Study", "Lo-Fi",
                "Dusty vinyl beats for coding and late-night focus.", "#10B981",
                new TrackDTO("seed-2", "Snowman", "WYS",
                        "https://is1-ssl.mzstatic.com/image/thumb/Music115/v4/7b/44/73/7b4473a1-e4e5-6a40-4e3f-9b09fa372a36/artwork.jpg/400x400bb.jpg",
                        "", 30, "ChillBot", 9));

        createSeedClub("club-hiphop", "90s Boom Bap", "Hip-Hop",
                "Golden-era drums, jazz samples, and classic bars.", "#F59E0B",
                new TrackDTO("seed-3", "N.Y. State of Mind", "Nas",
                        "https://is1-ssl.mzstatic.com/image/thumb/Music115/v4/54/8d/62/548d6245-f8d3-f0e7-12e6-8b5b5f1940b6/074645768427.jpg/400x400bb.jpg",
                        "", 30, "BassDrop", 11));

        createSeedClub("club-house", "Deep House Session", "Electronic",
                "Warm basslines and hypnotic four-on-the-floor rhythms.", "#06B6D4",
                new TrackDTO("seed-4", "Latch", "Disclosure",
                        "https://is1-ssl.mzstatic.com/image/thumb/Music125/v4/9a/43/7c/9a437c6d-1231-5a5c-692e-783e5e32b51f/13UAAIM68740.rgb.jpg/400x400bb.jpg",
                        "", 30, "VinylFox", 7));
    }

    private void createSeedClub(String id, String name, String genre, String desc, String color, TrackDTO starterTrack) {
        ClubDTO dto = new ClubDTO(id, name, genre, desc, color);
        dto.setCurrentTrack(starterTrack);
        clubs.put(id, new ClubState(dto));
    }

    @Override
    public List<ClubDTO> listClubs() throws RemoteException {
        List<ClubDTO> result = new ArrayList<>();
        for (ClubState state : clubs.values()) {
            synchronized (state) {
                result.add(snapshot(state));
            }
        }
        return result;
    }

    @Override
    public ClubDTO getClub(String clubId) throws RemoteException {
        ClubState state = requireClub(clubId);
        synchronized (state) {
            return snapshot(state);
        }
    }

    @Override
    public ClubDTO createClub(String name, String genre, String description, String accentColor) throws RemoteException {
        if (name == null || name.isBlank()) {
            throw new RemoteException("Club name cannot be empty.");
        }
        if (clubs.size() >= MAX_CLUBS) {
            throw new RemoteException("Maximum active clubs limit reached (" + MAX_CLUBS + ").");
        }

        String id;
        ClubState state;
        do {
            id = "club-" + UUID.randomUUID().toString().substring(0, 8);
            ClubDTO dto = new ClubDTO(id, name.trim(), genre, description, accentColor);
            state = new ClubState(dto);
        } while (clubs.putIfAbsent(id, state) != null);

        ClubDTO snap;
        synchronized (state) {
            snap = snapshot(state);
        }
        publisher.publishQueueEvent("CLUB_CREATED", id, snap);
        return snap;
    }

    @Override
    public ClubDTO joinClub(String clubId, GuestDTO guest) throws RemoteException {
        if (guest == null || guest.getHandle() == null || guest.getHandle().isBlank()) {
            throw new RemoteException("Guest and guest handle are required.");
        }
        ClubState state = requireClub(clubId);
        ClubDTO snap;
        synchronized (state) {
            if (!state.dto.getOnlineGuests().contains(guest)) {
                state.dto.getOnlineGuests().add(new GuestDTO(guest.getHandle().trim(), guest.getColor()));
            }
            updateListenerMetrics(state);
            snap = snapshot(state);
        }
        publisher.publishQueueEvent("GUEST_LIST_UPDATED", clubId, snap);
        return snap;
    }

    @Override
    public ClubDTO leaveClub(String clubId, String guestHandle) throws RemoteException {
        if (guestHandle == null || guestHandle.isBlank()) {
            throw new RemoteException("Guest handle is required.");
        }
        ClubState state = requireClub(clubId);
        ClubDTO snap;
        boolean trackAdvanced = false;

        synchronized (state) {
            state.dto.getOnlineGuests().removeIf(g -> guestHandle.equals(g.getHandle()));
            state.skipVoters.remove(guestHandle);
            state.dto.setSkipVotes(state.skipVoters.size());

            boolean votesChanged = false;
            for (TrackDTO t : state.dto.getQueue()) {
                Map<String, Integer> voters = state.trackVotes.get(t.getId());
                if (voters != null) {
                    Integer removedVote = voters.remove(guestHandle);
                    if (removedVote != null) {
                        t.setScore(t.getScore() - removedVote);
                        votesChanged = true;
                    }
                }
            }
            if (votesChanged) {
                sortQueue(state.dto.getQueue());
            }

            updateListenerMetrics(state);

            if (state.dto.getCurrentTrack() != null
                    && state.dto.getSkipVotes() > 0
                    && state.dto.getSkipVotes() >= state.dto.getSkipThreshold()) {
                advanceInternal(state);
                trackAdvanced = true;
            }
            snap = snapshot(state);
        }
        publisher.publishQueueEvent(trackAdvanced ? "TRACK_CHANGED" : "GUEST_LIST_UPDATED", clubId, snap);
        return snap;
    }

    @Override
    public ClubDTO suggestTrack(String clubId, TrackDTO track) throws RemoteException {
        if (track == null || track.getTitle() == null || track.getTitle().isBlank()) {
            throw new RemoteException("Track title is required.");
        }
        ClubState state = requireClub(clubId);
        ClubDTO snap;
        synchronized (state) {
            if (state.dto.getQueue().size() >= MAX_QUEUE_SIZE) {
                throw new RemoteException("Queue is full (" + MAX_QUEUE_SIZE + " tracks max).");
            }

            TrackDTO entry = copyTrack(track);
            entry.setId("trk-" + UUID.randomUUID().toString().substring(0, 8));
            entry.setAddedOrder(state.nextTrackOrder++);
            if (entry.getDurationSec() <= 0) {
                entry.setDurationSec(30);
            }

            if (state.dto.getCurrentTrack() == null) {
                entry.setScore(1);
                state.dto.setCurrentTrack(entry);
                state.trackStartedNano = System.nanoTime();
                state.dto.setElapsedSec(0);
                state.skipVoters.clear();
                state.dto.setSkipVotes(0);
            } else {
                Map<String, Integer> voters = new HashMap<>();
                if (entry.getSuggestedBy() != null && !entry.getSuggestedBy().isBlank()) {
                    voters.put(entry.getSuggestedBy(), 1);
                    entry.setScore(1);
                } else {
                    entry.setScore(0);
                }
                entry.setUserVotes(new HashMap<>(voters));
                state.trackVotes.put(entry.getId(), voters);
                state.dto.getQueue().add(entry);
                sortQueue(state.dto.getQueue());
            }
            snap = snapshot(state);
        }
        publisher.publishQueueEvent("QUEUE_UPDATED", clubId, snap);
        return snap;
    }

    @Override
    public ClubDTO voteTrack(String clubId, String trackId, String guestHandle, int delta) throws RemoteException {
        if (guestHandle == null || guestHandle.isBlank()) {
            throw new RemoteException("Guest handle is required.");
        }
        if (delta != 1 && delta != -1) {
            throw new RemoteException("Vote delta must be +1 or -1.");
        }
        ClubState state = requireClub(clubId);
        ClubDTO snap;
        synchronized (state) {
            TrackDTO target = state.dto.getQueue().stream()
                    .filter(t -> t.getId().equals(trackId))
                    .findFirst()
                    .orElseThrow(() -> new RemoteException("Track not found in queue: " + trackId));

            Map<String, Integer> voters = state.trackVotes.computeIfAbsent(trackId, k -> new HashMap<>());
            int oldVote = voters.getOrDefault(guestHandle, 0);
            int newVote = (oldVote == delta) ? 0 : delta;

            if (newVote == 0) {
                voters.remove(guestHandle);
            } else {
                voters.put(guestHandle, newVote);
            }

            target.setScore(target.getScore() + (newVote - oldVote));
            sortQueue(state.dto.getQueue());
            snap = snapshot(state);
        }
        publisher.publishQueueEvent("QUEUE_UPDATED", clubId, snap);
        return snap;
    }

    @Override
    public ClubDTO voteSkip(String clubId, String guestHandle) throws RemoteException {
        if (guestHandle == null || guestHandle.isBlank()) {
            throw new RemoteException("Guest handle is required.");
        }
        ClubState state = requireClub(clubId);
        ClubDTO snap;
        boolean skipped = false;
        synchronized (state) {
            if (state.dto.getCurrentTrack() != null) {
                state.skipVoters.add(guestHandle);
                state.dto.setSkipVotes(state.skipVoters.size());

                if (state.dto.getSkipVotes() >= state.dto.getSkipThreshold()) {
                    advanceInternal(state);
                    skipped = true;
                }
            }
            snap = snapshot(state);
        }
        publisher.publishQueueEvent(skipped ? "TRACK_CHANGED" : "SKIP_VOTE_UPDATED", clubId, snap);
        return snap;
    }

    @Override
    public PlaybackStateDTO advanceTrack(String clubId, String expectedTrackId) throws RemoteException {
        ClubState state = requireClub(clubId);
        ClubDTO snap;
        PlaybackStateDTO playback;
        boolean advanced = false;

        synchronized (state) {
            TrackDTO current = state.dto.getCurrentTrack();
            if (expectedTrackId == null || (current != null && expectedTrackId.equals(current.getId()))) {
                advanceInternal(state);
                advanced = true;
            }
            snap = snapshot(state);
            playback = new PlaybackStateDTO(
                    clubId,
                    snap.getCurrentTrack(),
                    snap.getElapsedSec(),
                    snap.getCurrentTrack() != null,
                    snap.getSkipVotes(),
                    snap.getSkipThreshold()
            );
        }
        if (advanced) {
            publisher.publishQueueEvent("TRACK_CHANGED", clubId, snap);
        }
        return playback;
    }

    @Override
    public Map<String, Integer> triggerHype(String clubId, String tag, String guestHandle) throws RemoteException {
        if (guestHandle == null || guestHandle.isBlank()) {
            throw new RemoteException("Guest handle is required.");
        }
        String normalized = (tag == null) ? "" : tag.trim().toLowerCase();
        if (!ALLOWED_HYPE_TAGS.contains(normalized)) {
            throw new RemoteException("Unsupported hype tag: " + tag);
        }
        ClubState state = requireClub(clubId);
        Map<String, Integer> countsCopy;
        synchronized (state) {
            Map<String, Integer> counts = state.dto.getHypeCounts();
            Set<String> voters = state.hypeVoters.computeIfAbsent(normalized, k -> new HashSet<>());
            if (voters.add(guestHandle)) {
                counts.merge(normalized, 1, Integer::sum);
            } else {
                voters.remove(guestHandle);
                int next = Math.max(0, counts.getOrDefault(normalized, 0) - 1);
                counts.put(normalized, next);
            }
            countsCopy = new HashMap<>(counts);
        }
        Map<String, Object> hypePayload = new HashMap<>();
        hypePayload.put("tag", normalized);
        hypePayload.put("guest", guestHandle);
        hypePayload.put("counts", countsCopy);
        publisher.publishHypeEvent("HYPE_TRIGGERED", clubId, hypePayload);
        return countsCopy;
    }

    private void advanceInternal(ClubState state) {
        state.skipVoters.clear();
        state.dto.setSkipVotes(0);
        state.hypeVoters.clear();
        for (String key : ALLOWED_HYPE_TAGS) {
            state.dto.getHypeCounts().put(key, 0);
        }
        state.trackStartedNano = System.nanoTime();
        state.dto.setElapsedSec(0);

        List<TrackDTO> queue = state.dto.getQueue();
        if (!queue.isEmpty()) {
            TrackDTO next = queue.remove(0);
            state.trackVotes.remove(next.getId());
            state.dto.setCurrentTrack(next);
        } else {
            state.dto.setCurrentTrack(null);
        }
    }

    private void updateListenerMetrics(ClubState state) {
        int count = state.dto.getOnlineGuests().size();
        state.dto.setListenerCount(count);
        state.dto.setSkipThreshold(Math.max(1, Math.min(5, (count + 1) / 2)));
    }

    private void sortQueue(List<TrackDTO> queue) {
        queue.sort(Comparator.comparingInt(TrackDTO::getScore)
                .reversed()
                .thenComparingLong(TrackDTO::getAddedOrder));
    }

    private ClubState requireClub(String clubId) throws RemoteException {
        ClubState state = clubs.get(clubId);
        if (state == null) {
            throw new RemoteException("Club not found: " + clubId);
        }
        return state;
    }

    private TrackDTO copyTrack(TrackDTO src) {
        if (src == null) return null;
        TrackDTO copy = new TrackDTO(
                src.getId(),
                src.getTitle(),
                src.getArtist(),
                src.getAlbumArtUrl(),
                src.getPreviewUrl(),
                src.getDurationSec(),
                src.getSuggestedBy(),
                src.getScore()
        );
        copy.setSuggestedByColor(src.getSuggestedByColor());
        copy.setAddedOrder(src.getAddedOrder());
        copy.setUserVotes(src.getUserVotes() != null ? new HashMap<>(src.getUserVotes()) : new HashMap<>());
        return copy;
    }

    private ClubDTO snapshot(ClubState state) {
        ClubDTO src = state.dto;
        ClubDTO copy = new ClubDTO(src.getId(), src.getName(), src.getGenre(), src.getDescription(), src.getAccentColor());
        copy.setListenerCount(src.getListenerCount());
        List<GuestDTO> guestsCopy = new ArrayList<>();
        for (GuestDTO g : src.getOnlineGuests()) {
            guestsCopy.add(new GuestDTO(g.getHandle(), g.getColor()));
        }
        copy.setOnlineGuests(guestsCopy);
        TrackDTO currentCopy = copyTrack(src.getCurrentTrack());
        copy.setCurrentTrack(currentCopy);
        int elapsed = (currentCopy != null)
                ? (int) Math.max(0L, (System.nanoTime() - state.trackStartedNano) / 1_000_000_000L)
                : 0;
        copy.setElapsedSec(elapsed);
        copy.setSkipVotes(src.getSkipVotes());
        copy.setSkipThreshold(src.getSkipThreshold());
        List<TrackDTO> queueCopy = new ArrayList<>();
        for (TrackDTO t : src.getQueue()) {
            TrackDTO tCopy = copyTrack(t);
            Map<String, Integer> voters = state.trackVotes.get(t.getId());
            if (voters != null) {
                tCopy.setUserVotes(new HashMap<>(voters));
            }
            queueCopy.add(tCopy);
        }
        copy.setQueue(queueCopy);
        copy.setHypeCounts(new ConcurrentHashMap<>(src.getHypeCounts()));
        return copy;
    }
}