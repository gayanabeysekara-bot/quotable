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
  whiteboard: (
    <svg viewBox="0 0 74 52" width="100%" height="100%" style={{ position: "absolute", inset: 0, background: "#f8f8f4" }}>
      <path d="M8 18 q6 -6 12 0 t12 0 t12 0" fill="none" stroke="#1d2433" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M8 30 h28" stroke="#3dff7a" strokeWidth="4" strokeLinecap="round" />
      <path d="M50 10 c10 -2 14 6 12 14 M57 20 l5 5 l4 -6" fill="none" stroke="#00c853" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      <ellipse cx="14" cy="42" rx="9" ry="5" fill="none" stroke="#ffb03a" strokeWidth="2.2" />
    </svg>
  ),
  datastory: (
    <svg viewBox="0 0 74 52" width="100%" height="100%" style={{ position: "absolute", inset: 0, background: "#f8f9fb" }}>
      <path d="M0 13h74M0 26h74M0 39h74M18 0v52M37 0v52M56 0v52" stroke="#e3e8ee" strokeWidth="1" />
      {[12, 17, 15, 22, 28].map((hgt, i) => (
        <rect key={i} x={10 + i * 11} y={42 - hgt} width="7" height={hgt} rx="1.5" fill={i === 4 ? "#00c853" : "#0a0a0a"} />
      ))}
      <path d="M6 47h62" stroke="#0a0a0a" strokeWidth="1.5" />
    </svg>
  ),
  shapemorph: (
    <svg viewBox="0 0 74 52" width="100%" height="100%" style={{ position: "absolute", inset: 0 }}>
      <path d="M37 6 C52 6 62 16 58 28 C55 40 46 47 35 46 C22 45 13 37 14 25 C15 13 25 6 37 6Z" fill="#3dff7a" opacity="0.6" />
      <rect x="22" y="22" width="30" height="5" fill="#0a0a0a" />
      <circle cx="62" cy="12" r="3.5" fill="#0a0a0a" />
    </svg>
  ),
  particles: (
    <svg viewBox="0 0 74 52" width="100%" height="100%" style={{ position: "absolute", inset: 0, background: "#0c0f15" }}>
      <ellipse cx="37" cy="26" rx="30" ry="9" fill="none" stroke="#3dff7a" strokeWidth="1.4" strokeDasharray="1 3" strokeLinecap="round" />
      <ellipse cx="37" cy="26" rx="26" ry="7" fill="none" stroke="#ffffff" strokeWidth="1.2" strokeDasharray="1 4" strokeLinecap="round" opacity="0.7" />
      <rect x="24" y="23" width="26" height="5" fill="#f5f7fa" />
    </svg>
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
