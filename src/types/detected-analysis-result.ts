import type { DetectionLevel } from "../enums/detection-level";

export interface DetectedAnalysisResult {
	level: Exclude<DetectionLevel, DetectionLevel.None>;
	reasons: string[];
	score: number;
}
