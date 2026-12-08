import { describe, expect, it } from "vitest";
import { campaignNextStep } from "./campaign-next-step";

const task = { id: "task-1", title: "Send radio follow-up", nextAction: null, dueDate: "2026-11-30", overdue: true };

describe("campaignNextStep", () => {
  it("never asks a completed or archived campaign to set a goal", () => {
    expect(campaignNextStep("completed", "", undefined)).toBeNull();
    expect(campaignNextStep(" Completed ", "  ", undefined)).toBeNull();
    expect(campaignNextStep("archived", "", undefined)).toBeNull();
  });

  it("asks open campaigns with a blank goal to set one", () => {
    expect(campaignNextStep(null, " \n", undefined)).toEqual({ kind: "goal" });
    expect(campaignNextStep("active", "", undefined)).toEqual({ kind: "goal" });
    expect(campaignNextStep("active", "Reach 40 stations", undefined)).toBeNull();
  });

  it("puts an open task ahead of a missing goal, including on closed campaigns", () => {
    expect(campaignNextStep("planning", "", task)).toEqual({ kind: "task", task });
    expect(campaignNextStep("completed", "", task)).toEqual({ kind: "task", task });
  });
});
