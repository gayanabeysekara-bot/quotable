"use client";
import { TEMPLATES, type TemplateId } from "@/lib/templates";

const THUMBS: Record<TemplateId, React.ReactNode> = {
  kinetic: (
    <>
      <i style={{ left: 8, top: 14, width: 40, height: 9, background: "#0a0a0a" }} />
      <i style={{ left: 8, top: 28, width: 26, height: 9, background: "#3dff7a" }} />
      <i style={{ right: 6, top: 6, width: 16, height: 16, borderRadius: "50%", background: "#ffb03a" }} />
    </>
  ),
  editorial: (
    <>
      <i style={{ left: 8, top: 10, width: 30, height: 7, background: "#0a0a0a" }} />
      <i style={{ left: 8, top: 22, width: 44, height: 5, background: "#d4d4d8" }} />
      <i style={{ left: 8, top: 31, width: 38, height: 5, background: "#d4d4d8" }} />
      <i style={{ left: 8, top: 42, width: 18, height: 5, background: "#ff5c00" }} />
    </>
  ),
};

export function TemplatePicker({ value, onChange }: { value: TemplateId; onChange: (t: TemplateId) => void }) {
  return (
    <div className="tpls" role="radiogroup" aria-label="Template">
      {TEMPLATES.map((t) => (
        <button
          key={t.id}
          role="radio"
          aria-checked={value === t.id}
          className={"tpl" + (value === t.id ? " on" : "")}
          onClick={() => onChange(t.id)}
        >
          <span className="thumb">{THUMBS[t.id]}</span>
          <span>
            <b>{t.label}</b>
            <span>{t.description}</span>
          </span>
        </button>
      ))}
    </div>
  );
}
