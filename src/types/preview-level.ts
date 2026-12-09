import type { DetectionLevel } from "../enums/detection-level";

export type PreviewLevel = Exclude<DetectionLevel, DetectionLevel.None>;
