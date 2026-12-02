"use client";

// Studio: palette, template, questionnaire, optional media, Generate.
import { useState } from "react";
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
};

type Tile = { key: string; title: string; text: string; accept?: string; multiple?: boolean; icon: React.ReactNode };

const TILES: Tile[] = [
  {
    key: "clip", title: "Upload a clip", text: "Talking-head or B-roll for chosen scenes", accept: "video/mp4,video/quicktime",
    icon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 16V4m0 0 4 4m-4-4L8 8" /><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" /></svg>,
  },
  {
    key: "photo", title: "Upload photos", text: "Office, events, product — placed & animated for you", accept: "image/*", multiple: true,
    icon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="5" width="18" height="14" rx="2" /><circle cx="9" cy="10" r="1.6" /><path d="m4 18 5-5 3 3 3-3 5 5" /></svg>,
  },
  {
    key: "brand", title: "Brand assets", text: "Logo & fonts, applied across every scene", accept: "image/*,.ttf,.otf,.woff,.woff2", multiple: true,
    icon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 3v3m0 12v3M3 12h3m12 0h3M5.6 5.6l2.1 2.1m8.6 8.6 2.1 2.1m0-12.8-2.1 2.1M7.7 16.3l-2.1 2.1" /></svg>,
  },
];

export function StudioForm({ palette, onPalette, template, onTemplate, answers, onAnswers, onGenerate, generating }: Props) {
  const [picked, setPicked] = useState<Record<string, string[]>>({});
  const set = (k: keyof Questionnaire) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    onAnswers({ ...answers, [k]: e.target.value });
  const skipped = Object.values(picked).every((v) => v.length === 0);

  return (
    <div className="studio">
      <div className="panel">
        <h3>1 · Colour palette</h3>
        <p className="hint">White stage, highlighter energy. Pick the contrast pair that feels like you.</p>
        <PalettePicker value={palette} onChange={onPalette} />
        <h3 style={{ marginTop: 22 }}>2 · Template</h3>
        <p className="hint">Two launch templates. More land in the template library later.</p>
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
        <div className="uploads">
          {TILES.map((t) => {
            const files = picked[t.key] ?? [];
            return (
              <label key={t.key} className={"drop" + (files.length ? " on" : "")}>
                {t.icon}
                <b>{t.title}</b>
                {t.text}
                <input
                  type="file"
                  accept={t.accept}
                  multiple={t.multiple}
                  onChange={(e) => setPicked({ ...picked, [t.key]: Array.from(e.target.files ?? []).map((f) => f.name) })}
                />
                {files.length > 0 && <span className="picked">{files.join(", ")}</span>}
              </label>
            );
          })}
          <button
            type="button"
            className={"drop" + (skipped ? " on" : "")}
            onClick={() => setPicked({})}
            aria-pressed={skipped}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 5h16M4 12h10M4 19h13" /></svg>
            <b>Or skip it</b>Pure motion graphics — no media required at all
          </button>
        </div>
        <div className="generate-row">
          <button className="btn accent" onClick={onGenerate} disabled={generating} style={{ fontSize: "1rem", padding: "13px 22px" }}>
            <svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l2.2 6.6L21 11l-6.8 2.4L12 20l-2.2-6.6L3 11l6.8-2.4z" /></svg>
            {generating ? "Rendering…" : "Generate my video"}
          </button>
          <span className="note">One video per render · 48 seconds · 9:16 + 16:9</span>
        </div>
        <p className="hint" style={{ marginTop: 16 }}>
          Generate sends the job to the render worker: the same scene code you see above, rendered with Remotion + FFmpeg into two MP4s. Media uploads are picked here but not yet sent — v1 renders are pure motion graphics.
        </p>
      </div>
    </div>
  );
}
