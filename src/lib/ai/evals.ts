import type { ID } from "../types";
import { uid } from "../utils";
import { AI_AREAS, AI_PROVIDER_IDS, type AiArea, type AiTask } from "./policy";

/** One judged AI output: approved, edited or rejected. The exact prompt stays on this device. */
export interface AiExample {
  id: ID;
  task: AiTask;
  area: AiArea;
  provider: string;
  model: string;
  /** The exact prompt sent, stored only on this device. */
  input: string;
  output: string;
  outcome: "approved" | "edited" | "rejected";
  /** The user's edited version, when they changed the draft. */
  final?: string;
  createdAt: string;
}

export const MAX_AI_EXAMPLES = 500;
export const MAX_EXAMPLE_INPUT = 6000;
export const MAX_EXAMPLE_TEXT = 8000;
export const COMPARE_EXAMPLE_LIMIT = 20;

export const AI_OUTCOMES = ["approved", "edited", "rejected"] as const;

const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** Prompts end with the task's source facts; an overlong input keeps its head AND tail so a rerun still has context. */
function truncateMiddle(text: string, max: number): string {
  if (text.length <= max) return text;
  const half = Math.floor((max - 12) / 2);
  return `${text.slice(0, half)}\n\n[…]\n\n${text.slice(-half)}`;
}
const str = (v: unknown, max: number): v is string => typeof v === "string" && v.length <= max && !v.includes("\0");
const iso = (v: unknown): v is string => str(v, 40) && Number.isFinite(Date.parse(v));

export function validAiExample(v: unknown): v is AiExample {
  return obj(v) && str(v.id, 100) && !!v.id && str(v.task, 60) && !!v.task
    && (AI_AREAS as readonly string[]).includes(v.area as string)
    && str(v.provider, 40) && !!v.provider && str(v.model, 200)
    && str(v.input, MAX_EXAMPLE_INPUT) && str(v.output, MAX_EXAMPLE_TEXT)
    && (AI_OUTCOMES as readonly string[]).includes(v.outcome as string)
    && (v.final === undefined || str(v.final, MAX_EXAMPLE_TEXT))
    && iso(v.createdAt);
}

/** Appends an example; the oldest drop once the cap is hit. */
export function addAiExample(list: AiExample[], input: Omit<AiExample, "id" | "createdAt">, now: string = new Date().toISOString()): AiExample[] {
  const example: AiExample = {
    ...input,
    input: truncateMiddle(input.input, MAX_EXAMPLE_INPUT),
    output: input.output.slice(0, MAX_EXAMPLE_TEXT),
    ...(input.final !== undefined ? { final: input.final.slice(0, MAX_EXAMPLE_TEXT) } : {}),
    id: uid(),
    createdAt: now,
  };
  if (!validAiExample(example)) return list;
  return [...list, example].slice(-MAX_AI_EXAMPLES);
}

export interface ExampleScore {
  task: AiTask;
  provider: string;
  total: number;
  approved: number;
  edited: number;
  rejected: number;
  /** Approved + edited (kept with changes) share. */
  kept: number;
}

/** Acceptance rate grouped by task and provider, newest last. */
export function exampleScores(examples: AiExample[]): ExampleScore[] {
  const groups = new Map<string, ExampleScore>();
  for (const e of examples) {
    const key = `${e.task}${e.provider}`;
    const g = groups.get(key) ?? { task: e.task, provider: e.provider, total: 0, approved: 0, edited: 0, rejected: 0, kept: 0 };
    g.total += 1;
    g[e.outcome] += 1;
    if (e.outcome !== "rejected") g.kept += 1;
    groups.set(key, g);
  }
  return [...groups.values()].sort((a, b) => b.total - a.total || a.task.localeCompare(b.task) || a.provider.localeCompare(b.provider));
}

/** Up to `limit` examples eligible for a blind compare, newest first. */
export function compareCandidates(examples: AiExample[], limit = COMPARE_EXAMPLE_LIMIT): AiExample[] {
  return [...examples].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, limit);
}

/** Shuffles deterministically enough for a blind review (Fisher–Yates). */
export function shuffled<T>(list: T[], rand: () => number = Math.random): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export interface ComparePair {
  example: AiExample;
  a: { provider: string; text: string };
  b: { provider: string; text: string };
}

export interface CompareResult {
  aWins: number;
  bWins: number;
  ties: number;
  total: number;
}

export function scoreCompare(results: ("a" | "b" | "tie")[]): CompareResult {
  return {
    aWins: results.filter((r) => r === "a").length,
    bWins: results.filter((r) => r === "b").length,
    ties: results.filter((r) => r === "tie").length,
    total: results.length,
  };
}

export { AI_PROVIDER_IDS };
