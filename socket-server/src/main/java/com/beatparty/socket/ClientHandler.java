package com.beatparty.socket;

import com.beatparty.common.dto.ChatMessageDTO;
import com.beatparty.common.dto.ClubDTO;
import com.beatparty.common.dto.TrackDTO;
import com.beatparty.common.rmi.ClubService;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.OutputStreamWriter;
import java.io.PrintWriter;
import java.net.Socket;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;

public class ClientHandler implements Runnable {

    private final Socket socket;
    private final SocketServerMain server;
    private final RmiClientHelper rmiHelper;
    private final ObjectMapper mapper = new ObjectMapper();
    private static final HttpClient HTTP_CLIENT = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(4))
            .build();

    private volatile PrintWriter out;
    private final Set<String> subscribedClubs = ConcurrentHashMap.newKeySet();
    private volatile boolean subscribeAll = false;

    public ClientHandler(Socket socket, SocketServerMain server, RmiClientHelper rmiHelper) {
        this.socket = socket;
        this.server = server;
        this.rmiHelper = rmiHelper;
    }

    @Override
    public void run() {
        String remoteAddr = socket.getRemoteSocketAddress().toString();
        System.out.println("[TCP] Client connected: " + remoteAddr);
        try (
                BufferedReader in = new BufferedReader(new InputStreamReader(socket.getInputStream(), StandardCharsets.UTF_8));
                PrintWriter writer = new PrintWriter(new OutputStreamWriter(socket.getOutputStream(), StandardCharsets.UTF_8), true)
        ) {
            this.out = writer;
            String line;
            while ((line = in.readLine()) != null) {
                if (line.length() > 8192) {
                    System.err.println("[TCP] Dropped oversized frame from " + remoteAddr);
                    continue;
                }
                if (!line.isBlank()) {
                    handleFrame(line);
                }
            }
        } catch (IOException e) {
            System.out.println("[TCP] Client disconnected (" + remoteAddr + "): " + e.getMessage());
        } finally {
            server.removeClient(this);
            try {
                socket.close();
            } catch (IOException ignored) {}
        }
    }

    private void handleFrame(String jsonLine) {
        try {
            JsonNode node = mapper.readTree(jsonLine);
            String type = node.path("type").asText("");

            switch (type) {
                case "SUBSCRIBE_ALL" -> {
                    this.subscribeAll = true;
                    System.out.println("[TCP] Client subscribed to all club broadcasts.");
                }
                case "JOIN_CLUB" -> {
                    String clubId = node.path("clubId").asText("");
                    if (!clubId.isBlank()) {
                        subscribedClubs.add(clubId);
                    }
                }
                case "CHAT" -> handleChat(node);
                case "SYSTEM_CHAT" -> {
                    String clubId = node.path("clubId").asText("");
                    String content = node.path("content").asText("");
                    if (!clubId.isBlank() && !content.isBlank()) {
                        sendSystemChat(clubId, content);
                    }
                }
                default -> System.err.println("[TCP] Unknown frame type: " + type);
            }
        } catch (Exception e) {
            System.err.println("[TCP] Failed to parse frame: " + e.getMessage());
        }
    }

    private void handleChat(JsonNode node) {
        String clubId = node.path("clubId").asText("");
        String sender = node.path("sender").asText("Guest");
        String senderColor = node.path("senderColor").asText("#6D5DF6");
        String content = node.path("content").asText("").trim();

        if (clubId.isBlank() || content.isBlank()) {
            return;
        }

        if (content.startsWith("/")) {
            handleSlashCommand(clubId, sender, senderColor, content);
            return;
        }

        ChatMessageDTO msg = new ChatMessageDTO(
                UUID.randomUUID().toString().substring(0, 8),
                clubId,
                sender,
                senderColor,
                content,
                "CHAT",
                null,
                System.currentTimeMillis()
        );
        server.broadcastEvent("CHAT_MESSAGE", clubId, msg);
    }

    private void handleSlashCommand(String clubId, String sender, String senderColor, String content) {
        String[] parts = content.split("\\s+", 2);
        String cmd = parts[0].toLowerCase();
        String arg = parts.length > 1 ? parts[1].trim() : "";

        ClubService rmi = rmiHelper.getService();

        switch (cmd) {
            case "/skip" -> {
                if (rmi == null) {
                    sendSystemChat(clubId, "RMI service unavailable. Cannot register skip vote.");
                    return;
                }
                try {
                    String previousTrackId = rmi.getClub(clubId).getCurrentTrack() != null
                            ? rmi.getClub(clubId).getCurrentTrack().getId()
                            : null;
                    ClubDTO updated = rmi.voteSkip(clubId, sender);
                    String newTrackId = updated.getCurrentTrack() != null
                            ? updated.getCurrentTrack().getId()
                            : null;

                    if (previousTrackId != null && !previousTrackId.equals(newTrackId)) {
                        sendSystemChat(clubId, "@" + sender + " triggered the final skip vote. Advancing track.");
                    } else {
                        sendSystemChat(clubId, "@" + sender + " voted to skip ("
                                + updated.getSkipVotes() + "/" + updated.getSkipThreshold() + ")");
                    }
                } catch (Exception e) {
                    rmiHelper.invalidate();
                    sendSystemChat(clubId, "Failed to vote skip: " + e.getMessage());
                }
            }
            case "/vibe" -> {
                String tag = arg.isBlank() ? "hype" : arg.toLowerCase();
                if (!tag.equals("fire") && !tag.equals("hype") && !tag.equals("chill") && !tag.equals("heart")) {
                    tag = "hype";
                }
                if (rmi != null) {
                    try {
                        rmi.triggerHype(clubId, tag, sender);
                    } catch (Exception e) {
                        rmiHelper.invalidate();
                    }
                }
                ChatMessageDTO vibeMsg = new ChatMessageDTO(
                        UUID.randomUUID().toString().substring(0, 8),
                        clubId,
                        sender,
                        senderColor,
                        "@" + sender + " sent a " + tag + " pulse",
                        "VIBE",
                        tag,
                        System.currentTimeMillis()
                );
                server.broadcastEvent("CHAT_MESSAGE", clubId, vibeMsg);
            }
            case "/queue" -> {
                if (rmi == null) {
                    sendSystemChat(clubId, "RMI service unavailable.");
                    return;
                }
                try {
                    ClubDTO club = rmi.getClub(clubId);
                    List<TrackDTO> q = club.getQueue();
                    if (q.isEmpty()) {
                        sendSystemChat(clubId, "The queue is currently empty. Search a song to add one.");
                    } else {
                        StringBuilder sb = new StringBuilder("Top queued tracks: ");
                        int limit = Math.min(3, q.size());
                        for (int i = 0; i < limit; i++) {
                            TrackDTO t = q.get(i);
                            sb.append("#").append(i + 1).append(" ")
                                    .append(t.getTitle()).append(" (").append(t.getScore()).append(")");
                            if (i < limit - 1) sb.append(" | ");
                        }
                        sendSystemChat(clubId, sb.toString());
                    }
                } catch (Exception e) {
                    rmiHelper.invalidate();
                    sendSystemChat(clubId, "Could not fetch queue.");
                }
            }
            case "/suggest" -> {
                if (arg.isBlank()) {
                    sendSystemChat(clubId, "Usage: /suggest <song name>");
                    return;
                }
                CompletableFuture.runAsync(() -> resolveAndQueueTrack(clubId, sender, senderColor, arg));
            }
            default -> sendSystemChat(clubId, "Unknown command '" + cmd + "'. Available: /suggest, /skip, /vibe <fire|hype|chill|heart>, /queue");
        }
    }

    private void resolveAndQueueTrack(String clubId, String sender, String senderColor, String query) {
        ClubService rmi = rmiHelper.getService();
        if (rmi == null) {
            sendSystemChat(clubId, "RMI service unavailable. Cannot suggest track right now.");
            return;
        }
        try {
            String encoded = URLEncoder.encode(query, StandardCharsets.UTF_8);
            HttpRequest req = HttpRequest.newBuilder()
                    .uri(URI.create("https://itunes.apple.com/search?term=" + encoded + "&entity=song&limit=1"))
                    .timeout(Duration.ofSeconds(5))
                    .GET()
                    .build();

            HttpResponse<String> resp = HTTP_CLIENT.send(req, HttpResponse.BodyHandlers.ofString());
            if (resp.statusCode() != 200) {
                sendSystemChat(clubId, "Music search failed (HTTP " + resp.statusCode() + ").");
                return;
            }
            JsonNode results = mapper.readTree(resp.body()).path("results");
            if (!results.isArray() || results.isEmpty()) {
                sendSystemChat(clubId, "No song match found for \"" + query + "\".");
                return;
            }

            JsonNode top = results.get(0);
            String title = top.path("trackName").asText("Unknown Track");
            String artist = top.path("artistName").asText("Unknown Artist");
            String art = top.path("artworkUrl100").asText("").replace("100x100bb", "400x400bb");
            String preview = top.path("previewUrl").asText("");

            TrackDTO track = new TrackDTO(null, title, artist, art, preview, 30, sender, 1);
            track.setSuggestedByColor(senderColor);
            rmi.suggestTrack(clubId, track);
            sendSystemChat(clubId, "@" + sender + " queued \"" + title + " - " + artist + "\"");
        } catch (Exception e) {
            rmiHelper.invalidate();
            sendSystemChat(clubId, "Could not suggest \"" + query + "\": " + e.getMessage());
        }
    }

    private void sendSystemChat(String clubId, String text) {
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
        server.broadcastEvent("CHAT_MESSAGE", clubId, sys);
    }

    public boolean wantsClub(String clubId) {
        return subscribeAll || subscribedClubs.contains(clubId);
    }

    public synchronized void sendLine(String jsonLine) {
        if (out != null) {
            out.println(jsonLine);
        }
    }
}