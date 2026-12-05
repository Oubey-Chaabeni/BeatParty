# Beat Party

**Drop in as a guest. Join a music club. Chat, suggest tracks, and vote on what plays next—live.**

Beat Party is a collaborative, real-time listening room web application built on a **distributed Java backend** and a **React interface**. There are no accounts or passwords: you pick a temporary guest handle and badge color, enter a live music club, and listen in sync with everyone else in the room.

---

## Features

- **Zero-Friction Guest Entry:** Pick a random handle and badge color in seconds—no sign-up or login required.
- **Live Club Lobby & Room Creation:** Browse active music rooms by genre, search rooms or currently playing songs (`Ctrl+K`), or launch your own themed club with a custom accent color.
- **Real Music Search & Synced Audio:** Search tracks via Apple's public iTunes Search API and listen to 30-second audio previews synchronized across every guest in the room.
- **Live Voting Priority Queue:** Boost or pass queued tracks with live approval bars and rank-swap animations. Highest net score plays next automatically (with deterministic FIFO tie-breaking).
- **Live Club Chat & Slash Commands:** Chat in real time or trigger backend commands directly from chat:
  - `/suggest <song>` — searches iTunes on the backend and queues the top match
  - `/skip` — casts a community vote to skip the current track (majority threshold)
  - `/vibe <fire|hype|chill|heart>` — sends a room reaction pulse
  - `/queue` — posts the top 3 queued tracks in chat
- **Session History & Hype Reactions:** Track per-song reactions (capped at 1 vote per guest per reaction) and 1-click re-queue recently played songs.

---

## How It Works Under the Hood (Plain-English Architecture)

Instead of putting everything into one monolithic program, Beat Party splits its workload across specialized backend containers that communicate over standard distributed Java technologies:

```text
  [ React Browsers ]
          |
          |  HTTP & WebSockets (via Nginx :5173)
          v
  [ Web Gateway (Javalin :8080) ]  <--- Translator between browsers and Java services
     |        ^         ^
     |        |         |
    RMI     JMS/JNDI   TCP Socket
     |        |         |
     v        |         v
[ RMI Server :1099 ]+  [ TCP Socket Server :9090 ]
(Clubs & Queue)        (Sync Clock, Chat & /commands)
     |
     +---> publishes events ---> [ ActiveMQ Broker :61616 ]
```

### 1. The Frontend & Reverse Proxy (`frontend/` — React + Vite + Tailwind + Nginx)
What you see and interact with in the browser. Inside Docker, **Nginx** serves the compiled React UI on port `5173` and forwards `/api/*` and `/ws/*` internally to the Web Gateway—so the entire distributed system works behind one single URL.

### 2. The Web Gateway (`web-gateway/` — Javalin)
Acts as the **bilingual translator** at the front door. Browsers only speak HTTP and WebSockets, not internal Java protocols like RMI or JMS. The Web Gateway converts browser requests into RMI calls, subscribes to ActiveMQ notifications, relays chat over a persistent TCP socket, and pushes real-time updates out to connected browsers via WebSockets.

### 3. The Brain: RMI Server (`rmi-server/` — Java RMI)
**What is Java RMI (Remote Method Invocation)?**
Normally, a Java program can only call methods inside its own process. RMI allows one Java server to call methods on a *completely separate Java server* over the network as if they were local.

**What it does in Beat Party:**
The RMI Server is the single source of truth for clubs, online guests, queue ordering, per-guest votes, skip thresholds, hype counters, and monotonic playback start times (`System.nanoTime()`). Both the Web Gateway and the Socket Server call remote methods on `ClubService` over port `1099` (exported on fixed port `1100`).

### 4. The Event Bus: ActiveMQ + JMS + JNDI (`activemq` Docker)
**What are JMS and ActiveMQ?**
When someone boosts a track or joins a room via RMI, every connected browser needs to know right away without polling every second.
- **JMS (Java Message Service)** is Java's standard publish/subscribe messaging API.
- **Apache ActiveMQ** is the message broker running in Docker (`:61616`) that delivers those events.
The RMI Server publishes state changes to JMS **Topics** (`beatparty.queue.events`, `beatparty.hype.events`), and the Web Gateway subscribes to push updates instantly to WebSocket rooms.

**What is JNDI (Java Naming and Directory Interface)?**
JNDI works like a directory/phonebook (`jndi.properties`). Instead of hardcoding broker classes inside Java code, both the RMI Server and Web Gateway use `InitialContext` to look up `ConnectionFactory` and Topic names cleanly.

### 5. The Heartbeat & Chat Line: TCP Socket Server (`socket-server/`)
**What is a TCP Socket?**
A socket is a persistent, two-way network stream between two programs.

**What it does in Beat Party:**
Using a bounded thread pool (`Executors.newFixedThreadPool(64)`) and a 1-second scheduled clock, the Socket Server:
1. Broadcasts live `SYNC_TICK` timestamps to keep browser `<audio>` players synchronized and calls RMI `advanceTrack` when a track reaches its duration.
2. Receives live chat frames over newline-delimited JSON, executes slash commands (`/suggest`, `/skip`, `/vibe`, `/queue`), and broadcasts messages to rooms.

---

## Project Structure

```text
beat-party/
├── common/             # Shared Serializable DTOs & ClubService RMI interface
├── rmi-server/         # Club & priority queue RMI server + JNDI/JMS publisher
├── socket-server/      # Multi-threaded TCP server for sync clock & slash-command chat
├── web-gateway/        # Javalin REST + WebSocket gateway + JNDI/JMS subscriber
├── frontend/           # React + Tailwind UI + Nginx reverse proxy
├── Dockerfile.backend  # Multi-stage Maven + JRE build for all 3 Java services
├── docker-compose.yml  # Full 5-container orchestration
└── pom.xml             # Root Maven multi-module configuration
```

---

## Quick Start (Recommended — Docker)

### Prerequisites
- **Docker** and **Docker Compose**

### Launch Everything in One Command
From the root `beat-party` folder:
```bash
docker compose up --build
```

Once the 5 containers (`activemq`, `rmi-server`, `socket-server`, `web-gateway`, `frontend`) are running:
- Open **`http://localhost:5173`** in two browser windows side-by-side to test live sync, voting, and chat.
- *(Optional)* Inspect ActiveMQ topics at **`http://localhost:8161/admin/topics.jsp`** (credentials: `admin` / `admin`).

### Optional: Share Externally With ngrok
Because Nginx exposes the entire stack behind port `5173`, you can share your local Docker stack over HTTPS with one tunnel:
```bash
ngrok http 5173
```

---

## Alternative: Local Development (Without Dockerizing Java/Node)

Prerequisites: **Java 17+**, **Maven 3.8+**, **Node.js 18+**, and **Docker** (for ActiveMQ only).

```bash
# 1. Start ActiveMQ
docker compose up -d activemq

# 2. Build & install shared Java modules locally
mvn clean install

# 3. Start each service in separate terminals
mvn -pl rmi-server exec:java
mvn -pl socket-server exec:java
mvn -pl web-gateway exec:java

# 4. Start Vite React dev server
cd frontend && npm install && npm run dev
```

---

## Port Reference

| Service | Technology | Port |
| :--- | :--- | :--- |
| Frontend + Proxy | React + Nginx (or Vite) | `5173` |
| Web Gateway | Javalin (HTTP + WebSocket) | `8080` |
| TCP Socket Server | Raw TCP `ServerSocket` | `9090` |
| RMI Server | Java RMI Registry / Export | `1099` / `1100` |
| ActiveMQ Broker | JMS / OpenWire | `61616` |
| ActiveMQ Console | HTTP Admin UI | `8161` |

---

## Team

- **Oubey Chaabeni (`@Oubey-Chaabeni`)** — Distributed Java backend (`common/`, `rmi-server/`, `socket-server/`, `web-gateway/`), JNDI/ActiveMQ event bus, Nginx reverse proxy, Docker orchestration, and ngrok setup
- **Aymen Mejdoub (`@aymen-mejdoub`)** — React frontend (`frontend/`), UI/UX components, backend fixes and edge-case hardening, PR reviews, and documentation