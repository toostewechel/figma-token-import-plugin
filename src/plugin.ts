import { MessageType, PlanRequestPayload } from "@typings/messageType";
import { Plan } from "@typings/plan";
import { parseBundle } from "@parsers/bundleParser";
import { planImport, applyPlan } from "@importers/variableImporter";

figma.showUI(__html__, { themeColors: true, width: 460, height: 600 });

// The plan previewed in PLAN_READY is cached here so APPLY_REQUEST executes
// exactly what the user confirmed. A new PLAN_REQUEST replaces it.
let cachedPlan: Plan | null = null;

figma.ui.onmessage = async (msg: { type: MessageType; payload?: unknown }) => {
  try {
    if (msg.type === MessageType.PlanRequest) {
      const { bundle } = msg.payload as PlanRequestPayload;
      const parsed = parseBundle(bundle); // throws on invalid input
      cachedPlan = await planImport(parsed);
      figma.ui.postMessage({
        type: MessageType.PlanReady,
        payload: { summary: cachedPlan.summary, warnings: cachedPlan.warnings },
      });
      return;
    }

    if (msg.type === MessageType.ApplyRequest) {
      if (!cachedPlan) {
        figma.ui.postMessage({ type: MessageType.Error, payload: { message: "No plan to apply. Parse a bundle first." } });
        return;
      }
      const report = await applyPlan(cachedPlan);
      cachedPlan = null;
      figma.ui.postMessage({ type: MessageType.ApplyDone, payload: report });
      return;
    }
  } catch (e) {
    figma.ui.postMessage({ type: MessageType.Error, payload: { message: e instanceof Error ? e.message : String(e) } });
  }
};
