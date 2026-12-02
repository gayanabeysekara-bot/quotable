// Remotion composition: renders the SAME <Stage> component as the web player.
import { useEffect, useState } from "react";
import { AbsoluteFill, Img, Loop, OffthreadVideo, continueRender, delayRender, useCurrentFrame, useVideoConfig } from "remotion";
import "./fonts";
import { Stage, STAGE_SIZE, type StageMedia } from "../components/Stage";
import { buildScenes, LAUNCH_DEFAULTS, type Questionnaire } from "../lib/script";
import { PALETTES, type PaletteId } from "../lib/palettes";
import type { Format, TemplateId } from "../lib/templates";
import { SCENE_FRAMES } from "../lib/tokens";

export type PresenceProps = {
  questionnaire: Questionnaire;
  palette: PaletteId;
  template: TemplateId;
  watermark?: boolean;
  /** Photo URLs; photo i goes on reason scene i+1. */
  photos?: string[];
  /** Mode B clip; plays through the whole film, looping if shorter. */
  clip?: { url: string; durationInFrames: number } | null;
  logoUrl?: string | null;
  fontUrl?: string | null;
};

export const defaultPresenceProps: PresenceProps = {
  questionnaire: LAUNCH_DEFAULTS,
  palette: "green",
  template: "kinetic",
};

export const BRAND_FONT_FAMILY = "PresenceBrandFont";

/** Loads the brand font before the first frame is captured. */
function useBrandFont(url: string | null | undefined) {
  const [handle] = useState(() => (url ? delayRender("Loading brand font") : null));
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!url || handle == null) return;
    const face = new FontFace(BRAND_FONT_FAMILY, `url("${url}")`);
    face
      .load()
      .then((f) => {
        document.fonts.add(f);
        setReady(true);
      })
      .catch((e) => console.error("Brand font failed, using Archivo", e))
      .finally(() => continueRender(handle));
  }, [url, handle]);
  return ready ? BRAND_FONT_FAMILY : null;
}

export function PresenceComposition(props: PresenceProps & { format: Format }) {
  const { questionnaire, palette, template, format, watermark, photos, clip, logoUrl, fontUrl } = props;
  const frame = useCurrentFrame();
  const { fps, width } = useVideoConfig();
  const headlineFont = useBrandFont(fontUrl);
  const scenes = buildScenes(questionnaire);
  const idx = Math.min(scenes.length - 1, Math.floor(frame / SCENE_FRAMES));
  const scene = scenes[idx];
  const entranceMs = ((frame - idx * SCENE_FRAMES) / fps) * 1000;
  const scale = width / STAGE_SIZE[format].w;

  let media: StageMedia | null = null;
  if (clip) {
    media = {
      kind: "clip",
      node: (
        <Loop durationInFrames={Math.max(1, clip.durationInFrames)}>
          <OffthreadVideo src={clip.url} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
        </Loop>
      ),
    };
  } else if (scene.kind === "reason" && photos?.[scene.index - 1]) {
    media = {
      kind: "photo",
      node: <Img src={photos[scene.index - 1]} style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />,
    };
  }

  return (
    <AbsoluteFill style={{ background: "#ffffff" }}>
      <div style={{ transform: `scale(${scale})`, transformOrigin: "0 0" }}>
        <Stage
          scene={scene}
          entranceMs={entranceMs}
          palette={PALETTES[palette] ?? PALETTES.green}
          template={template}
          format={format}
          media={media}
          lowerThird={clip ? { name: questionnaire.name, role: questionnaire.role } : null}
          logo={logoUrl ? <Img src={logoUrl} style={{ maxHeight: 40, maxWidth: 200, objectFit: "contain" }} /> : null}
          headlineFont={headlineFont}
          watermark={watermark}
        />
      </div>
    </AbsoluteFill>
  );
}
