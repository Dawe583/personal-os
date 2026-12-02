import type { DayKey, ID } from "./types";

export const MAX_DECISIONS = 500;
export const MAX_DECISION_TITLE = 200;
export const MAX_DECISION_TEXT = 1000;
export const NEXT_STEPS = ["continue", "adjust", "revert"] as const;

export interface DecisionPlan {
  question: string;
  options: [string, string];
  choice: 0 | 1;
  reason: string;
  experiment: string;
  forecast: string;
  criteria: string;
  reviewOn: DayKey;
  taskId?: ID;
}

export interface DecisionReview {
  result: string;
  learning: string;
  next: (typeof NEXT_STEPS)[number];
  reviewedAt: string;
}

export interface Decision extends DecisionPlan {
  id: ID;
  createdAt: string;
  review?: DecisionReview;
}

export function decisionHref(id: ID) {
  return `/decision-lab?decision=${encodeURIComponent(id)}`;
}

function record(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
}

const filled = (value: unknown, max: number): value is string =>
  typeof value === "string" && value.trim().length > 0 && value.length <= max;
const timestamp = (value: unknown): value is string => typeof value === "string" && value.length <= 30 && Number.isFinite(Date.parse(value));

function validDay(value: unknown) {
  if (typeof value !== "string" || !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function validDecisionPlan(value: unknown): value is DecisionPlan {
  const plan = record(value);
  if (!plan) return false;
  const { options } = plan;
  return filled(plan.question, MAX_DECISION_TITLE)
    && Array.isArray(options) && options.length === 2
    && filled(options[0], MAX_DECISION_TITLE) && filled(options[1], MAX_DECISION_TITLE)
    && options[0].trim().toLowerCase() !== options[1].trim().toLowerCase()
    && (plan.choice === 0 || plan.choice === 1)
    && [plan.reason, plan.experiment, plan.forecast, plan.criteria].every((value) => filled(value, MAX_DECISION_TEXT))
    && validDay(plan.reviewOn)
    && (plan.taskId === undefined || filled(plan.taskId, 100));
}

function validDecisionReview(value: unknown): value is DecisionReview {
  const review = record(value);
  return !!review && filled(review.result, MAX_DECISION_TEXT) && filled(review.learning, MAX_DECISION_TEXT)
    && NEXT_STEPS.some((step) => step === review.next) && timestamp(review.reviewedAt);
}

export function validDecision(value: unknown): value is Decision {
  const item = record(value);
  return !!item && validDecisionPlan(item) && filled(item.id, 100) && timestamp(item.createdAt)
    && (item.review === undefined || (validDecisionReview(item.review) && Date.parse(item.review.reviewedAt) >= Date.parse(item.createdAt)));
}

export function startDecision(plan: DecisionPlan, id: ID, createdAt: string): Decision | undefined {
  const { question, options, choice, reason, experiment, forecast, criteria, reviewOn, taskId } = plan;
  const decision: Decision = {
    id, createdAt, question: question.trim(), options: [options[0].trim(), options[1].trim()], choice,
    reason: reason.trim(), experiment: experiment.trim(), forecast: forecast.trim(), criteria: criteria.trim(), reviewOn,
    ...(taskId ? { taskId } : {}),
  };
  return validDecision(decision) ? decision : undefined;
}

export function finishDecision(decision: Decision, input: Omit<DecisionReview, "reviewedAt">, reviewedAt: string): Decision | undefined {
  if (decision.review) return;
  const reviewed: Decision = {
    ...decision,
    review: { result: input.result.trim(), learning: input.learning.trim(), next: input.next, reviewedAt },
  };
  return validDecision(reviewed) ? reviewed : undefined;
}
