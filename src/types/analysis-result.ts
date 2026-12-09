import type { DetectionLevel } from "../enums/detection-level";

export interface AnalysisResult {
	level: DetectionLevel;
	reasons: string[];
	score: number;
}
