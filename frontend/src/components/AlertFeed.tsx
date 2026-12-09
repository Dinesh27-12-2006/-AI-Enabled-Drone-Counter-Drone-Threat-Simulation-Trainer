"use client";

import { BellRing } from "lucide-react";
import type { AlertItem } from "@/types/aegis";

interface AlertFeedProps {
  alerts: AlertItem[];
  redisBackend: string;
}

export function AlertFeed({ alerts, redisBackend }: AlertFeedProps) {
  return (
    <section className="rounded-2xl border border-tactical-border bg-tactical-panel/90 p-5 shadow-xl backdrop-blur">
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <BellRing className="h-4 w-4 text-rose-400" />
          <h2 className="text-sm font-bold uppercase tracking-wider text-white">
            Live Redis Alert Stream
          </h2>
        </div>
        <span className="rounded-full border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] text-slate-400">
          {redisBackend}
        </span>
      </div>

      <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
        {alerts.length === 0 ? (
          <p className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 text-xs text-slate-500">
            No live alerts yet. Start a mission to stream WebSocket + Redis alerts.
          </p>
        ) : (
          alerts.map((a) => (
            <div
              key={a.id}
              className={`rounded-xl border p-3 text-xs ${
                a.severity === "High"
                  ? "border-rose-500/40 bg-rose-950/25 text-rose-100"
                  : "border-slate-800 bg-slate-950/70 text-slate-200"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    a.severity === "High"
                      ? "bg-rose-500/25 text-rose-300"
                      : "bg-emerald-500/20 text-emerald-300"
                  }`}
                >
                  {a.severity}
                </span>
                <span className="text-[10px] text-slate-400">
                  {new Date(a.timestamp).toLocaleTimeString()}
                </span>
              </div>
              <p className="mt-1.5 leading-relaxed">{a.message}</p>
            </div>
          ))
        )}
      </div>
    </section>
  );
}
