import type { FundamentalPeriodType } from "./fundamentals";

export type AnalysisAction = "analyze" | "chat" | "review" | "quiz" | "grade_quiz" | "debate" | "committee";
export type WebSearchMode = "auto" | "on" | "off";
export type WebSource = {
  title: string;
  url: string;
  domain: string;
};
export type Evidence = {
  id: string;
  label: string;
  value: number | string | null;
  unit: string;
  period?: string;
  origin: "published" | "calculated" | "provider" | "coverage" | "personal" | "news" | "macro";
};
export type AnalysisSnapshot = {
  coreVersion?: string;
  id: string;
  ticker: string;
  symbol: string;
  name: string;
  period: FundamentalPeriodType;
  retrievedAt: string | null;
  createdAt: string;
  facts: Evidence[];
};
export type AnalysisStatement = {
  text: string;
  kind: "interpretation" | "hypothesis" | "limitation";
  evidenceIds: string[];
};
export type SectionKey = "fortalezas" | "riesgos" | "comprobar" | "limites"
  | "respaldado" | "sin_demostrar" | "contradicciones" | "omisiones" | "mejoras" | "respuesta"
  | "preguntas" | "aciertos" | "correcciones"
  | "alcista" | "bajista" | "veredicto"
  | "calidad" | "crecimiento" | "margen_seguridad";
export type QuizSubmission = {
  questions: string[];
  answers: string[];
};
export type AnalysisAnswer = {
  summary: AnalysisStatement;
  sections: Array<{ key: SectionKey; items: AnalysisStatement[] }>;
};
export type SavedThesis = {
  notes: { reason: string; advantage: string; watch: string; invalidate: string };
  updatedAt: string;
};
export type AnalysisTurn = {
  action: AnalysisAction;
  question?: string;
  quizSubmission?: QuizSubmission;
  answer: AnalysisAnswer;
  webSearchUsed?: boolean;
  webSources?: WebSource[];
  createdAt: string;
};
export type AnalysisResponse = {
  expiresAt?: number;
  persistenceNotice?: string;
  sessionId: string;
  snapshot: AnalysisSnapshot;
  turn: AnalysisTurn;
  model: string;
  thesisIncluded: boolean;
};
