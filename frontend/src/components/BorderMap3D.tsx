"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";
import { Crosshair, Play, Plus, Radio, Square } from "lucide-react";
import type { BeamEffect, Drone, ThreatLevel, WeaponType } from "@/types/aegis";

interface BorderMap3DProps {
  drones: Drone[];
  running: boolean;
  gameOver: boolean;
  selectedWeapon: WeaponType;
  beams: BeamEffect[];
  onSelectWeapon: (w: WeaponType) => void;
  onStart: () => void;
  onStop: () => void;
  onSpawnWave: () => void;
  onEngageDrone: (droneId: string, weapon: WeaponType) => void;
}

const THREAT_COLORS: Record<ThreatLevel, number> = {
  High: 0xef4444,
  Medium: 0xf59e0b,
  Normal: 0x10b981,
};

function createDroneMesh(drone: Drone): THREE.Group {
  const group = new THREE.Group();
  const color = THREAT_COLORS[drone.threatLevel];

  // Core body
  const body = new THREE.Mesh(
    new THREE.OctahedronGeometry(2.2, 0),
    new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: 0.55,
      metalness: 0.4,
      roughness: 0.3,
    })
  );
  body.userData = { droneId: drone.id };
  group.add(body);

  // Hit sphere (invisible larger target for forgiving 3D click raycasting)
  const hitMesh = new THREE.Mesh(
    new THREE.SphereGeometry(5.2, 10, 10),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  hitMesh.userData = { droneId: drone.id };
  group.add(hitMesh);

  // 4 Rotor rings
  const rotorOffsets = [
    [-2.4, 0.7, -2.4],
    [2.4, 0.7, -2.4],
    [-2.4, 0.7, 2.4],
    [2.4, 0.7, 2.4],
  ];
  const rotorGeo = new THREE.TorusGeometry(0.95, 0.16, 6, 16);
  const rotorMat = new THREE.MeshBasicMaterial({ color: 0xe2e8f0 });
  for (const [rx, ry, rz] of rotorOffsets) {
    const rotor = new THREE.Mesh(rotorGeo, rotorMat);
    rotor.rotation.x = Math.PI / 2;
    rotor.position.set(rx, ry, rz);
    rotor.userData = { droneId: drone.id };
    group.add(rotor);
  }

  // Altitude tether down to terrain
  const lineGeo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, -drone.location.y, 0),
  ]);
  const lineMat = new THREE.LineBasicMaterial({
    color,
    transparent: true,
    opacity: 0.45,
  });
  const tether = new THREE.Line(lineGeo, lineMat);
  group.add(tether);

  group.position.set(drone.location.x, drone.location.y, drone.location.z);
  group.userData = { droneId: drone.id };
  return group;
}

export function BorderMap3D({
  drones,
  running,
  gameOver,
  selectedWeapon,
  beams,
  onSelectWeapon,
  onStart,
  onStop,
  onSpawnWave,
  onEngageDrone,
}: BorderMap3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const dronesRef = useRef<Drone[]>(drones);
  const weaponRef = useRef<WeaponType>(selectedWeapon);
  const engageRef = useRef(onEngageDrone);
  const beamsRef = useRef<BeamEffect[]>(beams);

  dronesRef.current = drones;
  weaponRef.current = selectedWeapon;
  engageRef.current = onEngageDrone;
  beamsRef.current = beams;

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x040914);
    scene.fog = new THREE.FogExp2(0x040914, 0.0028);

    const width = container.clientWidth || 720;
    const height = container.clientHeight || 420;

    const camera = new THREE.PerspectiveCamera(48, width / height, 0.5, 600);
    let orbitAngle = Math.PI / 4;
    let orbitPitch = 0.62;
    const orbitDist = 165;

    const updateCamera = () => {
      camera.position.set(
        Math.cos(orbitAngle) * Math.cos(orbitPitch) * orbitDist,
        Math.sin(orbitPitch) * orbitDist,
        Math.sin(orbitAngle) * Math.cos(orbitPitch) * orbitDist
      );
      camera.lookAt(0, 8, 0);
    };
    updateCamera();

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    // Lighting
    scene.add(new THREE.AmbientLight(0x94a3b8, 0.9));
    const dirLight = new THREE.DirectionalLight(0x38bdf8, 1.4);
    dirLight.position.set(60, 120, 40);
    scene.add(dirLight);

    // Tactical Terrain Grid
    const grid = new THREE.GridHelper(260, 26, 0x164e63, 0x0f172a);
    scene.add(grid);

    // Outer Border Perimeter Ring (radius 105)
    const borderRing = new THREE.Mesh(
      new THREE.RingGeometry(104.2, 105.5, 72),
      new THREE.MeshBasicMaterial({
        color: 0xf59e0b,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.65,
      })
    );
    borderRing.rotation.x = -Math.PI / 2;
    borderRing.position.y = 0.15;
    scene.add(borderRing);

    // Restricted Inner Perimeter Ring (radius 45)
    const restrictedRing = new THREE.Mesh(
      new THREE.RingGeometry(44.4, 45.2, 64),
      new THREE.MeshBasicMaterial({
        color: 0xef4444,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.65,
      })
    );
    restrictedRing.rotation.x = -Math.PI / 2;
    restrictedRing.position.y = 0.2;
    scene.add(restrictedRing);

    // AEGIS Base Tower & Radar Dome at center
    const baseTower = new THREE.Mesh(
      new THREE.CylinderGeometry(4.5, 7, 10, 8),
      new THREE.MeshStandardMaterial({
        color: 0x0ea5e9,
        emissive: 0x0284c7,
        emissiveIntensity: 0.35,
      })
    );
    baseTower.position.y = 5;
    scene.add(baseTower);

    const baseDome = new THREE.Mesh(
      new THREE.SphereGeometry(4.2, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2),
      new THREE.MeshBasicMaterial({
        color: 0x22d3ee,
        wireframe: true,
        transparent: true,
        opacity: 0.7,
      })
    );
    baseDome.position.y = 10;
    scene.add(baseDome);

    // Rotating Radar Sweep Beam
    const sweepGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0.4, 0),
      new THREE.Vector3(105, 0.4, 0),
    ]);
    const sweepLine = new THREE.Line(
      sweepGeo,
      new THREE.LineBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.75 })
    );
    scene.add(sweepLine);

    const droneLayer = new THREE.Group();
    scene.add(droneLayer);

    const fxLayer = new THREE.Group();
    scene.add(fxLayer);

    // Drag to orbit + click to fire
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let dragging = false;
    let moved = false;
    let prevX = 0;
    let prevY = 0;

    const onPointerDown = (e: PointerEvent) => {
      dragging = true;
      moved = false;
      prevX = e.clientX;
      prevY = e.clientY;
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!dragging) return;
      const dx = e.clientX - prevX;
      const dy = e.clientY - prevY;
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) moved = true;
      orbitAngle += dx * 0.008;
      orbitPitch = Math.max(0.22, Math.min(1.25, orbitPitch + dy * 0.006));
      prevX = e.clientX;
      prevY = e.clientY;
      updateCamera();
    };

    const onPointerUp = (e: PointerEvent) => {
      dragging = false;
      if (moved) return;

      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);

      const hits = raycaster.intersectObjects(droneLayer.children, true);
      const hitWithId = hits.find((h) => h.object.userData?.droneId);
      if (hitWithId) {
        const droneId = hitWithId.object.userData.droneId as string;
        engageRef.current(droneId, weaponRef.current);
      }
    };

    renderer.domElement.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || 720;
      const h = container.clientHeight || 420;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener("resize", onResize);

    const disposeObject3D = (root: THREE.Object3D) => {
      root.traverse((obj) => {
        if ("geometry" in obj && obj.geometry instanceof THREE.BufferGeometry) {
          obj.geometry.dispose();
        }
        if ("material" in obj && obj.material) {
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const m of mats) {
            if (m && typeof m.dispose === "function") m.dispose();
          }
        }
      });
    };

    const droneMeshes = new Map<string, { group: THREE.Group; threat: ThreatLevel }>();

    let rafId = 0;
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      sweepLine.rotation.y -= 0.025;

      // Sync drone meshes by ID so geometries aren't recreated every frame
      const activeIds = new Set(dronesRef.current.map((d) => d.id));
      for (const [id, entry] of droneMeshes.entries()) {
        if (!activeIds.has(id)) {
          droneLayer.remove(entry.group);
          disposeObject3D(entry.group);
          droneMeshes.delete(id);
        }
      }
      for (const drone of dronesRef.current) {
        const existing = droneMeshes.get(drone.id);
        if (!existing || existing.threat !== drone.threatLevel) {
          if (existing) {
            droneLayer.remove(existing.group);
            disposeObject3D(existing.group);
          }
          const mesh = createDroneMesh(drone);
          droneLayer.add(mesh);
          droneMeshes.set(drone.id, { group: mesh, threat: drone.threatLevel });
        } else {
          existing.group.position.set(drone.location.x, drone.location.y, drone.location.z);
        }
      }

      // Render active weapon FX beams with disposal
      while (fxLayer.children.length > 0) {
        const child = fxLayer.children[0];
        fxLayer.remove(child);
        disposeObject3D(child);
      }
      const now = Date.now();
      for (const fx of beamsRef.current) {
        if (now - fx.createdAt > 550) continue;
        if (fx.weapon === "LASER") {
          const beamGeo = new THREE.BufferGeometry().setFromPoints([
            new THREE.Vector3(0, 10, 0),
            new THREE.Vector3(fx.target.x, fx.target.y, fx.target.z),
          ]);
          const beamLine = new THREE.Line(
            beamGeo,
            new THREE.LineBasicMaterial({ color: 0xf43f5e })
          );
          fxLayer.add(beamLine);
        } else {
          const ringGeo = new THREE.TorusGeometry(6, 0.35, 8, 24);
          const ring = new THREE.Mesh(
            ringGeo,
            new THREE.MeshBasicMaterial({ color: 0x22d3ee })
          );
          ring.position.set(fx.target.x, fx.target.y, fx.target.z);
          ring.rotation.x = Math.PI / 2;
          fxLayer.add(ring);
        }
      }

      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      renderer.domElement.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("resize", onResize);
      disposeObject3D(scene);
      renderer.dispose();
    };
  }, []);

  return (
    <section className="rounded-2xl border border-tactical-border bg-tactical-panel/90 p-5 shadow-xl backdrop-blur">
      {/* Toolbar */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-cyan-400">
            Three.js 3D Border Airspace
          </p>
          <h2 className="text-lg font-bold text-white">
            Live Tactical Radar & Countermeasure Map
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Weapon Toggle */}
          <div className="flex rounded-lg border border-slate-700 bg-slate-950 p-1">
            <button
              onClick={() => onSelectWeapon("JAMMER")}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-semibold transition ${
                selectedWeapon === "JAMMER"
                  ? "bg-cyan-500/20 text-cyan-300"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <Radio className="h-3.5 w-3.5" />
              JAMMER (+10)
            </button>
            <button
              onClick={() => onSelectWeapon("LASER")}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-semibold transition ${
                selectedWeapon === "LASER"
                  ? "bg-rose-500/25 text-rose-300"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <Crosshair className="h-3.5 w-3.5" />
              LASER (+15)
            </button>
          </div>

          {!running ? (
            <button
              onClick={onStart}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-1.5 text-xs font-bold text-slate-950 transition hover:bg-emerald-400"
            >
              <Play className="h-3.5 w-3.5" />
              {gameOver ? "Restart Mission" : "Start Mission"}
            </button>
          ) : (
            <>
              <button
                onClick={onSpawnWave}
                className="inline-flex items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-300 hover:bg-amber-500/25"
              >
                <Plus className="h-3.5 w-3.5" />
                Spawn Wave
              </button>
              <button
                onClick={onStop}
                className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/15 px-3 py-1.5 text-xs font-semibold text-rose-300 hover:bg-rose-500/25"
              >
                <Square className="h-3.5 w-3.5" />
                Stop
              </button>
            </>
          )}
        </div>
      </div>

      {/* 3D Viewport */}
      <div className="relative overflow-hidden rounded-xl border border-slate-800 bg-[#040914]">
        <div ref={containerRef} className="h-[390px] w-full cursor-crosshair" />

        <div className="pointer-events-none absolute left-3 top-3 flex flex-wrap gap-2 text-[11px]">
          <span className="rounded-md border border-slate-700/80 bg-slate-950/80 px-2 py-1 text-slate-300">
            Drag to orbit 3D view • Click drone to engage with{" "}
            <strong className="text-cyan-300">{selectedWeapon}</strong>
          </span>
          <span className="rounded-md border border-amber-500/30 bg-slate-950/80 px-2 py-1 text-amber-300">
            Amber Ring = Border Line
          </span>
          <span className="rounded-md border border-rose-500/30 bg-slate-950/80 px-2 py-1 text-rose-300">
            Red Ring = Restricted Zone
          </span>
        </div>

        {gameOver && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-rose-950/75 backdrop-blur-sm">
            <p className="text-xs font-bold uppercase tracking-widest text-rose-300">
              5 Hostile Drones Reached Perimeter
            </p>
            <h3 className="mt-1 text-3xl font-extrabold text-white">
              BASE BREACHED
            </h3>
            <button
              onClick={onStart}
              className="mt-4 rounded-lg bg-white px-4 py-2 text-xs font-bold text-slate-950 hover:bg-slate-200"
            >
              Launch New Simulation
            </button>
          </div>
        )}
      </div>

      {/* Target Lock Quick-Engage Bar */}
      <div className="mt-3">
        <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          Active Airspace Contacts ({drones.length})
        </p>
        {drones.length === 0 ? (
          <p className="rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2 text-xs text-slate-500">
            Airspace clear. Press Start Mission or Spawn Wave to simulate inbound drones.
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {drones.map((d) => (
              <button
                key={d.id}
                onClick={() => onEngageDrone(d.id, selectedWeapon)}
                className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/80 px-3 py-2 text-left transition hover:border-cyan-500/50 hover:bg-slate-900"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-white">{d.id}</span>
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                        d.threatLevel === "High"
                          ? "bg-rose-500/20 text-rose-300"
                          : d.threatLevel === "Medium"
                          ? "bg-amber-500/20 text-amber-300"
                          : "bg-emerald-500/20 text-emerald-300"
                      }`}
                    >
                      {d.threatLevel}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    {d.speed} m/s • Alt {d.location.y}m • Dist {d.distanceToBase}m
                  </p>
                </div>
                <span className="rounded-md border border-cyan-500/30 bg-cyan-500/10 px-2 py-1 text-[10px] font-bold text-cyan-300">
                  FIRE
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
