"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { api, ApiError, safeNext } from "@/lib/client";

export function AuthForm({ mode }: { mode: "login" | "signup" }) {
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get("next"), mode === "signup" ? "/#studio" : "/");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const qs = params.get("next") ? `?next=${encodeURIComponent(next)}` : "";

  return (
    <div className="auth-card panel">
      <h1>{mode === "signup" ? "Start free" : "Welcome back"}</h1>
      <p className="hint">
        {mode === "signup"
          ? "3 videos a month on Free. No card needed. Your brand is saved, so every video comes out on-look."
          : "Log in to your studio, your saved brand and your library."}
      </p>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          try {
            await api(`/api/auth/${mode}`, { body: mode === "signup" ? { email, password, name } : { email, password } });
            router.push(next);
            router.refresh();
          } catch (err) {
            setError(err instanceof ApiError ? err.message : "Something went wrong. Please try again.");
            setBusy(false);
          }
        }}
      >
        {mode === "signup" && (
          <div className="field">
            <label htmlFor="aName">Your name</label>
            <input id="aName" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
          </div>
        )}
        <div className="field">
          <label htmlFor="aEmail">Email</label>
          <input id="aEmail" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
        </div>
        <div className="field">
          <label htmlFor="aPassword">Password</label>
          <input
            id="aPassword"
            type="password"
            required
            minLength={mode === "signup" ? 10 : undefined}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete={mode === "signup" ? "new-password" : "current-password"}
          />
          {mode === "signup" && <span className="field-hint">At least 10 characters.</span>}
        </div>
        {error && (
          <p className="render-error" role="alert">
            {error}
          </p>
        )}
        <button className="btn accent" disabled={busy} style={{ width: "100%", justifyContent: "center", marginTop: 8 }}>
          {busy ? "One moment…" : mode === "signup" ? "Create my free account" : "Log in"}
        </button>
      </form>
      <p className="hint" style={{ marginTop: 18, marginBottom: 0 }}>
        {mode === "signup" ? (
          <>
            Already have an account? <Link href={`/login${qs}`}>Log in</Link>
          </>
        ) : (
          <>
            New to Presence? <Link href={`/signup${qs}`}>Start free</Link>
          </>
        )}
      </p>
    </div>
  );
}
