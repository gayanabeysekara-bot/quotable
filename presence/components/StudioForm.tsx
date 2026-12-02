"use client";

// Studio: palette, template, questionnaire, optional media, Generate.
import type { ReactNode } from "react";
import { PalettePicker } from "./PalettePicker";
import { TemplatePicker } from "./TemplatePicker";
import { TONES, type Questionnaire, type Tone } from "@/lib/script";
import type { PaletteId } from "@/lib/palettes";
import type { TemplateId } from "@/lib/templates";

type Props = {
  palette: PaletteId;
  onPalette: (p: PaletteId) => void;
  template: TemplateId;
  onTemplate: (t: TemplateId) => void;
  answers: Questionnaire;
  onAnswers: (q: Questionnaire) => void;
  onGenerate: () => void;
  generating: boolean;
  /** Step 4 tiles (uploads), built by the parent. */
  media: ReactNode;
  /** e.g. "2 of 3 videos left this month" */
  quotaNote: string;
};

export function StudioForm({ palette, onPalette, template, onTemplate, answers, onAnswers, onGenerate, generating, media, quotaNote }: Props) {
  const set = (k: keyof Questionnaire) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    onAnswers({ ...answers, [k]: e.target.value });

  return (
    <div className="studio">
      <div className="panel">
        <h3>1 · Colour palette</h3>
        <p className="hint">White stage, highlighter energy. Pick the contrast pair that feels like you.</p>
        <PalettePicker value={palette} onChange={onPalette} />
        <h3 style={{ marginTop: 22 }}>2 · Style</h3>
        <p className="hint">Six styles. Each changes the whole film — layout, motion and look.</p>
        <TemplatePicker value={template} onChange={onTemplate} />
      </div>

      <div className="panel">
        <h3>3 · Your idea</h3>
        <p className="hint">A short questionnaire turns a brain dump into a script. These answers feed the film above.</p>
        <form onSubmit={(e) => e.preventDefault()}>
          <div className="field">
            <label htmlFor="fName">Your name</label>
            <input id="fName" type="text" value={answers.name} onChange={set("name")} autoComplete="name" />
          </div>
          <div className="field">
            <label htmlFor="fRole">Your role</label>
            <input id="fRole" type="text" value={answers.role} onChange={set("role")} />
          </div>
          <div className="field">
            <label htmlFor="fTopic">Video topic</label>
            <input id="fTopic" type="text" value={answers.topic} onChange={set("topic")} />
          </div>
          <div className="field">
            <label htmlFor="fTone">Tone</label>
            <select id="fTone" value={answers.tone} onChange={(e) => onAnswers({ ...answers, tone: e.target.value as Tone })}>
              {TONES.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="fPoint">Your strongest point (optional)</label>
            <textarea id="fPoint" value={answers.strongestPoint ?? ""} onChange={set("strongestPoint")} />
          </div>
        </form>
      </div>

      <div className="panel">
        <h3>4 · Add media (optional)</h3>
        <p className="hint">Drop clips or photos into scenes — or stay 100% faceless. The engine animates around whatever you give it.</p>
        {media}
        <div className="generate-row">
          <button className="btn accent" onClick={onGenerate} disabled={generating} style={{ fontSize: "1rem", padding: "13px 22px" }}>
            <svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l2.2 6.6L21 11l-6.8 2.4L12 20l-2.2-6.6L3 11l6.8-2.4z" /></svg>
            {generating ? "Rendering…" : "Generate my video"}
          </button>
          <span className="note">{quotaNote}</span>
        </div>
        <p className="hint" style={{ marginTop: 16 }}>
          Generate renders the film you see above — same scene code — in the cloud, as two MP4s: 16:9 for LinkedIn and YouTube, 9:16 for Shorts and Reels.
        </p>
      </div>
    </div>
  );
}
