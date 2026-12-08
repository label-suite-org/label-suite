import { and, asc, eq, isNotNull, sql, type SQL } from "drizzle-orm";
import { ops_tasks } from "../db/schema";
import { db } from "../lib/db";
import type { CampaignOpenTask } from "../lib/campaign-next-step";
import { taskIsOpen, workspaceToday } from "./task-deadlines";

const openTaskFields = (orgId: string) => ({
  id: ops_tasks.id,
  campaign_id: ops_tasks.linked_campaign_id,
  task_name: ops_tasks.task_name,
  next_action: ops_tasks.next_action,
  due_date: ops_tasks.due_date,
  overdue: sql<boolean>`coalesce(${ops_tasks.due_date} < ${workspaceToday(orgId)}, false)`,
});

// Earliest due first (undated last), then priority: the board card and Overview both read the first row as the next step.
const openTaskOrder: SQL[] = [
  sql`${ops_tasks.due_date} asc nulls last`,
  sql`${ops_tasks.priority} asc nulls last`,
  asc(ops_tasks.task_name),
  asc(ops_tasks.id),
];

const openCampaignTasks = (orgId: string) => and(eq(ops_tasks.org_id, orgId), isNotNull(ops_tasks.linked_campaign_id), taskIsOpen());

type OpenTaskRow = { id: string; task_name: string; next_action: string | null; due_date: string | null; overdue: boolean };

const toOpenTask = (row: OpenTaskRow): CampaignOpenTask => ({
  id: row.id,
  title: row.task_name.trim() || "Untitled task",
  nextAction: row.next_action,
  dueDate: row.due_date,
  overdue: row.overdue,
});

/** The first open task of every campaign in the workspace, keyed by campaign id. */
export async function listCampaignNextTasks(orgId: string): Promise<Record<string, CampaignOpenTask>> {
  const rows = await db
    .selectDistinctOn([ops_tasks.linked_campaign_id], openTaskFields(orgId))
    .from(ops_tasks)
    .where(openCampaignTasks(orgId))
    .orderBy(ops_tasks.linked_campaign_id, ...openTaskOrder);
  return Object.fromEntries(rows.map((row) => [row.campaign_id!, toOpenTask(row)]));
}

/** One campaign's open tasks in next-step order. */
export async function listCampaignOpenTasks(orgId: string, campaignId: string, limit: number): Promise<CampaignOpenTask[]> {
  const rows = await db
    .select(openTaskFields(orgId))
    .from(ops_tasks)
    .where(and(openCampaignTasks(orgId), eq(ops_tasks.linked_campaign_id, campaignId)))
    .orderBy(...openTaskOrder)
    .limit(limit);
  return rows.map(toOpenTask);
}
