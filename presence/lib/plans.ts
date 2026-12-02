// Plans and Founding Member launch pricing. Change prices here only.
// No payments yet (01-PRD.md §9): paid plans collect waitlist sign-ups.
export type PlanId = "free" | "pro" | "executive";
export type Billing = "monthly" | "yearly";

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
      "“Made with Presence” end card",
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
      "Saved brand: name, role, palette, template",
      "Upload photos and your logo",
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
