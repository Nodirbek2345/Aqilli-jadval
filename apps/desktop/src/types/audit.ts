export interface AiAuditResult {
  quality: number;
  hardConflicts: number;
  softViolations: number;
  conflicts: string[];
  explanation: string | null;
  summary: string | null;
  keyIssues: string[];
  positiveAspects: string[];
  recommendations?: string[];
}

export interface SimulationResult {
  quality: number;
  hardConflicts: number;
  softViolations: number;
  scoreDelta: number;
}
