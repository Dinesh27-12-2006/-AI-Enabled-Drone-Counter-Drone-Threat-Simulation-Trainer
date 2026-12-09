/**
 * AEGIS Real-time Service (Node.js + WebSocket + Redis + MongoDB)
 *
 * - WebSocket server for live 3D drone telemetry & countermeasure engagement
 * - Redis Pub/Sub + list cache for ultra-fast alert dispatch (with in-memory fallback)
 * - MongoDB live telemetry persistence for drone speed, altitude, and 3D location (with in-memory fallback)
 */

const http = require("http");
const express = require("express");
const cors = require("cors");
const { WebSocketServer, WebSocket } = require("ws");
const Redis = require("ioredis");
const { MongoClient } = require("mongodb");

const PORT = Number(process.env.PORT || 4000);
const MONGO_URL = process.env.MONGO_URL || "mongodb://127.0.0.1:27017/aegis_live";
const REDIS_URL = process.env.REDIS_URL || "redis://127.0.0.1:6379";

const app = express();
app.use(cors());
app.use(express.json());

// ---------- Storage Backends (MongoDB + Redis with dev fallbacks) ----------
let mongoMode = "in-memory-fallback";
let telemetryCollection = null;
const memoryTelemetry = [];

let redisMode = "in-memory-fallback";
let redisPub = null;
let redisSub = null;
const memoryAlerts = [];

async function initDatabases() {
  // MongoDB initialization
  try {
    const client = new MongoClient(MONGO_URL, { serverSelectionTimeoutMS: 2000 });
    await client.connect();
    await client.db().command({ ping: 1 });
    telemetryCollection = client.db().collection("drone_telemetry");
    mongoMode = "mongodb";
    console.log("[MongoDB] Connected for live drone telemetry");
  } catch (err) {
    console.warn("[MongoDB] Unavailable locally, using in-memory ring buffer:", err.message);
  }

  // Redis initialization
  try {
    redisPub = new Redis(REDIS_URL, {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      connectTimeout: 2000,
      retryStrategy: () => null,
    });
    redisSub = new Redis(REDIS_URL, {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      connectTimeout: 2000,
      retryStrategy: () => null,
    });

    redisPub.on("error", () => {});
    redisSub.on("error", () => {});

    await redisPub.connect();
    await redisSub.connect();
    await redisSub.subscribe("aegis:alerts");
    redisSub.on("message", (_channel, message) => {
      try {
        const alert = JSON.parse(message);
        broadcast({ type: "ALERT", alert });
      } catch {
        // Ignore malformed pub/sub payload
      }
    });
    redisMode = "redis";
    console.log("[Redis] Connected for fast alert pub/sub");
  } catch (err) {
    redisPub = null;
    redisSub = null;
    console.warn("[Redis] Unavailable locally, using in-memory alert dispatch:", err.message);
  }
}

async function saveTelemetryBatch(drones) {
  if (!drones.length) return;
  const now = new Date().toISOString();
  const docs = drones.map((d) => ({
    droneId: d.id,
    speed: d.speed,
    altitude: d.location.y,
    location: d.location,
    distanceToBase: d.distanceToBase,
    threatLevel: d.threatLevel,
    timestamp: now,
  }));

  if (telemetryCollection) {
    try {
      await telemetryCollection.insertMany(docs);
      return;
    } catch {
      // Fallback gracefully if DB drops mid-run
    }
  }
  memoryTelemetry.unshift(...docs);
  if (memoryTelemetry.length > 200) memoryTelemetry.length = 200;
}

async function publishAlert(alert) {
  memoryAlerts.unshift(alert);
  if (memoryAlerts.length > 50) memoryAlerts.length = 50;

  if (redisPub && redisMode === "redis") {
    try {
      await redisPub.lpush("aegis:recent_alerts", JSON.stringify(alert));
      await redisPub.ltrim("aegis:recent_alerts", 0, 49);
      await redisPub.publish("aegis:alerts", JSON.stringify(alert));
      return;
    } catch {
      // Fall back to direct broadcast
    }
  }
  broadcast({ type: "ALERT", alert });
}

// ---------- Live 3D Simulation State ----------
const state = {
  running: false,
  scenario: "Border Swarm Intercept",
  score: 0,
  jammerHits: 0,
  laserHits: 0,
  missed: 0,
  maxMisses: 5,
  reactionTimesMs: [],
  drones: [],
  nextDroneSeq: 1,
};

function computeThreatLevel(drone) {
  if (drone.distanceToBase < 45 || drone.speed > 42 || !drone.hasId) return "High";
  if (drone.distanceToBase < 85 || drone.speed > 28) return "Medium";
  return "Normal";
}

function createDrone() {
  const angle = Math.random() * Math.PI * 2;
  const radius = 105 + Math.random() * 25;
  const x = Number((Math.cos(angle) * radius).toFixed(2));
  const z = Number((Math.sin(angle) * radius).toFixed(2));
  const y = Number((12 + Math.random() * 28).toFixed(2));
  const speed = Number((22 + Math.random() * 34).toFixed(1));
  const hasId = Math.random() < 0.25;
  const id = `UAV-${String(state.nextDroneSeq++).padStart(3, "0")}`;
  const distanceToBase = Number(Math.hypot(x, z).toFixed(1));

  const drone = {
    id,
    kind: speed > 42 ? "Fast Interceptor" : hasId ? "Recon Quad" : "Hostile Swarm",
    speed,
    hasId,
    location: { x, y, z },
    distanceToBase,
    spawnedAt: Date.now(),
    threatLevel: "Normal",
  };
  drone.threatLevel = computeThreatLevel(drone);
  return drone;
}

function buildSnapshot() {
  const avgReactionMs = state.reactionTimesMs.length
    ? Math.round(
        state.reactionTimesMs.reduce((acc, v) => acc + v, 0) / state.reactionTimesMs.length
      )
    : 0;

  return {
    type: "STATE",
    payload: {
      running: state.running,
      scenario: state.scenario,
      gameOver: state.missed >= state.maxMisses,
      score: state.score,
      jammerHits: state.jammerHits,
      laserHits: state.laserHits,
      missed: state.missed,
      maxMisses: state.maxMisses,
      avgReactionMs,
      activeDrones: state.drones,
      backends: {
        mongo: mongoMode,
        redis: redisMode,
      },
    },
  };
}

const server = http.createServer(app);
const wss = new WebSocketServer({ server });

function broadcast(messageObj) {
  const raw = JSON.stringify(messageObj);
  for (const client of wss.clients) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(raw);
    }
  }
}

function resetSimulation(scenario) {
  state.running = true;
  state.scenario = scenario || "Border Swarm Intercept";
  state.score = 0;
  state.jammerHits = 0;
  state.laserHits = 0;
  state.missed = 0;
  state.reactionTimesMs = [];
  state.drones = [createDrone(), createDrone(), createDrone()];
}

async function handleEngage(droneId, weapon) {
  const idx = state.drones.findIndex((d) => d.id === droneId);
  if (idx === -1) return;

  const [target] = state.drones.splice(idx, 1);
  const reactionMs = Date.now() - target.spawnedAt;
  state.reactionTimesMs.push(reactionMs);

  const normalizedWeapon = weapon === "LASER" ? "LASER" : "JAMMER";
  const points = normalizedWeapon === "LASER" ? 15 : 10;
  state.score += points;
  if (normalizedWeapon === "LASER") state.laserHits += 1;
  else state.jammerHits += 1;

  broadcast({
    type: "NEUTRALIZED",
    payload: {
      droneId: target.id,
      weapon: normalizedWeapon,
      points,
      reactionMs,
      location: target.location,
    },
  });

  await publishAlert({
    id: `ALT-${Date.now()}`,
    droneId: target.id,
    severity: "Normal",
    message: `${target.id} neutralized via ${normalizedWeapon} (+${points} pts, ${reactionMs} ms)`,
    timestamp: new Date().toISOString(),
  });
}

// Simulation tick loop (250ms)
let tickCounter = 0;
setInterval(async () => {
  if (!state.running || state.missed >= state.maxMisses) return;

  tickCounter += 1;

  // Spawn drones periodically up to 6 concurrent targets
  if (state.drones.length < 5 && tickCounter % 8 === 0) {
    const newDrone = createDrone();
    state.drones.push(newDrone);
    if (newDrone.threatLevel === "High") {
      await publishAlert({
        id: `ALT-${Date.now()}`,
        droneId: newDrone.id,
        severity: "High",
        message: `Unidentified ${newDrone.id} inbound at ${newDrone.speed} m/s (${newDrone.distanceToBase}m)`,
        timestamp: new Date().toISOString(),
      });
    }
  }

  const remaining = [];
  for (const drone of state.drones) {
    const dist = Math.hypot(drone.location.x, drone.location.z);
    if (dist <= 10) {
      state.missed += 1;
      await publishAlert({
        id: `ALT-${Date.now()}-${drone.id}`,
        droneId: drone.id,
        severity: "High",
        message: `BREACH: ${drone.id} reached AEGIS Base (${state.missed}/${state.maxMisses} misses)`,
        timestamp: new Date().toISOString(),
      });
      if (state.missed >= state.maxMisses) {
        state.running = false;
      }
      continue;
    }

    const step = (drone.speed / 25) * 0.6;
    const nx = drone.location.x / dist;
    const nz = drone.location.z / dist;
    drone.location.x = Number((drone.location.x - nx * step).toFixed(2));
    drone.location.z = Number((drone.location.z - nz * step).toFixed(2));
    drone.distanceToBase = Number(Math.hypot(drone.location.x, drone.location.z).toFixed(1));
    drone.threatLevel = computeThreatLevel(drone);
    remaining.push(drone);
  }
  state.drones = remaining;

  if (tickCounter % 4 === 0) {
    await saveTelemetryBatch(state.drones);
  }

  broadcast(buildSnapshot());
}, 250);

wss.on("connection", (ws) => {
  ws.send(JSON.stringify(buildSnapshot()));
  for (const alert of memoryAlerts.slice(0, 6).reverse()) {
    ws.send(JSON.stringify({ type: "ALERT", alert }));
  }

  ws.on("message", async (raw) => {
    try {
      const msg = JSON.parse(raw.toString());
      if (msg.type === "START_SIM") {
        resetSimulation(msg.scenario);
        broadcast(buildSnapshot());
      } else if (msg.type === "STOP_SIM") {
        state.running = false;
        broadcast(buildSnapshot());
      } else if (msg.type === "SPAWN_WAVE") {
        state.drones.push(createDrone(), createDrone());
        broadcast(buildSnapshot());
      } else if (msg.type === "DEPLOY_COUNTERMEASURE") {
        await handleEngage(msg.droneId, msg.weapon);
        broadcast(buildSnapshot());
      }
    } catch {
      // Ignore invalid client messages
    }
  });
});

// ---------- REST Endpoints ----------
app.get("/", (_req, res) => {
  res.json({
    service: "aegis-realtime-service",
    message: "WebSocket & API backend is running. Open http://localhost:3000 for the AEGIS 3D Dashboard.",
    endpoints: ["/health", "/api/telemetry", "/api/alerts"],
  });
});

app.get("/health", (_req, res) => {
  res.json({
    status: "ok",
    service: "realtime-service",
    mongo: mongoMode,
    redis: redisMode,
    connectedClients: wss.clients.size,
  });
});

app.get("/api/telemetry", async (_req, res) => {
  if (telemetryCollection) {
    try {
      const docs = await telemetryCollection
        .find({}, { projection: { _id: 0 } })
        .sort({ timestamp: -1 })
        .limit(40)
        .toArray();
      return res.json({ backend: "mongodb", telemetry: docs });
    } catch {
      // Fall through to memory
    }
  }
  return res.json({ backend: mongoMode, telemetry: memoryTelemetry.slice(0, 40) });
});

app.get("/api/alerts", async (_req, res) => {
  if (redisPub && redisMode === "redis") {
    try {
      const raw = await redisPub.lrange("aegis:recent_alerts", 0, 24);
      return res.json({
        backend: "redis",
        alerts: raw.map((item) => JSON.parse(item)),
      });
    } catch {
      // Fall through to memory
    }
  }
  return res.json({ backend: redisMode, alerts: memoryAlerts.slice(0, 25) });
});

initDatabases().finally(() => {
  server.listen(PORT, () => {
    console.log(`[AEGIS Realtime] WebSocket + HTTP listening on http://localhost:${PORT}`);
  });
});
