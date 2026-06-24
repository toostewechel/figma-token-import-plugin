import { TokenBundle } from "@typings/bundle";
import { PlanSummary } from "@typings/plan";

export enum MessageType {
  PlanRequest = "PLAN_REQUEST", // UI -> sandbox: here is the parsed bundle
  PlanReady = "PLAN_READY", // sandbox -> UI: preview summary + warnings
  ApplyRequest = "APPLY_REQUEST", // UI -> sandbox: apply the cached plan
  ApplyDone = "APPLY_DONE", // sandbox -> UI: result report
  Error = "ERROR", // sandbox -> UI: fatal error message
}

// UI -> sandbox
export interface PlanRequestPayload {
  bundle: TokenBundle;
}
// sandbox -> UI
export interface PlanReadyPayload {
  summary: PlanSummary;
  warnings: string[];
}
// sandbox -> UI
export interface ApplyDonePayload {
  updated: number;
  created: number;
  skipped: number;
  failed: { tokenName: string; mode: string; message: string }[];
}
// sandbox -> UI
export interface ErrorPayload {
  message: string;
}
