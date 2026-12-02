export type TemplateId = "kinetic" | "editorial";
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
];

export function isTemplateId(v: unknown): v is TemplateId {
  return v === "kinetic" || v === "editorial";
}
