"use client";

import { Crosshair, Radio, ShieldAlert, Timer, Trophy, Save } from "lucide-react";
import type { SimulationState, TrainingScoreRecord } from "@/types/aegis";

interface ScoreCardProps {
  sim: SimulationState;
  savedScores: TrainingScoreRecord[];
  saving: boolean;
  dbBackend: string;
  onSaveScore: () => void;
}

export function ScoreCard({
  sim,
  savedScores,
  saving,
  dbBackend,
  onSaveScore,
}: ScoreCardProps) {
  const totalHits = sim.jammerHits + sim.laserHits;
  const accuracy =
    totalHits + sim.missed > 0
      ? Math.round((totalHits / (totalHits + sim.missed)) * 100)
      : 100;

  return (
    <section className="rounded-2xl border border-tactical-border bg-tactical-panel/90 p-5 shadow-xl backdrop-blur">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-cyan-400">
            Operator Score Card
          </p>
          <h2 className="text-lg font-bold text-white">
            Counter-Drone Mission Performance
          </h2>
        </div>

        <button
          onClick={onSaveScore}
          disabled={saving}
          className="inline-flex items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-500/25 disabled:opacity-50"
        >
          <Save className="h-3.5 w-3.5" />
          {saving ? "Saving..." : "Save to PostgreSQL"}
        </button>
      </div>

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Mission Score</span>
            <Trophy className="h-4 w-4 text-amber-400" />
          </div>
          <p className="mt-1.5 text-2xl font-extrabold text-white">{sim.score}</p>
          <p className="text-[11px] text-slate-500">Jammer +10 | Laser +15</p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Jammer Hits</span>
            <Radio className="h-4 w-4 text-cyan-400" />
          </div>
          <p className="mt-1.5 text-2xl font-extrabold text-cyan-300">
            {sim.jammerHits}
          </p>
          <p className="text-[11px] text-slate-500">RF Signal Disruption</p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Laser Hits</span>
            <Crosshair className="h-4 w-4 text-rose-400" />
          </div>
          <p className="mt-1.5 text-2xl font-extrabold text-rose-300">
            {sim.laserHits}
          </p>
          <p className="text-[11px] text-slate-500">Directed Neutralization</p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Avg Reaction</span>
            <Timer className="h-4 w-4 text-indigo-400" />
          </div>
          <p className="mt-1.5 text-2xl font-extrabold text-white">
            {sim.avgReactionMs} <span className="text-xs font-normal text-slate-400">ms</span>
          </p>
          <p className="text-[11px] text-slate-500">Target Acquisition Speed</p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Defense Rate</span>
            <span className="text-[11px] font-semibold text-emerald-400">LIVE</span>
          </div>
          <p className="mt-1.5 text-2xl font-extrabold text-emerald-400">
            {accuracy}%
          </p>
          <p className="text-[11px] text-slate-500">{totalHits} Intercepted</p>
        </div>

        <div
          className={`rounded-xl border p-3.5 ${
            sim.missed >= sim.maxMisses
              ? "border-rose-500/60 bg-rose-950/40"
              : "border-slate-800 bg-slate-950/70"
          }`}
        >
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Base Breaches</span>
            <ShieldAlert className="h-4 w-4 text-rose-400" />
          </div>
          <p className="mt-1.5 text-2xl font-extrabold text-rose-400">
            {sim.missed} / {sim.maxMisses}
          </p>
          <p className="text-[11px] text-slate-500">
            {sim.gameOver ? "BASE BREACHED" : "5 Misses = Fail"}
          </p>
        </div>
      </div>

      {/* Saved Scores Table (PostgreSQL via FastAPI) */}
      <div className="mt-5">
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Recent Training Leaderboard
          </h3>
          <span className="rounded-full border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] text-slate-400">
            DB: {dbBackend}
          </span>
        </div>

        <div className="overflow-x-auto rounded-xl border border-slate-800/90 bg-slate-950/60">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 text-[11px] uppercase text-slate-400">
              <tr>
                <th className="px-3 py-2">Operator</th>
                <th className="px-3 py-2">Score</th>
                <th className="px-3 py-2">Hits (J/L)</th>
                <th className="px-3 py-2">Reaction</th>
                <th className="px-3 py-2">Outcome</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {savedScores.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-3 py-4 text-center text-slate-500">
                    No saved training scores yet. Run a simulation and save your score.
                  </td>
                </tr>
              ) : (
                savedScores.slice(0, 5).map((row) => (
                  <tr key={row.id} className="hover:bg-slate-900/60">
                    <td className="px-3 py-2 font-medium text-slate-200">
                      {row.username}
                    </td>
                    <td className="px-3 py-2 font-bold text-amber-300">
                      {row.mission_score}
                    </td>
                    <td className="px-3 py-2 text-slate-300">
                      {row.jammer_hits} / {row.laser_hits}
                    </td>
                    <td className="px-3 py-2 text-slate-400">
                      {Math.round(row.avg_reaction_ms)} ms
                    </td>
                    <td className="px-3 py-2">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          row.outcome === "Base Breached"
                            ? "bg-rose-500/20 text-rose-300"
                            : "bg-emerald-500/20 text-emerald-300"
                        }`}
                      >
                        {row.outcome}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
