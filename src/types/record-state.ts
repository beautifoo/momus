import type { DetectionLevel } from "../enums/detection-level";

export interface RecordState {
	badge: HTMLElement | null;
	dimTarget: Element | null;
	fingerprint: string;
	level: DetectionLevel;
	textEl: Element | null;
}
