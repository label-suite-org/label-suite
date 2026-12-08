/** An open task linked to a campaign. The board and Overview list them in the same order, so both agree on what is next. */
export type CampaignOpenTask = {
  id: string;
  title: string;
  nextAction: string | null;
  dueDate: string | null;
  overdue: boolean;
};

/** What a campaign should do next: its first open task, otherwise setting a goal. */
export type CampaignNextStep = { kind: "task"; task: CampaignOpenTask } | { kind: "goal" };

/** Stored statuses include legacy capitalisation and padding; a missing status means planning. */
export const campaignStatusKey = (status: string | null | undefined) => status?.trim().toLowerCase() || "planning";

const CLOSED_STATUSES: Record<string, true> = { completed: true, archived: true };

/** Completed and archived campaigns are history: they only record whether a goal was set. */
export const campaignIsClosed = (status: string | null | undefined) => CLOSED_STATUSES[campaignStatusKey(status)] === true;

export const campaignNeedsGoal = (status: string | null | undefined, goalPlainText: string) =>
  !goalPlainText.trim() && !campaignIsClosed(status);

/** An open task always outranks a missing goal; closed campaigns with nothing open have no next step. */
export function campaignNextStep(status: string | null | undefined, goalPlainText: string, firstOpenTask: CampaignOpenTask | undefined): CampaignNextStep | null {
  if (firstOpenTask) return { kind: "task", task: firstOpenTask };
  return campaignNeedsGoal(status, goalPlainText) ? { kind: "goal" } : null;
}

/** Stored campaign and task dates are ISO days; anything else is shown as entered. */
export function formatCampaignDate(value: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  return new Date(`${value}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}
