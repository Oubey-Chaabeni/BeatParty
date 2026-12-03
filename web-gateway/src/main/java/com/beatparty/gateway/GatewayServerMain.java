package com.beatparty.gateway;

import com.beatparty.common.dto.ClubDTO;
import com.beatparty.common.dto.GuestDTO;
import com.beatparty.common.dto.TrackDTO;
import com.beatparty.common.rmi.ClubService;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.javalin.Javalin;
import io.javalin.websocket.WsContext;

import java.rmi.RemoteException;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

public class GatewayServerMain {

    public static final int HTTP_PORT = 8080;

    private static final ObjectMapper mapper = new ObjectMapper();
    private static final Map<String, Map<String, WsContext>> roomSessions = new ConcurrentHashMap<>();
    private static final Map<String, SessionInfo> sessionOwners = new ConcurrentHashMap<>();
    private static final Map<String, WsContext> lobbySessions = new ConcurrentHashMap<>();

    private record SessionInfo(String clubId, String handle) {}

    public static void main(String[] args) {
        String rmiHost = System.getenv().getOrDefault("RMI_HOST", "localhost");
        int rmiPort = Integer.parseInt(System.getenv().getOrDefault("RMI_PORT", "1099"));
        String socketHost = System.getenv().getOrDefault("SOCKET_HOST", "localhost");
        int socketPort = Integer.parseInt(System.getenv().getOrDefault("SOCKET_PORT", "9090"));

        RmiGatewayClient rmiClient = new RmiGatewayClient(rmiHost, rmiPort);

        JmsEventSubscriber jmsSubscriber = new JmsEventSubscriber(GatewayServerMain::forwardEvent);
        jmsSubscriber.start();

        SocketGatewayClient socketClient = new SocketGatewayClient(socketHost, socketPort, GatewayServerMain::forwardEvent);
        socketClient.start();

        Javalin app = Javalin.create(config -> {
            config.bundledPlugins.enableCors(cors -> cors.addRule(rule -> rule.anyHost()));
        });

        app.exception(com.fasterxml.jackson.core.JsonProcessingException.class, (e, ctx) -> {
            ctx.status(400).json(Map.of("error", "Invalid JSON payload"));
        });

        app.exception(RemoteException.class, (e, ctx) -> {
            String msg = e.getMessage() != null ? e.getMessage() : "RMI error";
            boolean clientError = msg.contains("not found") || msg.contains("required")
                    || msg.contains("empty") || msg.contains("full")
                    || msg.contains("Unsupported") || msg.contains("must be");
            ctx.status(clientError ? 400 : 502).json(Map.of("error", msg));
        });

        app.exception(com.fasterxml.jackson.core.JsonProcessingException.class, (e, ctx) -> {
            ctx.status(400).json(Map.of("error", "Invalid JSON payload"));
        });

        app.exception(RemoteException.class, (e, ctx) -> {
            String msg = e.getMessage() != null ? e.getMessage() : "RMI error";
            boolean clientError = msg.contains("not found") || msg.contains("required")
                    || msg.contains("empty") || msg.contains("full")
                    || msg.contains("Unsupported") || msg.contains("must be");
            ctx.status(clientError ? 400 : 502).json(Map.of("error", msg));
        });

        app.exception(Exception.class, (e, ctx) -> {
            ctx.status(500).json(Map.of("error", e.getMessage() != null ? e.getMessage() : "Internal server error"));
        });

        // Health check
        app.get("/api/health", ctx -> ctx.json(Map.of("status", "ok")));

        // List all clubs
        app.get("/api/clubs", ctx -> ctx.json(withRmi(rmiClient, ClubService::listClubs)));

        // Get single club details
        app.get("/api/clubs/{id}", ctx -> {
            String id = ctx.pathParam("id");
            ctx.json(withRmi(rmiClient, rmi -> rmi.getClub(id)));
        });

        // Create a new club
        app.post("/api/clubs", ctx -> {
            JsonNode body = mapper.readTree(ctx.body());
            String name = body.path("name").asText("").trim();
            String genre = body.path("genre").asText("Electronic").trim();
            String description = body.path("description").asText("").trim();
            String accentColor = body.path("accentColor").asText("#6D5DF6").trim();

            if (name.isBlank()) {
                ctx.status(400).json(Map.of("error", "Club name is required"));
                return;
            }
            ClubDTO created = withRmi(rmiClient, rmi -> rmi.createClub(name, genre, description, accentColor));
            ctx.status(201).json(created);
        });

        // Join club as guest
        app.post("/api/clubs/{id}/join", ctx -> {
            GuestDTO guest = ctx.bodyAsClass(GuestDTO.class);
            if (guest.getHandle() == null || guest.getHandle().isBlank()) {
                ctx.status(400).json(Map.of("error", "Guest handle is required"));
                return;
            }
            String id = ctx.pathParam("id");
            ctx.json(withRmi(rmiClient, rmi -> rmi.joinClub(id, guest)));
        });

        // Leave club
        app.post("/api/clubs/{id}/leave", ctx -> {
            JsonNode body = mapper.readTree(ctx.body());
            String handle = body.path("handle").asText("");
            String id = ctx.pathParam("id");
            ctx.json(withRmi(rmiClient, rmi -> rmi.leaveClub(id, handle)));
        });

        // Suggest / add track to queue
        app.post("/api/clubs/{id}/queue", ctx -> {
            TrackDTO track = ctx.bodyAsClass(TrackDTO.class);
            if (track.getTitle() == null || track.getTitle().isBlank()) {
                ctx.status(400).json(Map.of("error", "Track title is required"));
                return;
            }
            String id = ctx.pathParam("id");
            ClubDTO updated = withRmi(rmiClient, rmi -> rmi.suggestTrack(id, track));
            String by = (track.getSuggestedBy() != null && !track.getSuggestedBy().isBlank())
                    ? track.getSuggestedBy()
                    : "Guest";
            String artist = (track.getArtist() != null && !track.getArtist().isBlank())
                    ? " - " + track.getArtist()
                    : "";
            socketClient.sendSystemChat(id, by + " queued \"" + track.getTitle() + artist + "\"");
            ctx.json(updated);
        });

        // Vote on queued track (+1 or -1)
        app.post("/api/clubs/{id}/vote", ctx -> {
            JsonNode body = mapper.readTree(ctx.body());
            String trackId = body.path("trackId").asText("");
            String guestHandle = body.path("guestHandle").asText("");
            int delta = body.path("delta").asInt(0);
            String id = ctx.pathParam("id");

            ctx.json(withRmi(rmiClient, rmi -> rmi.voteTrack(id, trackId, guestHandle, delta)));
        });

        // Vote to skip current track
        app.post("/api/clubs/{id}/skip", ctx -> {
            JsonNode body = mapper.readTree(ctx.body());
            String guestHandle = body.path("guestHandle").asText("");
            String id = ctx.pathParam("id");
            ctx.json(withRmi(rmiClient, rmi -> rmi.voteSkip(id, guestHandle)));
        });

        // Trigger hype reaction
        app.post("/api/clubs/{id}/hype", ctx -> {
            JsonNode body = mapper.readTree(ctx.body());
            String tag = body.path("tag").asText("hype");
            String guestHandle = body.path("guestHandle").asText("Guest");
            String id = ctx.pathParam("id");
            ctx.json(withRmi(rmiClient, rmi -> rmi.triggerHype(id, tag, guestHandle)));
        });

        // WebSocket for Lobby updates
        app.ws("/ws/lobby", ws -> {
            ws.onConnect(ctx -> lobbySessions.put(ctx.sessionId(), ctx));
            ws.onClose(ctx -> lobbySessions.remove(ctx.sessionId()));
            ws.onError(ctx -> lobbySessions.remove(ctx.sessionId()));
        });

        // WebSocket for Club Room (real-time ticks, queue updates, chat, hype)
        app.ws("/ws/clubs/{clubId}", ws -> {
            ws.onConnect(ctx -> {
                String clubId = ctx.pathParam("clubId");
                roomSessions.computeIfAbsent(clubId, k -> new ConcurrentHashMap<>()).put(ctx.sessionId(), ctx);
                String guestHandle = ctx.queryParam("handle");
                if (guestHandle != null && !guestHandle.isBlank()) {
                    sessionOwners.put(ctx.sessionId(), new SessionInfo(clubId, guestHandle));
                }
            });

            ws.onMessage(ctx -> {
                String clubId = ctx.pathParam("clubId");
                try {
                    JsonNode msg = mapper.readTree(ctx.message());
                    String sender = msg.path("sender").asText("Guest");
                    String senderColor = msg.path("senderColor").asText("#6D5DF6");
                    String content = msg.path("content").asText("");
                    if (!content.isBlank()) {
                        socketClient.sendChat(clubId, sender, senderColor, content);
                    }
                } catch (Exception e) {
                    System.err.println("[Gateway->WS] Invalid message: " + e.getMessage());
                }
            });

            ws.onClose(ctx -> cleanupWsSession(ctx, rmiClient));
            ws.onError(ctx -> cleanupWsSession(ctx, rmiClient));
        });

        Runtime.getRuntime().addShutdownHook(new Thread(() -> {
            jmsSubscriber.close();
            socketClient.stop();
            app.stop();
        }));

        app.start(HTTP_PORT);
        System.out.println("==========================================");
        System.out.println(" Beat Party Web Gateway running on :" + HTTP_PORT);
        System.out.println(" REST: /api/clubs | WS: /ws/clubs/{id}");
        System.out.println("==========================================");
    }

    @FunctionalInterface
    private interface RmiCall<T> {
        T execute(ClubService service) throws RemoteException;
    }

    private static <T> T withRmi(RmiGatewayClient rmiClient, RmiCall<T> call) throws RemoteException {
        try {
            return call.execute(rmiClient.getService());
        } catch (RemoteException firstFail) {
            rmiClient.invalidate();
            return call.execute(rmiClient.getService());
        }
    }

    private static void cleanupWsSession(WsContext ctx, RmiGatewayClient rmiClient) {
        String clubId = ctx.pathParam("clubId");
        Map<String, WsContext> map = roomSessions.get(clubId);
        if (map != null) {
            map.remove(ctx.sessionId());
        }
        SessionInfo owner = sessionOwners.remove(ctx.sessionId());
        if (owner != null && !sessionOwners.containsValue(owner)) {
            try {
                withRmi(rmiClient, rmi -> rmi.leaveClub(owner.clubId(), owner.handle()));
            } catch (Exception e) {
                System.err.println("[Gateway->WS] Failed to remove guest " + owner.handle() + ": " + e.getMessage());
            }
        }
    }

    private static void forwardEvent(String clubId, String jsonPayload) {
        if (clubId != null && !clubId.isBlank()) {
            Map<String, WsContext> sessions = roomSessions.get(clubId);
            if (sessions != null) {
                for (Map.Entry<String, WsContext> entry : sessions.entrySet()) {
                    try {
                        entry.getValue().send(jsonPayload);
                    } catch (Exception e) {
                        sessions.remove(entry.getKey());
                    }
                }
            }
        }
        if (!jsonPayload.contains("\"SYNC_TICK\"")) {
            for (Map.Entry<String, WsContext> entry : lobbySessions.entrySet()) {
                try {
                    entry.getValue().send(jsonPayload);
                } catch (Exception e) {
                    lobbySessions.remove(entry.getKey());
                }
            }
        }
    }
}
