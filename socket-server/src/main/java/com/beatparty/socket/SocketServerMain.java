package com.beatparty.socket;

import com.beatparty.common.dto.ChatMessageDTO;
import com.beatparty.common.dto.ClubDTO;
import com.beatparty.common.dto.PlaybackStateDTO;
import com.beatparty.common.dto.TrackDTO;
import com.beatparty.common.rmi.ClubService;
import com.fasterxml.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.net.ServerSocket;
import java.net.Socket;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;

public class SocketServerMain {

    public static final int SOCKET_PORT = 9090;

    private final Set<ClientHandler> clients = ConcurrentHashMap.newKeySet();
    private final Map<String, Long> clubTrackStartMs = new ConcurrentHashMap<>();
    private final Map<String, String> clubLastTrackId = new ConcurrentHashMap<>();
    private final ObjectMapper mapper = new ObjectMapper();
    private final RmiClientHelper rmiHelper;

    public SocketServerMain() {
        String rmiHost = System.getenv().getOrDefault("RMI_HOST", "localhost");
        int rmiPort = Integer.parseInt(System.getenv().getOrDefault("RMI_PORT", "1099"));
        this.rmiHelper = new RmiClientHelper(rmiHost, rmiPort);
    }

    public static void main(String[] args) {
        new SocketServerMain().start();
    }

    public void start() {
        ExecutorService clientPool = Executors.newFixedThreadPool(64);
        ScheduledExecutorService syncClock = Executors.newSingleThreadScheduledExecutor();

        syncClock.scheduleAtFixedRate(this::tickAllClubs, 1, 1, TimeUnit.SECONDS);

        System.out.println("==========================================");
        System.out.println(" Beat Party TCP Socket Server on :" + SOCKET_PORT);
        System.out.println(" Playback Sync Clock: 1000ms interval");
        System.out.println("==========================================");

        try (ServerSocket serverSocket = new ServerSocket(SOCKET_PORT)) {
            while (!Thread.currentThread().isInterrupted()) {
                Socket clientSocket = serverSocket.accept();
                ClientHandler handler = new ClientHandler(clientSocket, this, rmiHelper);
                clients.add(handler);
                clientPool.submit(handler);
            }
        } catch (IOException e) {
            System.err.println("[TCP] Server error: " + e.getMessage());
            System.exit(1);
        } finally {
            syncClock.shutdownNow();
            clientPool.shutdownNow();
        }
    }

    private void tickAllClubs() {
        ClubService rmi = rmiHelper.getService();
        if (rmi == null) {
            return;
        }
        try {
            List<ClubDTO> clubs = rmi.listClubs();
            for (ClubDTO club : clubs) {
                String clubId = club.getId();
                TrackDTO track = club.getCurrentTrack();

                if (track == null) {
                    clubTrackStartMs.remove(clubId);
                    clubLastTrackId.remove(clubId);
                    continue;
                }

                long now = System.currentTimeMillis();
                String prevTrackId = clubLastTrackId.get(clubId);
                int elapsed;
                if (!track.getId().equals(prevTrackId)) {
                    clubLastTrackId.put(clubId, track.getId());
                    clubTrackStartMs.put(clubId, now);
                    elapsed = 0;
                } else {
                    long startMs = clubTrackStartMs.computeIfAbsent(clubId, k -> now);
                    elapsed = (int) Math.max(0L, (now - startMs) / 1000L);
                }

                if (elapsed >= track.getDurationSec()) {
                    PlaybackStateDTO nextState = rmi.advanceTrack(clubId);
                    clubTrackStartMs.put(clubId, now);
                    if (nextState.getCurrentTrack() != null) {
                        clubLastTrackId.put(clubId, nextState.getCurrentTrack().getId());
                        broadcastSystemMessage(clubId, "Now playing: "
                                + nextState.getCurrentTrack().getTitle()
                                + " - " + nextState.getCurrentTrack().getArtist());
                    } else {
                        clubLastTrackId.remove(clubId);
                        clubTrackStartMs.remove(clubId);
                        broadcastSystemMessage(clubId, "Queue finished. Suggest a song to keep the party going.");
                    }
                    broadcastEvent("SYNC_TICK", clubId, nextState);
                } else {
                    PlaybackStateDTO tick = new PlaybackStateDTO(
                            clubId,
                            track,
                            elapsed,
                            true,
                            club.getSkipVotes(),
                            club.getSkipThreshold()
                    );
                    broadcastEvent("SYNC_TICK", clubId, tick);
                }
            }
        } catch (Exception e) {
            System.err.println("[SyncClock] RMI tick error: " + e.getMessage());
            rmiHelper.invalidate();
        }
    }

    public void resetClubTimer(String clubId) {
        clubTrackStartMs.put(clubId, System.currentTimeMillis());
    }

    public void broadcastSystemMessage(String clubId, String text) {
        ChatMessageDTO sys = new ChatMessageDTO(
                UUID.randomUUID().toString().substring(0, 8),
                clubId,
                "SYSTEM",
                "#6D5DF6",
                text,
                "SYSTEM",
                null,
                System.currentTimeMillis()
        );
        broadcastEvent("CHAT_MESSAGE", clubId, sys);
    }

    public void broadcastEvent(String eventType, String clubId, Object payload) {
        try {
            Map<String, Object> frame = new HashMap<>();
            frame.put("eventType", eventType);
            frame.put("clubId", clubId);
            frame.put("payload", payload);
            frame.put("timestamp", System.currentTimeMillis());

            String json = mapper.writeValueAsString(frame);
            for (ClientHandler client : clients) {
                if (client.wantsClub(clubId)) {
                    client.sendLine(json);
                }
            }
        } catch (Exception e) {
            System.err.println("[TCP] Broadcast serialization failed: " + e.getMessage());
        }
    }

    public void removeClient(ClientHandler handler) {
        clients.remove(handler);
    }
}
