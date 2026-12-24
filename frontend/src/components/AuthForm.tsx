"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Eye,
  EyeOff,
  Lock,
  ShieldCheck,
  UserCheck,
  UserPlus,
} from "lucide-react";
import type { AuthUser } from "@/types/aegis";

const AI_API_URL = process.env.NEXT_PUBLIC_AI_API || "http://localhost:8000";

const DEMO_USERS: Record<string, { password: string; role: "admin" | "user" }> = {
  admin: { password: "admin123", role: "admin" },
  user: { password: "user123", role: "user" },
};

function getOfflineUsers(): Record<string, { password: string; role: "admin" | "user" }> {
  try {
    const extra = localStorage.getItem("aegis_demo_users");
    return extra ? { ...DEMO_USERS, ...JSON.parse(extra) } : { ...DEMO_USERS };
  } catch {
    return { ...DEMO_USERS };
  }
}

interface AuthFormProps {
  initialMode: "login" | "register";
}

export function AuthForm({ initialMode }: AuthFormProps) {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const isRegister = initialMode === "register";

  useEffect(() => {
    try {
      const existing = localStorage.getItem("aegis_auth");
      if (existing) {
        router.replace("/");
      }
    } catch {
      // Ignore storage access issues
    }
  }, [router]);

  const completeLogin = (auth: AuthUser) => {
    localStorage.setItem("aegis_auth", JSON.stringify(auth));
    router.replace("/");
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const trimmedUser = username.trim();

    if (isRegister) {
      if (trimmedUser.length < 3) {
        setError("Username must be at least 3 characters.");
        return;
      }
      if (password.length < 4) {
        setError("Password must be at least 4 characters.");
        return;
      }
      if (password !== confirmPassword) {
        setError("Passwords do not match.");
        return;
      }
    }

    setLoading(true);
    const endpoint = isRegister ? "/api/auth/register" : "/api/auth/login";

    try {
      const res = await fetch(`${AI_API_URL}${endpoint}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: trimmedUser, password }),
      });

      if (res.ok) {
        const data = await res.json();
        completeLogin({
          username: data.username,
          role: data.role === "admin" ? "admin" : "user",
        });
        return;
      }

      const errBody = await res.json().catch(() => null);
      setError(errBody?.detail || "Authentication failed.");
    } catch {
      const users = getOfflineUsers();
      if (isRegister) {
        if (users[trimmedUser]) {
          setError("Username already exists (offline mode).");
          return;
        }
        try {
          const existingExtra = localStorage.getItem("aegis_demo_users");
          const parsed = existingExtra ? JSON.parse(existingExtra) : {};
          parsed[trimmedUser] = { password, role: "user" };
          localStorage.setItem("aegis_demo_users", JSON.stringify(parsed));
        } catch {
          // Ignore storage write errors
        }
        completeLogin({ username: trimmedUser, role: "user" });
        return;
      }

      const demo = users[trimmedUser];
      if (demo && demo.password === password) {
        completeLogin({ username: trimmedUser, role: demo.role });
        return;
      }
      setError("Wrong username or password (offline mode).");
    } finally {
      setLoading(false);
    }
  };

  const fillDemo = (u: "admin" | "user") => {
    if (isRegister) {
      router.push("/login");
      return;
    }
    setUsername(u);
    setPassword(DEMO_USERS[u].password);
    setError(null);
  };

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 px-4 py-10">
      <div className="w-full max-w-md rounded-2xl border border-tactical-border bg-tactical-panel/95 p-7 shadow-2xl backdrop-blur">
        <div className="mb-5 flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-cyan-500/40 bg-cyan-500/15 text-cyan-300">
            <ShieldCheck className="h-7 w-7" />
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-widest text-cyan-400">
              Secure Access Control
            </p>
            <h1 className="text-xl font-extrabold text-white">
              {isRegister ? "Create Operator Account" : "AEGIS Command Login"}
            </h1>
          </div>
        </div>

        {/* Dedicated Route Navigation Tabs */}
        <div className="mb-5 grid grid-cols-2 rounded-xl border border-slate-800 bg-slate-950 p-1 text-center text-xs font-semibold">
          <Link
            href="/login"
            className={`rounded-lg py-2 transition ${
              !isRegister
                ? "bg-cyan-500/20 text-cyan-300"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            Sign In
          </Link>
          <Link
            href="/register"
            className={`rounded-lg py-2 transition ${
              isRegister
                ? "bg-emerald-500/20 text-emerald-300"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            Create Account
          </Link>
        </div>

        <p className="mb-5 text-xs leading-relaxed text-slate-400">
          {isRegister
            ? "Register a new operator account (standard user role) to track your own simulation scores and reports."
            : "Authenticate to access the 3D Border Map, Drone Simulation, and Operator Score Card."}
        </p>

        {error && (
          <div className="mb-4 flex items-center gap-2 rounded-xl border border-rose-500/40 bg-rose-950/40 px-3.5 py-2.5 text-xs text-rose-200">
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold text-slate-300">
              Username
            </span>
            <input
              type="text"
              required
              autoFocus
              minLength={isRegister ? 3 : 1}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder={isRegister ? "Minimum 3 characters" : "admin or user"}
              className="w-full rounded-xl border border-slate-700 bg-slate-950/80 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 outline-none transition focus:border-cyan-400"
            />
          </label>

          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold text-slate-300">
              Password
            </span>
            <div className="relative">
              <input
                type={showPassword ? "text" : "password"}
                required
                minLength={isRegister ? 4 : 1}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={isRegister ? "Minimum 4 characters" : "Enter password"}
                className="w-full rounded-xl border border-slate-700 bg-slate-950/80 px-3.5 py-2.5 pr-10 text-sm text-white placeholder-slate-500 outline-none transition focus:border-cyan-400"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </label>

          {isRegister && (
            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold text-slate-300">
                Confirm Password
              </span>
              <input
                type={showPassword ? "text" : "password"}
                required
                minLength={4}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter password"
                className="w-full rounded-xl border border-slate-700 bg-slate-950/80 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 outline-none transition focus:border-emerald-400"
              />
            </label>
          )}

          <button
            type="submit"
            disabled={loading}
            className={`inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold text-slate-950 transition disabled:opacity-50 ${
              isRegister
                ? "bg-emerald-400 hover:bg-emerald-300"
                : "bg-cyan-400 hover:bg-cyan-300"
            }`}
          >
            {isRegister ? <UserPlus className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
            {loading
              ? "Please wait..."
              : isRegister
              ? "Create Account & Enter"
              : "Log In to Command Center"}
          </button>
        </form>

        {!isRegister ? (
          <div className="mt-6 border-t border-slate-800 pt-4">
            <p className="mb-2.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <UserCheck className="h-3.5 w-3.5 text-emerald-400" />
              Demo Accounts
            </p>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <button
                type="button"
                onClick={() => fillDemo("admin")}
                className="rounded-xl border border-slate-700 bg-slate-950/70 p-2.5 text-left transition hover:border-cyan-500/50 hover:bg-slate-900"
              >
                <div className="font-bold text-white">admin / admin123</div>
                <div className="text-[11px] text-cyan-300">View all users&apos; data</div>
              </button>
              <button
                type="button"
                onClick={() => fillDemo("user")}
                className="rounded-xl border border-slate-700 bg-slate-950/70 p-2.5 text-left transition hover:border-emerald-500/50 hover:bg-slate-900"
              >
                <div className="font-bold text-white">user / user123</div>
                <div className="text-[11px] text-emerald-300">View own data only</div>
              </button>
            </div>
          </div>
        ) : (
          <p className="mt-5 text-center text-xs text-slate-400">
            Already registered?{" "}
            <Link href="/login" className="font-semibold text-cyan-300 hover:underline">
              Sign in here
            </Link>
          </p>
        )}
      </div>

      {/* Counter-Drone System Information */}
      <section className="w-full max-w-md rounded-2xl border border-tactical-border bg-tactical-panel/80 p-5 text-xs text-slate-300 shadow-lg backdrop-blur">
        <h2 className="text-sm font-bold text-cyan-300">
          About Counter-Drone Simulation
        </h2>
        <p className="mt-1.5 leading-relaxed text-slate-400">
          Software-only tactical simulator for training operators to detect unauthorized UAVs, evaluate AI risk scores, and deploy safe countermeasures.
        </p>
        <ul className="mt-2.5 space-y-1.5 text-slate-400">
          <li>
            <strong className="text-slate-200">3D Radar &amp; AI Detection:</strong>{" "}
            Tracks inbound drone speed, altitude, and restricted-zone breaches in real time.
          </li>
          <li>
            <strong className="text-slate-200">Countermeasures:</strong>{" "}
            Practice RF Jammer (+10 pts) and Laser (+15 pts) interception while avoiding base breaches.
          </li>
          <li>
            <strong className="text-slate-200">Alerts &amp; Score Card:</strong>{" "}
            Logs reaction speed, accuracy, and operator performance reports.
          </li>
        </ul>
      </section>
    </main>
  );
}
