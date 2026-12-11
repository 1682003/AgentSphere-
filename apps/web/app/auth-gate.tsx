"use client";

import { useEffect, useState, type FormEvent, type ReactNode } from "react";

const API = (
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:14401/api/v1"
).replace(/\/$/, "");

const ACCESS_KEY = "agentsphere_access_token";
const REFRESH_KEY = "agentsphere_refresh_token";
const USER_KEY = "agentsphere_user";

type User = {
  id?: string;
  name?: string;
  email?: string;
  workspaceId?: string;
  role?: string;
};

async function request(path: string, body?: unknown) {
  const response = await fetch(`${API}${path}`, {
    method: body ? "POST" : "GET",
    headers: {
      "Content-Type": "application/json"
    },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store"
  });

  const result = await response.json().catch(() => ({}));

  if (!response.ok || result.success === false) {
    throw new Error(
      result?.error?.message ||
      result?.message ||
      `Request failed (${response.status})`
    );
  }

  return result.data;
}

function saveSession(data: any) {
  if (!data?.accessToken || !data?.refreshToken) {
    throw new Error("Authentication response did not contain both tokens.");
  }

  localStorage.setItem(ACCESS_KEY, data.accessToken);
  localStorage.setItem(REFRESH_KEY, data.refreshToken);

  if (data.user) {
    localStorage.setItem(USER_KEY, JSON.stringify(data.user));
  }
}

function clearSession() {
  localStorage.removeItem(ACCESS_KEY);
  localStorage.removeItem(REFRESH_KEY);
  localStorage.removeItem(USER_KEY);
}

async function refreshSession() {
  const refreshToken = localStorage.getItem(REFRESH_KEY);

  if (!refreshToken) {
    throw new Error("No refresh token available.");
  }

  const data = await request("/auth/refresh", { refreshToken });
  saveSession(data);
  return data;
}

async function validateSession() {
  let accessToken = localStorage.getItem(ACCESS_KEY);

  if (!accessToken) {
    throw new Error("No access token.");
  }

  let response = await fetch(`${API}/auth/me`, {
    headers: {
      Authorization: `Bearer ${accessToken}`
    },
    cache: "no-store"
  });

  if (response.status === 401) {
    await refreshSession();
    accessToken = localStorage.getItem(ACCESS_KEY);

    if (!accessToken) {
      throw new Error("Session refresh failed.");
    }

    response = await fetch(`${API}/auth/me`, {
      headers: {
        Authorization: `Bearer ${accessToken}`
      },
      cache: "no-store"
    });
  }

  const result = await response.json().catch(() => ({}));

  if (!response.ok || result.success === false) {
    throw new Error("Your session is invalid or expired.");
  }

  const user = result.data?.user || result.data;

  if (user) {
    localStorage.setItem(USER_KEY, JSON.stringify(user));
  }

  return user;
}

export default function AuthGate({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<"checking" | "login" | "authenticated">("checking");
  const [mode, setMode] = useState<"login" | "register">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [user, setUser] = useState<User | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;

    validateSession()
      .then((currentUser) => {
        if (!active) return;
        setUser(currentUser || null);
        setStatus("authenticated");
      })
      .catch(() => {
        if (!active) return;
        clearSession();
        setStatus("login");
      });

    const handleExpired = () => {
      clearSession();
      setUser(null);
      setStatus("login");
      setError("Your session expired. Please sign in again.");
    };

    window.addEventListener("agentsphere:auth-expired", handleExpired);

    return () => {
      active = false;
      window.removeEventListener("agentsphere:auth-expired", handleExpired);
    };
  }, []);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");

    try {
      const data = await request(
        mode === "login" ? "/auth/login" : "/auth/register",
        mode === "login"
          ? { email, password }
          : { name, email, password }
      );

      saveSession(data?.tokens || data);

      const currentUser = await validateSession();

      setUser(currentUser || data?.user || null);
      setPassword("");
      setStatus("authenticated");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Authentication failed."
      );
    } finally {
      setBusy(false);
    }
  };

  const logout = async () => {
    setBusy(true);

    const refreshToken = localStorage.getItem(REFRESH_KEY);

    try {
      if (refreshToken) {
        await request("/auth/logout", { refreshToken });
      }
    } catch {
      // Clear local session even if the server logout request fails.
    } finally {
      clearSession();
      setUser(null);
      setPassword("");
      setStatus("login");
      setBusy(false);
    }
  };

  if (status === "checking") {
    return (
      <main className="min-h-screen flex items-center justify-center bg-slate-950 text-white">
        <div className="text-center">
          <div className="mx-auto mb-4 h-10 w-10 animate-spin rounded-full border-4 border-blue-500 border-t-transparent" />
          <p className="text-sm text-slate-400">Verifying AgentSphere session...</p>
        </div>
      </main>
    );
  }

  if (status === "login") {
    return (
      <main className="min-h-screen flex items-center justify-center bg-slate-950 px-4 py-10 text-white">
        <div className="w-full max-w-md">
          <div className="mb-8 text-center">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-600 text-2xl font-bold">
              A
            </div>
            <h1 className="text-3xl font-bold tracking-tight">AgentSphere</h1>
            <p className="mt-2 text-sm text-slate-400">
              Multi-tenant AI Agent & Workflow Platform
            </p>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-7 shadow-2xl">
            <h2 className="text-xl font-semibold">
              {mode === "login" ? "Welcome back" : "Create your workspace"}
            </h2>

            <p className="mt-1 text-sm text-slate-400">
              {mode === "login"
                ? "Sign in to access your AgentSphere dashboard."
                : "Register to create your account and workspace."}
            </p>

            <form onSubmit={submit} className="mt-6 space-y-4">
              {mode === "register" && (
                <div>
                  <label className="mb-2 block text-sm text-slate-300">
                    Full name
                  </label>
                  <input
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Your name"
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-4 py-3 text-sm outline-none focus:border-blue-500"
                  />
                </div>
              )}

              <div>
                <label className="mb-2 block text-sm text-slate-300">
                  Email address
                </label>
                <input
                  required
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-4 py-3 text-sm outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label className="mb-2 block text-sm text-slate-300">
                  Password
                </label>
                <input
                  required
                  type="password"
                  minLength={mode === "register" ? 12 : 1}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === "register" ? "At least 12 characters" : "Your password"}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-4 py-3 text-sm outline-none focus:border-blue-500"
                />
                {mode === "register" && (
                  <p className="mt-1 text-xs text-slate-500">
                    Use at least 12 characters.
                  </p>
                )}
              </div>

              {error && (
                <div className="rounded-lg border border-red-900 bg-red-950/50 px-4 py-3 text-sm text-red-300">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-lg bg-blue-600 px-4 py-3 font-semibold transition hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {busy
                  ? "Please wait..."
                  : mode === "login"
                    ? "Sign in"
                    : "Create account"}
              </button>
            </form>

            <div className="mt-6 border-t border-slate-800 pt-5 text-center text-sm text-slate-400">
              {mode === "login"
                ? "Don't have an account?"
                : "Already have an account?"}
              <button
                type="button"
                onClick={() => {
                  setMode(mode === "login" ? "register" : "login");
                  setError("");
                }}
                className="ml-2 font-semibold text-blue-400 hover:text-blue-300"
              >
                {mode === "login" ? "Create account" : "Sign in"}
              </button>
            </div>
          </div>

          <p className="mt-6 text-center text-xs text-slate-600">
            Secure authentication · Workspace isolation · Token rotation
          </p>
        </div>
      </main>
    );
  }

  return (
    <div className="min-h-screen">
      <div className="flex items-center justify-between border-b border-slate-800 bg-slate-950 px-5 py-2 text-white">
        <div className="text-xs text-slate-400">
          Authenticated session
          {user?.email ? ` · ${user.email}` : ""}
        </div>
        <button
          onClick={logout}
          disabled={busy}
          className="rounded-md border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800 disabled:opacity-50"
        >
          Sign out
        </button>
      </div>
      {children}
    </div>
  );
}
