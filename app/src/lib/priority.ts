import type { Priority } from "@/types/domain";

export function getPriority(urgencyScore: number): Priority {
  if (!Number.isFinite(urgencyScore) || urgencyScore < 0 || urgencyScore > 100) {
    throw new RangeError("Urgency score must be a finite number from 0 to 100.");
  }

  if (urgencyScore < 30) return "Low";
  if (urgencyScore < 60) return "Medium";
  if (urgencyScore < 90) return "High";
  return "Critical";
}
