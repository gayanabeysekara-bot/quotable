// Remotion root: 12 scenes × 120 frames @ 30fps, 16:9 and 9:16.
import { Composition } from "remotion";
import { PresenceComposition, defaultPresenceProps, type PresenceProps } from "./PresenceComposition";
import { FPS, TOTAL_FRAMES } from "../lib/tokens";

const Wide = (p: PresenceProps) => <PresenceComposition {...p} format="wide" />;
const Vertical = (p: PresenceProps) => <PresenceComposition {...p} format="vertical" />;

export const RemotionRoot = () => (
  <>
    <Composition
      id="PresenceWide"
      component={Wide}
      durationInFrames={TOTAL_FRAMES}
      fps={FPS}
      width={1920}
      height={1080}
      defaultProps={defaultPresenceProps}
    />
    <Composition
      id="PresenceVertical"
      component={Vertical}
      durationInFrames={TOTAL_FRAMES}
      fps={FPS}
      width={1080}
      height={1920}
      defaultProps={defaultPresenceProps}
    />
  </>
);
