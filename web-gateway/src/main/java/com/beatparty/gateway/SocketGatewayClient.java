package com.beatparty.gateway;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.io.OutputStreamWriter;
import java.io.PrintWriter;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;
import java.util.function.BiConsumer;

public class SocketGatewayClient {

    private final String host;
    private final int port;
    private final BiConsumer<String, String> eventForwarder;
    private final ObjectMapper mapper = new ObjectMapper();

    private volatile PrintWriter out;
    private volatile boolean running = true;

    public SocketGatewayClient(String host, int port, BiConsumer<String, String> eventForwarder) {
        this.host = host;
        this.port = port;
        this.eventForwarder = eventForwarder;
    }

    public void start() {
        Thread worker = new Thread(this::connectLoop, "gateway-tcp-client");
        worker.setDaemon(true);
        worker.start();
    }

    private void connectLoop() {
        while (running) {
            try (
                Socket socket = new Socket(host, port);
                BufferedReader in = new BufferedReader(new InputStreamReader(socket.getInputStream(), StandardCharsets.UTF_8));
                PrintWriter writer = new PrintWriter(new OutputStreamWriter(socket.getOutputStream(), StandardCharsets.UTF_8), true)
            ) {
                this.out = writer;
                System.out.println("[Gateway->TCP] Connected to Socket Server on " + host + ":" + port);

                writer.println("{\"type\":\"SUBSCRIBE_ALL\"}");

                String line;
                while (running && (line = in.readLine()) != null) {
                    if (!line.isBlank()) {
                        JsonNode root = mapper.readTree(line);
                        String clubId = root.path("clubId").asText("");
                        eventForwarder.accept(clubId, line);
                    }
                }
            } catch (Exception e) {
                this.out = null;
                System.err.println("[Gateway->TCP] Disconnected (" + e.getMessage() + "). Retrying in 3s...");
                try {
                    Thread.sleep(3000);
                } catch (InterruptedException ie) {
                    Thread.currentThread().interrupt();
                    break;
                }
            }
        }
    }

    public synchronized void sendChat(String clubId, String sender, String senderColor, String content) {
        if (out == null) {
            System.err.println("[Gateway->TCP] Cannot send chat: socket not connected.");
            return;
        }
        try {
            Map<String, Object> frame = new HashMap<>();
            frame.put("type", "CHAT");
            frame.put("clubId", clubId);
            frame.put("sender", sender);
            frame.put("senderColor", senderColor);
            frame.put("content", content);
            out.println(mapper.writeValueAsString(frame));
        } catch (Exception e) {
            System.err.println("[Gateway->TCP] Failed to serialize chat frame: " + e.getMessage());
        }
    }

    public synchronized void sendSystemChat(String clubId, String content) {
        if (out == null) {
            return;
        }
        try {
            Map<String, Object> frame = new HashMap<>();
            frame.put("type", "SYSTEM_CHAT");
            frame.put("clubId", clubId);
            frame.put("content", content);
            out.println(mapper.writeValueAsString(frame));
        } catch (Exception e) {
            System.err.println("[Gateway->TCP] Failed to send system chat: " + e.getMessage());
        }
    }

    public void stop() {
        running = false;
    }
}
