"use client";

import { useState } from "react";
import { Cpu, ScanEye } from "lucide-react";

interface AiInspectorProps {
  aiApiUrl: string;
  aiStatus: string;
}

interface DetectResult {
  source: string;
  engine: string;
  detections: { label: string; confidence: number; bbox: number[] }[];
}

export function AiInspector({ aiApiUrl, aiStatus }: AiInspectorProps) {
  const [speed, setSpeed] = useState(52);
  const [distance, setDistance] = useState(95);
  const [detecting, setDetecting] = useState(false);
  const [result, setResult] = useState<DetectResult | null>(null);
  const [threat, setThreat] = useState<{
    risk_percent: number;
    category: string;
    recommended_action: string;
  } | null>(null);

  const runAnalysis = async () => {
    setDetecting(true);
    try {
      const form = new FormData();
      form.append("drone_id", "SECTOR-NORTH-CAM");
      form.append("speed_mps", String(speed));
      form.append("distance_m", String(distance));

      const [detRes, scoreRes] = await Promise.all([
        fetch(`${aiApiUrl}/api/detect`, { method: "POST", body: form }),
        fetch(`${aiApiUrl}/api/threat-score`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            drone_id: "SECTOR-NORTH-CAM",
            speed_mps: speed,
            altitude_m: 38,
            distance_m: distance,
            closing_rate: 0.85,
            in_restricted_zone: distance < 100,
            has_transponder_id: false,
          }),
        }),
      ]);

      if (detRes.ok) setResult(await detRes.json());
      if (scoreRes.ok) setThreat(await scoreRes.json());
    } catch {
      // Clean client fallback when FastAPI isn't started locally
      const conf = Number(Math.min(0.96, 0.75 + Math.max(0, (200 - distance) / 1000)).toFixed(3));
      setResult({
        source: "SECTOR-NORTH-CAM",
        engine: "offline-preview",
        detections: [
          {
            label: speed > 40 ? "hostile_uav" : "uav_quadcopter",
            confidence: conf,
            bbox: [180, 92, 294, 174],
          },
        ],
      });
      setThreat({
        risk_percent: speed > 45 || distance < 80 ? 84.5 : 52.0,
        category: speed > 45 || distance < 80 ? "High" : "Medium",
        recommended_action: speed > 45 ? "LASER" : "JAMMER",
      });
    } finally {
      setDetecting(false);
    }
  };

  return (
    <section className="rounded-2xl border border-tactical-border bg-tactical-panel/90 p-5 shadow-xl backdrop-blur">
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Cpu className="h-4 w-4 text-cyan-400" />
          <h2 className="text-sm font-bold uppercase tracking-wider text-white">
            FastAPI + YOLOv8 Threat Inspector
          </h2>
        </div>
        <span className="rounded-full border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] text-slate-400">
          {aiStatus}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-3 text-xs">
        <label className="block">
          <span className="text-slate-400">Speed (m/s): {speed}</span>
          <input
            type="range"
            min={10}
            max={90}
            value={speed}
            onChange={(e) => setSpeed(Number(e.target.value))}
            className="mt-1 w-full accent-cyan-400"
          />
        </label>
        <label className="block">
          <span className="text-slate-400">Distance (m): {distance}</span>
          <input
            type="range"
            min={15}
            max={300}
            value={distance}
            onChange={(e) => setDistance(Number(e.target.value))}
            className="mt-1 w-full accent-cyan-400"
          />
        </label>
      </div>

      <button
        onClick={runAnalysis}
        disabled={detecting}
        className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-cyan-500/40 bg-cyan-500/15 px-3 py-2 text-xs font-bold text-cyan-300 transition hover:bg-cyan-500/25 disabled:opacity-50"
      >
        <ScanEye className="h-4 w-4" />
        {detecting ? "Running YOLOv8 Inference..." : "Run YOLOv8 Detection & Threat Score"}
      </button>

      {(result || threat) && (
        <div className="mt-3 space-y-2 rounded-xl border border-slate-800 bg-slate-950/75 p-3 text-xs">
          {result && result.detections[0] && (
            <div className="flex items-center justify-between">
              <span className="text-slate-400">
                YOLOv8 ({result.engine}):{" "}
                <strong className="text-white">{result.detections[0].label}</strong>
              </span>
              <span className="font-semibold text-emerald-400">
                {Math.round(result.detections[0].confidence * 100)}% conf
              </span>
            </div>
          )}
          {threat && (
            <div className="flex items-center justify-between border-t border-slate-800 pt-2">
              <span className="text-slate-400">
                Threat: <strong className="text-amber-300">{threat.category}</strong> (
                {threat.risk_percent}%)
              </span>
              <span className="rounded-md bg-rose-500/20 px-2 py-0.5 font-bold text-rose-300">
                Use {threat.recommended_action}
              </span>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
