// The launch film — 03-LAUNCH-FILM-SCRIPT.md, word for word.
// The 10 reasons are fixed. The intro and outro are templated from the questionnaire.
import { SCENE_MS } from "./tokens";

export type Tone =
  | "Confident & direct"
  | "Warm & encouraging"
  | "Bold & contrarian"
  | "Calm & authoritative";

export const TONES: Tone[] = [
  "Confident & direct",
  "Warm & encouraging",
  "Bold & contrarian",
  "Calm & authoritative",
];

export type Questionnaire = {
  name: string;
  role: string;
  topic: string;
  tone: Tone;
  strongestPoint?: string;
};

export const LAUNCH_DEFAULTS: Questionnaire = {
  name: "Gayan",
  role: "Executive & founder",
  topic: "10 reasons to build a personal brand — no camera needed",
  tone: "Confident & direct",
  strongestPoint:
    "People Google you before they ever meet you. Your brand is already talking — make sure it says the right thing.",
};

export const REASONS: { t: string; d: string }[] = [
  { t: "Your ideas travel without you", d: "A sharp post or video keeps making your case in rooms you're not in — while you're in meetings, on planes, asleep." },
  { t: "Authority before the meeting", d: "People Google you before they meet you. A visible body of thinking means the room trusts you before you say a word." },
  { t: "Trust, built at scale", d: "Showing up consistently with useful thinking compounds into credibility no business card can buy." },
  { t: "Zero camera anxiety", d: "No lights, no retakes, no performing. Your words carry the weight — the graphics do the showing off." },
  { t: "One thought, a week of content", d: "A single idea becomes a video, clips, quotes and posts. Brain-dump once; the system multiplies it." },
  { t: "Opportunities come to you", d: "Speaking invites, board seats, partnerships and media — they go to the names people already recognise." },
  { t: "Your network works 24/7", d: "Every piece of content is a tireless ambassador, opening conversations while you focus on the actual work." },
  { t: "Thought leadership compounds", d: "Each video joins a growing archive of your thinking — an asset that appreciates instead of expiring." },
  { t: "Great people want to follow you", d: "Visible leaders attract talent and clients who already believe in how they think before the first call." },
  { t: "A legacy beyond the job title", d: "Titles change and roles end. A personal brand built on your ideas stays yours, wherever you go next." },
];

/** A run of title text; `hl` marks a highlighter span. */
export type TitlePart = { text: string; hl?: "green" | "orange" };

export type Scene = {
  index: number; // 0–11
  kind: "intro" | "reason" | "outro";
  reasonNumber?: number; // 1–10
  kicker?: string;
  title: TitlePart[];
  body: string;
  durationMs: number;
};

export const RENDER_STEPS = [
  "Reading your answers & script",
  "Laying out kinetic type scenes",
  "Applying your colour palette",
  "Animating transitions & captions",
  "Exporting MP4 (vertical + wide)",
] as const;

export function buildScenes(q: Partial<Questionnaire>): Scene[] {
  const name = (q.name ?? "").trim() || "You";
  const point = (q.strongestPoint ?? "").trim();

  const intro: Scene = {
    index: 0,
    kind: "intro",
    kicker: "For executives & experts",
    title: [
      { text: "Build your " },
      { text: "personal brand", hl: "green" },
      { text: " — without ever talking to a " },
      { text: "camera", hl: "orange" },
    ],
    body: "10 reasons your thoughts deserve the spotlight, even if you don't. The launch film for Presence, by Wellnox Studio.",
    durationMs: SCENE_MS,
  };

  const reasons: Scene[] = REASONS.map((r, i) => {
    const first = r.t.split(" ")[0];
    return {
      index: i + 1,
      kind: "reason",
      reasonNumber: i + 1,
      // Odd reasons green, even reasons orange. First word highlighted.
      title: [{ text: first, hl: i % 2 === 0 ? "green" : "orange" }, { text: r.t.slice(first.length) }],
      body: r.d,
      durationMs: SCENE_MS,
    };
  });

  const outro: Scene = {
    index: 11,
    kind: "outro",
    kicker: "Presence · by Wellnox Studio",
    title: [
      { text: "Your expertise is " },
      { text: "already", hl: "green" },
      { text: ` the content, ${name}.` },
    ],
    body:
      (point ? point + " " : "") +
      "Be Presence. Be Present. Be There. — Pick your colours, answer five questions, hit generate. We'll handle the camera-shy part.",
    durationMs: SCENE_MS,
  };

  return [intro, ...reasons, outro];
}

/** presence_{topic-slug}.mp4 */
export function fileNameFor(topic: string): string {
  const t = topic.trim();
  return (
    "presence_" +
    (t ? t.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) : "untitled") +
    ".mp4"
  );
}
