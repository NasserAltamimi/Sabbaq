export type Answer = { question_id: string; option_id: string };
export type Plan = {
  id: string;
  name: string;
  operator: string;
  price: number;
  gb: number;
  days: number;
  kind?: "prepaid" | "postpaid" | "data";
  calls: string;
  international: string;
  social: string;
  note: string;
  url: string;
  audience: "resident" | "visitor";
  approx: boolean;
  traits: Record<string, number>;
};
export type Question = {
  id: string;
  text: string;
  options: {
    id: string;
    label: string;
    traits: Record<string, number>;
    next: string | null;
  }[];
};
export type Payload = Record<string, string | number | string[]>;
export type TrackedEvent = {
  session_id: string;
  seq: number;
  ts: string;
  type: string;
  screen: string;
  payload: Payload;
};
export type Ranking = {
  planId: string;
  score: number;
  match: number;
  reasons: string[];
};
export type Excluded = { planId: string; reason: string };
export type Impact = { seq: number; deltas: Record<string, number> };
export type Persona = {
  title: string;
  description: string;
  confidence: number;
};
export type SessionScore = {
  traits: Record<string, number>;
  ranking: Ranking[];
  excluded: Excluded[];
  impacts: Impact[];
  persona: Persona;
  explanations: string[];
  priceInterest?: { center: number; low: number; high: number; plans: number };
  rankingSource?: "xgboost" | "hybrid";
};
export const readable = (key: string) => key.replaceAll("_", " ");
