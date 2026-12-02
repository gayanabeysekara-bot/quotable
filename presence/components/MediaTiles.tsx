"use client";

// Studio step 4: photos (Pro), Mode B clip (Executive), brand assets (on the account page), or skip.
import Link from "next/link";
import { MAX_PHOTOS } from "@/lib/plans";
import type { UploadKind } from "@/lib/plans";
import { useSiteMode } from "@/lib/site-mode";

export type LocalMedia = {
  key: string;
  kind: UploadKind;
  fileName: string;
  previewUrl: string; // object URL, for the live preview
  id?: string; // set once uploaded
  progress: number;
  error?: string;
};

type Props = {
  loggedIn: boolean;
  allowed: { photo: boolean; clip: boolean; logo: boolean };
  photos: LocalMedia[];
  clip: LocalMedia | null;
  hasBrandAssets: boolean;
  onPhotos: (files: File[]) => void;
  onClip: (file: File) => void;
  onRemove: (key: string) => void;
  onSkip: () => void;
};

const Icon = {
  clip: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M12 16V4m0 0 4 4m-4-4L8 8" />
      <path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" />
    </svg>
  ),
  photo: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <circle cx="9" cy="10" r="1.6" />
      <path d="m4 18 5-5 3 3 3-3 5 5" />
    </svg>
  ),
  brand: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M12 3v3m0 12v3M3 12h3m12 0h3M5.6 5.6l2.1 2.1m8.6 8.6 2.1 2.1m0-12.8-2.1 2.1M7.7 16.3l-2.1 2.1" />
    </svg>
  ),
  skip: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M4 5h16M4 12h10M4 19h13" />
    </svg>
  ),
};

function Status({ m, onRemove }: { m: LocalMedia; onRemove: (key: string) => void }) {
  return (
    <span className="picked">
      {m.fileName} · {m.error ? <span className="render-error">{m.error}</span> : m.id ? "ready" : `uploading ${m.progress}%`}{" "}
      <button
        type="button"
        className="link-btn"
        onClick={(e) => {
          e.preventDefault();
          onRemove(m.key);
        }}
      >
        remove
      </button>
    </span>
  );
}

function Locked({ icon, title, text, plan, loggedIn }: { icon: React.ReactNode; title: string; text: string; plan: string; loggedIn: boolean }) {
  const site = useSiteMode();
  return (
    <Link href={site.static ? "#pricing" : loggedIn ? "/#pricing" : "/signup?next=/%23pricing"} className="drop locked">
      {icon}
      <b>{title}</b>
      {text}
      <span className="lock">Part of {plan}</span>
    </Link>
  );
}

export function MediaTiles({ loggedIn, allowed, photos, clip, hasBrandAssets, onPhotos, onClip, onRemove, onSkip }: Props) {
  const skipped = photos.length === 0 && !clip;
  return (
    <div className="uploads">
      {allowed.clip ? (
        <label className={"drop" + (clip ? " on" : "")}>
          {Icon.clip}
          <b>Upload a clip</b>Mode B: your phone recording, framed and dressed up (MP4/MOV, up to 2 min)
          <input
            type="file"
            accept="video/mp4,video/quicktime,.mp4,.mov"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onClip(f);
              e.target.value = "";
            }}
          />
          {clip && <Status m={clip} onRemove={onRemove} />}
        </label>
      ) : (
        <Locked icon={Icon.clip} title="Upload a clip" text="Mode B: record yourself, we dress it up" plan="Executive" loggedIn={loggedIn} />
      )}

      {allowed.photo ? (
        <label className={"drop" + (photos.length ? " on" : "")}>
          {Icon.photo}
          <b>Upload photos</b>
          {`Office, events, product — one per reason, up to ${MAX_PHOTOS}`}
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple
            onChange={(e) => {
              onPhotos(Array.from(e.target.files ?? []));
              e.target.value = "";
            }}
          />
          {photos.map((m) => (
            <Status key={m.key} m={m} onRemove={onRemove} />
          ))}
        </label>
      ) : (
        <Locked icon={Icon.photo} title="Upload photos" text="Office, events, product — placed & animated for you" plan="Pro" loggedIn={loggedIn} />
      )}

      {allowed.logo ? (
        <Link href="/account" className={"drop" + (hasBrandAssets ? " on" : "")}>
          {Icon.brand}
          <b>Brand assets</b>
          {hasBrandAssets ? "Your logo / font are on. Change them in your account." : "Add your logo (and font on Executive) in your account."}
        </Link>
      ) : (
        <Locked icon={Icon.brand} title="Brand assets" text="Logo & fonts, applied across every scene" plan="Pro" loggedIn={loggedIn} />
      )}

      <button type="button" className={"drop" + (skipped ? " on" : "")} onClick={onSkip} aria-pressed={skipped}>
        {Icon.skip}
        <b>Or skip it</b>Pure motion graphics — no media required at all
      </button>
    </div>
  );
}
