"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Activity, Database, LogOut, RadioTower, ShieldCheck, User, Wifi, WifiOff } from "lucide-react";
import { BorderMap3D } from "@/components/BorderMap3D";
import { ScoreCard } from "@/components/ScoreCard";
import { AlertFeed } from "@/components/AlertFeed";
import { AiInspector } from "@/components/AiInspector";
import type {
  AlertItem,
  AuthUser,
  BeamEffect,
  Drone,
  SimulationState,
  TrainingScoreRecord,
  WeaponType,
} from "@/types/aegis";

const WS_URL = process.env.NEXT_PUBLIC_WS_URL || "ws://localhost:4000";
const AI_API_URL = process.env.NEXT_PUBLIC_AI_API || "http://localhost:8000";

const INITIAL_SIM: SimulationState = {
  running: false,
  scenario: "Border Swarm Intercept",
  gameOver: false,
  score: 0,
  jammerHits: 0,
  laserHits: 0,
  missed: 0,
  maxMisses: 5,
  avgReactionMs: 0,
  activeDrones: [],
  backends: {
    mongo: "checking",
    redis: "checking",
  },
};

function makeLocalDrone(seq: number): Drone {
  const angle = Math.random() * Math.PI * 2;
  const radius = 105 + Math.random() * 20;
  const x = Number((Math.cos(angle) * radius).toFixed(2));
  const z = Number((Math.sin(angle) * radius).toFixed(2));
  const y = Number((14 + Math.random() * 24).toFixed(2));
  const speed = Number((24 + Math.random() * 32).toFixed(1));
  const distanceToBase = Number(Math.hypot(x, z).toFixed(1));
  return {
    id: `UAV-${String(seq).padStart(3, "0")}`,
    kind: speed > 42 ? "Fast Interceptor" : "Hostile Swarm",
    speed,
    hasId: false,
    location: { x, y, z },
    distanceToBase,
    threatLevel: distanceToBase < 45 || speed > 42 ? "High" : "Medium",
  };
}

export default function DashboardPage() {
  const router = useRouter();
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [authChecked, setAuthChecked] = useState(false);

  const [sim, setSim] = useState<SimulationState>(INITIAL_SIM);
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [beams, setBeams] = useState<BeamEffect[]>([]);
  const [selectedWeapon, setSelectedWeapon] = useState<WeaponType>("LASER");
  const [wsConnected, setWsConnected] = useState(false);

  const [savedScores, setSavedScores] = useState<TrainingScoreRecord[]>([]);
  const [dbBackend, setDbBackend] = useState("offline-preview");
  const [aiStatus, setAiStatus] = useState("checking");
  const [savingScore, setSavingScore] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const simRef = useRef<SimulationState>(INITIAL_SIM);
  const localSeqRef = useRef(1);
  const localSpawnedAtRef = useRef<Record<string, number>>({});
  const localReactionRef = useRef<number[]>([]);

  simRef.current = sim;

  useEffect(() => {
    try {
      const raw = localStorage.getItem("aegis_auth");
      if (!raw) {
        router.replace("/login");
        return;
      }
      const parsed = JSON.parse(raw) as AuthUser;
      if (!parsed?.username) {
        router.replace("/login");
        return;
      }
      setAuthUser(parsed);
      setAuthChecked(true);
    } catch {
      router.replace("/login");
    }
  }, [router]);

  const loadScores = useCallback(async (user: AuthUser) => {
    try {
      const params = new URLSearchParams({
        username: user.username,
        role: user.role,
      });
      const [healthRes, scoresRes] = await Promise.all([
        fetch(`${AI_API_URL}/health`),
        fetch(`${AI_API_URL}/api/scores?${params.toString()}`),
      ]);
      if (healthRes.ok) {
        const h = await healthRes.json();
        setAiStatus(`${h.yolo_mode} • ${h.db_backend}`);
      }
      if (scoresRes.ok) {
        const data = await scoresRes.json();
        setDbBackend(data.db_backend || "postgresql");
        setSavedScores(data.scores || []);
      }
    } catch {
      setAiStatus("offline-preview");
      setDbBackend("offline-preview");
    }
  }, []);

  useEffect(() => {
    if (authUser) {
      loadScores(authUser);
    }
  }, [authUser, loadScores]);

  // Connect to Node.js WebSocket server once authenticated
  useEffect(() => {
    if (!authUser) return;
    let closed = false;
    let ws: WebSocket | null = null;

    try {
      ws = new WebSocket(WS_URL);
      wsRef.current = ws;

      ws.onopen = () => {
        if (!closed) setWsConnected(true);
      };

      ws.onclose = () => {
        if (!closed) setWsConnected(false);
      };

      ws.onerror = () => {
        if (!closed) setWsConnected(false);
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === "STATE") {
            setSim(msg.payload);
          } else if (msg.type === "ALERT") {
            setAlerts((prev) => [msg.alert, ...prev].slice(0, 25));
          } else if (msg.type === "NEUTRALIZED") {
            setBeams((prev) => [
              ...prev.filter((b) => Date.now() - b.createdAt < 600),
              {
                id: `${msg.payload.droneId}-${Date.now()}`,
                weapon: msg.payload.weapon,
                target: msg.payload.location,
                createdAt: Date.now(),
              },
            ]);
          }
        } catch {
          // Ignore malformed WS message
        }
      };
    } catch {
      setWsConnected(false);
    }

    return () => {
      closed = true;
      ws?.close();
    };
  }, [authUser]);

  // Local 3D simulation fallback loop when Node.js WebSocket server is offline
  useEffect(() => {
    if (wsConnected || !sim.running || sim.gameOver) return;

    const interval = setInterval(() => {
      const prev = simRef.current;
      if (!prev.running || prev.gameOver) return;

      let missedAdded = 0;
      const nextDrones: Drone[] = [];
      const newAlerts: AlertItem[] = [];

      for (const d of prev.activeDrones) {
        const dist = Math.hypot(d.location.x, d.location.z);
        if (dist <= 10) {
          missedAdded += 1;
          newAlerts.push({
            id: `LOCAL-${Date.now()}-${d.id}`,
            droneId: d.id,
            severity: "High",
            message: `BREACH: ${d.id} reached AEGIS Base`,
            timestamp: new Date().toISOString(),
          });
          continue;
        }
        const step = (d.speed / 25) * 0.6;
        const nx = d.location.x / dist;
        const nz = d.location.z / dist;
        const x = Number((d.location.x - nx * step).toFixed(2));
        const z = Number((d.location.z - nz * step).toFixed(2));
        const distanceToBase = Number(Math.hypot(x, z).toFixed(1));
        nextDrones.push({
          ...d,
          location: { ...d.location, x, z },
          distanceToBase,
          threatLevel: distanceToBase < 45 || d.speed > 42 ? "High" : "Medium",
        });
      }

      if (nextDrones.length < 4 && Math.random() < 0.18) {
        const d = makeLocalDrone(localSeqRef.current++);
        localSpawnedAtRef.current[d.id] = Date.now();
        nextDrones.push(d);
      }

      if (newAlerts.length > 0) {
        setAlerts((a) => [...newAlerts, ...a].slice(0, 25));
      }

      const totalMissed = prev.missed + missedAdded;
      const breached = totalMissed >= prev.maxMisses;
      setSim({
        ...prev,
        missed: totalMissed,
        gameOver: breached,
        running: breached ? false : prev.running,
        activeDrones: nextDrones,
      });
    }, 250);

    return () => clearInterval(interval);
  }, [wsConnected, sim.running, sim.gameOver]);

  const sendWs = (payload: object) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload));
      return true;
    }
    return false;
  };

  const handleStart = () => {
    if (sendWs({ type: "START_SIM", scenario: "Border Swarm Intercept" })) return;
    localReactionRef.current = [];
    const initial = [
      makeLocalDrone(localSeqRef.current++),
      makeLocalDrone(localSeqRef.current++),
      makeLocalDrone(localSeqRef.current++),
    ];
    for (const d of initial) localSpawnedAtRef.current[d.id] = Date.now();
    setSim({
      ...INITIAL_SIM,
      running: true,
      activeDrones: initial,
      backends: { mongo: "browser-demo", redis: "browser-demo" },
    });
  };

  const handleStop = () => {
    if (sendWs({ type: "STOP_SIM" })) return;
    setSim((prev) => ({ ...prev, running: false }));
  };

  const handleSpawnWave = () => {
    if (sendWs({ type: "SPAWN_WAVE" })) return;
    const d1 = makeLocalDrone(localSeqRef.current++);
    const d2 = makeLocalDrone(localSeqRef.current++);
    localSpawnedAtRef.current[d1.id] = Date.now();
    localSpawnedAtRef.current[d2.id] = Date.now();
    setSim((prev) => ({ ...prev, activeDrones: [...prev.activeDrones, d1, d2] }));
  };

  const handleEngageDrone = (droneId: string, weapon: WeaponType) => {
    if (sendWs({ type: "DEPLOY_COUNTERMEASURE", droneId, weapon })) return;

    const prev = simRef.current;
    const target = prev.activeDrones.find((d) => d.id === droneId);
    if (!target) return;

    const spawned = localSpawnedAtRef.current[droneId] || Date.now() - 800;
    const reactionMs = Date.now() - spawned;
    localReactionRef.current.push(reactionMs);
    const avgReactionMs = Math.round(
      localReactionRef.current.reduce((a, b) => a + b, 0) /
        localReactionRef.current.length
    );
    const points = weapon === "LASER" ? 15 : 10;

    setBeams((b) => [
      ...b.filter((item) => Date.now() - item.createdAt < 600),
      {
        id: `${droneId}-${Date.now()}`,
        weapon,
        target: target.location,
        createdAt: Date.now(),
      },
    ]);

    const hitAlert: AlertItem = {
      id: `ALT-${Date.now()}-${droneId}`,
      droneId,
      severity: "Normal",
      message: `${droneId} neutralized via ${weapon} (+${points} pts, ${reactionMs} ms)`,
      timestamp: new Date().toISOString(),
    };
    setAlerts((a) => [hitAlert, ...a].slice(0, 25));

    setSim({
      ...prev,
      score: prev.score + points,
      jammerHits: prev.jammerHits + (weapon === "JAMMER" ? 1 : 0),
      laserHits: prev.laserHits + (weapon === "LASER" ? 1 : 0),
      avgReactionMs,
      activeDrones: prev.activeDrones.filter((d) => d.id !== droneId),
    });
  };

  const handleSaveScore = async () => {
    if (!authUser) return;
    setSavingScore(true);
    const totalHits = sim.jammerHits + sim.laserHits;
    const accuracy =
      totalHits + sim.missed > 0
        ? Math.round((totalHits / (totalHits + sim.missed)) * 100)
        : 100;

    try {
      const res = await fetch(`${AI_API_URL}/api/scores`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: authUser.username,
          mission_score: sim.score,
          jammer_hits: sim.jammerHits,
          laser_hits: sim.laserHits,
          missed_drones: sim.missed,
          avg_reaction_ms: sim.avgReactionMs,
          quiz_accuracy: accuracy,
          outcome: sim.gameOver ? "Base Breached" : "Base Defended",
        }),
      });
      if (res.ok) {
        await loadScores(authUser);
      }
    } catch {
      // Optimistic local leaderboard append when FastAPI is offline
      setSavedScores((prev) => [
        {
          id: Date.now(),
          username: authUser.username,
          mission_score: sim.score,
          jammer_hits: sim.jammerHits,
          laser_hits: sim.laserHits,
          missed_drones: sim.missed,
          avg_reaction_ms: sim.avgReactionMs,
          quiz_accuracy: accuracy,
          outcome: sim.gameOver ? "Base Breached" : "Base Defended",
          created_at: new Date().toISOString(),
        },
        ...prev,
      ]);
    } finally {
      setSavingScore(false);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem("aegis_auth");
    router.replace("/login");
  };

  if (!authChecked || !authUser) {
    return (
      <main className="flex min-h-screen items-center justify-center text-xs text-slate-400">
        Verifying AEGIS session...
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
      {/* Top Command Header */}
      <header className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-tactical-border bg-tactical-panel/90 px-5 py-4 shadow-xl backdrop-blur">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-cyan-500/40 bg-cyan-500/15 text-cyan-300">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-xl font-extrabold tracking-tight text-white">
              AEGIS Command Center
            </h1>
            <p className="text-xs text-slate-400">
              Next.js + Three.js 3D Border Map • FastAPI YOLOv8 • Node.js WebSocket • PostgreSQL / MongoDB / Redis
            </p>
          </div>
        </div>

        {/* Service Status Pills */}
        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-semibold ${
              wsConnected
                ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                : "border-amber-500/40 bg-amber-500/15 text-amber-300"
            }`}
          >
            {wsConnected ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
            WS: {wsConnected ? "Live (Node.js)" : "Local Demo Mode"}
          </span>
          <span className="inline-flex items-center gap-1 rounded-full border border-slate-700 bg-slate-900 px-2.5 py-1 text-slate-300">
            <RadioTower className="h-3.5 w-3.5 text-cyan-400" />
            Mongo: {sim.backends.mongo}
          </span>
          <span className="inline-flex items-center gap-1 rounded-full border border-slate-700 bg-slate-900 px-2.5 py-1 text-slate-300">
            <Activity className="h-3.5 w-3.5 text-rose-400" />
            Redis: {sim.backends.redis}
          </span>
          <span className="inline-flex items-center gap-1 rounded-full border border-slate-700 bg-slate-900 px-2.5 py-1 text-slate-300">
            <Database className="h-3.5 w-3.5 text-emerald-400" />
            AI/DB: {aiStatus}
          </span>
          <span className="inline-flex items-center gap-1 rounded-full border border-cyan-500/40 bg-cyan-500/10 px-2.5 py-1 font-semibold text-cyan-200">
            <User className="h-3.5 w-3.5 text-cyan-400" />
            {authUser.username} ({authUser.role})
          </span>
          <button
            onClick={handleLogout}
            className="inline-flex items-center gap-1 rounded-full border border-rose-500/40 bg-rose-500/15 px-2.5 py-1 font-semibold text-rose-200 transition hover:bg-rose-500/25"
          >
            <LogOut className="h-3.5 w-3.5" />
            Logout
          </button>
        </div>
      </header>

      {/* Main Grid: 3D Border Map + Score Card + Alerts/AI */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-7">
          <BorderMap3D
            drones={sim.activeDrones}
            running={sim.running}
            gameOver={sim.gameOver}
            selectedWeapon={selectedWeapon}
            beams={beams}
            onSelectWeapon={setSelectedWeapon}
            onStart={handleStart}
            onStop={handleStop}
            onSpawnWave={handleSpawnWave}
            onEngageDrone={handleEngageDrone}
          />
        </div>

        <div className="space-y-6 lg:col-span-5">
          <ScoreCard
            sim={sim}
            savedScores={savedScores}
            saving={savingScore}
            dbBackend={dbBackend}
            onSaveScore={handleSaveScore}
          />
          <AlertFeed alerts={alerts} redisBackend={sim.backends.redis} />
          <AiInspector aiApiUrl={AI_API_URL} aiStatus={aiStatus} />
        </div>
      </div>
    </main>
  );
}
