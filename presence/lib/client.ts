"use client";
// Browser-side helpers: session, API calls, direct-to-storage uploads.
import { useCallback, useEffect, useState } from "react";
import type { PlanId, PlanLimits, UploadKind } from "./plans";

export type Me = {
  user: {
    email: string;
    name: string;
    plan: PlanId;
    foundingMember: boolean;
    subscriptionStatus: string | null;
    hasBilling: boolean;
    limits: PlanLimits;
    quota: { used: number; limit: number; remaining: number };
  } | null;
  billing: { enabled: boolean; founding: { open: boolean; seatsLeft: number; endsAt: string } };
};

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public data: Record<string, unknown>,
  ) {
    super(message);
  }
}

export async function api<T = Record<string, unknown>>(url: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const res = await fetch(url, {
    method: init?.method ?? (init?.body ? "POST" : "GET"),
    headers: init?.body ? { "Content-Type": "application/json" } : undefined,
    body: init?.body ? JSON.stringify(init.body) : undefined,
    cache: "no-store",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError((data as { error?: string }).error ?? `Request failed (${res.status})`, res.status, data);
  return data as T;
}

/** Current session. `refresh()` after login, logout, upgrade or a render. */
const ANON: Me = { user: null, billing: { enabled: false, founding: { open: true, seatsLeft: 100, endsAt: "" } } };

/** `enabled: false` (the static marketing page) = always signed out, no server calls. */
export function useMe(enabled = true) {
  const [me, setMe] = useState<Me | null>(() => (enabled ? null : ANON));
  const refresh = useCallback(async () => {
    try {
      setMe(await api<Me>("/api/me"));
    } catch {
      setMe({ user: null, billing: { enabled: false, founding: { open: true, seatsLeft: 100, endsAt: "" } } });
    }
  }, []);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    api<Me>("/api/me")
      .then((m) => live && setMe(m))
      .catch(() => live && setMe({ user: null, billing: { enabled: false, founding: { open: true, seatsLeft: 100, endsAt: "" } } }));
    return () => {
      live = false;
    };
  }, [enabled]);
  return { me, refresh };
}

export type UploadedMedia = { id: string; kind: UploadKind; fileName: string; url: string };

/** Upload a file straight to storage: ask for a signed URL, PUT the bytes, confirm. */
export async function uploadFile(kind: UploadKind, file: File, onProgress?: (pct: number) => void): Promise<UploadedMedia> {
  const start = await api<{ mediaId: string; url: string; method: string; headers: Record<string, string> }>("/api/uploads", {
    body: { kind, fileName: file.name, size: file.size },
  });
  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(start.method, start.url);
    for (const [k, v] of Object.entries(start.headers)) xhr.setRequestHeader(k, v);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () => (xhr.status < 300 ? resolve() : reject(new Error(xhr.status === 413 ? "That file is too large." : `Upload failed (${xhr.status}).`)));
    xhr.onerror = () => reject(new Error("Upload failed — check your connection and try again."));
    xhr.send(file);
  });
  const done = await api<{ media: UploadedMedia }>(`/api/uploads/${start.mediaId}/complete`, { method: "POST", body: {} });
  return done.media;
}

/** Safe in-app redirect target from ?next=. */
export function safeNext(next: string | null, fallback = "/") {
  return next && next.startsWith("/") && !next.startsWith("//") ? next : fallback;
}
