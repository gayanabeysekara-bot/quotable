// Plans, Founding Member launch pricing and per-plan limits. Change prices here only.
// Paid checkout is switched on by STRIPE_SECRET_KEY; without it, paid plans collect
// waitlist sign-ups (01-PRD.md §9).
export type PlanId = "free" | "pro" | "executive";
export type Billing = "monthly" | "yearly";

/** What each plan is allowed to do. Enforced on the server. */
export type UploadKind = "photo" | "logo" | "clip" | "font";
export type PlanLimits = {
  rendersPerMonth: number;
  watermark: boolean;
  retentionDays: number | null; // null = keep forever
  uploads: Record<UploadKind, boolean>;
  priority: number; // higher renders first
};

export const PLAN_LIMITS: Record<PlanId, PlanLimits> = {
  free: {
    rendersPerMonth: 3,
    watermark: true,
    retentionDays: 7,
    uploads: { photo: false, logo: false, clip: false, font: false },
    priority: 0,
  },
  pro: {
    rendersPerMonth: 20,
    watermark: false,
    retentionDays: null,
    uploads: { photo: true, logo: true, clip: false, font: false },
    priority: 1,
  },
  executive: {
    rendersPerMonth: 60,
    watermark: false,
    retentionDays: null,
    uploads: { photo: true, logo: true, clip: true, font: true },
    priority: 2,
  },
};

export const PLAN_NAMES: Record<PlanId, string> = { free: "Free", pro: "Pro", executive: "Executive" };

export function isPlanId(v: unknown): v is PlanId {
  return v === "free" || v === "pro" || v === "executive";
}

/** The cheapest plan that unlocks an upload kind — for upgrade prompts. */
export function planFor(kind: UploadKind): PlanId {
  return PLAN_LIMITS.pro.uploads[kind] ? "pro" : "executive";
}

export type Plan = {
  id: PlanId;
  name: string;
  tagline: string;
  /** Regular price, shown crossed out. null for Free. */
  regular: { monthly: number; yearly: number } | null;
  /** Founding Member price, locked for life. */
  founding: { monthly: number; yearly: number };
  featured?: boolean;
  features: string[];
};

export const FOUNDING_OFFER = {
  seats: 100,
  days: 90,
};

export const PLANS: Plan[] = [
  {
    id: "free",
    name: "Free",
    tagline: "Try it. See your thinking on screen.",
    regular: null,
    founding: { monthly: 0, yearly: 0 },
    features: [
      "3 videos a month",
      "16:9 + 9:16 MP4s, 1080p",
      "All 3 palettes, both templates",
      "Faceless motion graphics",
      "Saved brand: name, role and look",
      "“Made with Presence” on the end card",
      "Library kept for 7 days",
    ],
  },
  {
    id: "pro",
    name: "Pro",
    tagline: "One sharp post every working day.",
    regular: { monthly: 19, yearly: 190 },
    founding: { monthly: 9, yearly: 90 },
    featured: true,
    features: [
      "20 videos a month",
      "16:9 + 9:16 MP4s, 1080p",
      "No watermark",
      "Your photos placed in the scenes",
      "Your logo on every scene",
      "Unlimited library",
    ],
  },
  {
    id: "executive",
    name: "Executive",
    tagline: "Your full presence, on camera or off.",
    regular: { monthly: 49, yearly: 490 },
    founding: { monthly: 24, yearly: 240 },
    features: [
      "60 videos a month (fair use)",
      "Everything in Pro",
      "Mode B: record yourself, we dress it up",
      "Brand fonts across every scene",
      "Priority render queue",
      "New templates first; voiceover and captions when they land",
    ],
  },
];

/** Photos per video: one per reason scene. */
export const MAX_PHOTOS = 10;
