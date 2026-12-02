export type TemplateId = "kinetic" | "editorial" | "whiteboard" | "datastory" | "shapemorph" | "particles";
export type Format = "wide" | "vertical";

export const TEMPLATES: { id: TemplateId; label: string; description: string }[] = [
  {
    id: "kinetic",
    label: "Kinetic Type",
    description: "Words slam, slide and highlight centre-stage. Maximum scroll-stopping energy.",
  },
  {
    id: "editorial",
    label: "Editorial",
    description: "Magazine-style, left-aligned, numbered chapters. Quiet authority for board-level audiences.",
  },
  {
    id: "whiteboard",
    label: "Whiteboard",
    description: "Your points written on in marker, underlined and doodled as they land. The trusted-explainer feel.",
  },
  {
    id: "datastory",
    label: "Data Story",
    description: "Graph paper, a growing bar chart and a running timeline. For leaders who think in numbers.",
  },
  {
    id: "shapemorph",
    label: "Shape Morph",
    description: "One bold shape morphs behind your words, scene to scene. Minimal, calm, premium.",
  },
  {
    id: "particles",
    label: "Particles",
    description: "A dark stage where a swirling sphere of light frames each idea. The keynote look.",
  },
];

export const TEMPLATE_IDS = TEMPLATES.map((t) => t.id);

export function isTemplateId(v: unknown): v is TemplateId {
  return typeof v === "string" && (TEMPLATE_IDS as string[]).includes(v);
}
