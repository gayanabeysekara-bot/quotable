// Remotion composition: renders the SAME <Stage> component as the web player.
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import "./fonts";
import { Stage, STAGE_SIZE } from "../components/Stage";
import { buildScenes, LAUNCH_DEFAULTS, type Questionnaire } from "../lib/script";
import { PALETTES, type PaletteId } from "../lib/palettes";
import type { Format, TemplateId } from "../lib/templates";
import { SCENE_FRAMES } from "../lib/tokens";

export type PresenceProps = {
  questionnaire: Questionnaire;
  palette: PaletteId;
  template: TemplateId;
};

export const defaultPresenceProps: PresenceProps = {
  questionnaire: LAUNCH_DEFAULTS,
  palette: "green",
  template: "kinetic",
};

export function PresenceComposition({ questionnaire, palette, template, format }: PresenceProps & { format: Format }) {
  const frame = useCurrentFrame();
  const { fps, width } = useVideoConfig();
  const scenes = buildScenes(questionnaire);
  const idx = Math.min(scenes.length - 1, Math.floor(frame / SCENE_FRAMES));
  const entranceMs = ((frame - idx * SCENE_FRAMES) / fps) * 1000;
  const scale = width / STAGE_SIZE[format].w;

  return (
    <AbsoluteFill style={{ background: "#ffffff" }}>
      <div style={{ transform: `scale(${scale})`, transformOrigin: "0 0" }}>
        <Stage
          scene={scenes[idx]}
          entranceMs={entranceMs}
          palette={PALETTES[palette] ?? PALETTES.green}
          template={template}
          format={format}
        />
      </div>
    </AbsoluteFill>
  );
}
