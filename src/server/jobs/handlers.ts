import { dispatchFanMessage } from "../fan-messages";
import { dispatchFanConfirmation } from "../fan-drops";
import { syncTourSquare } from "../tour-square-sync";
import { syncCalendar } from "../calendar-sync";
import { runValidationSweep } from "../../lib/readiness";
import type { JobHandlerRegistry } from "./types";
import { collectNativeNotifications } from "../native-notification-collection";
import { dispatchNativeNotifications } from "../native-notification-delivery";
import { syncSoundcharts } from "../soundcharts-sync";

export const jobHandlers: JobHandlerRegistry = {
  soundcharts_sync: async (job, context) => {
    if (job.schemaVersion !== 1 || typeof job.payload.connectionId !== "string") throw new Error("Invalid Soundcharts sync job");
    return syncSoundcharts(job.orgId, job.payload.connectionId, context.signal);
  },
  fan_message: async (job, context) => {
    if (job.schemaVersion !== 1 || typeof job.payload.messageId !== "string") throw new Error("Invalid fan message job");
    return dispatchFanMessage(job.orgId, job.payload.messageId, context.signal);
  },
  fan_confirmation: async (job, context) => {
    if (job.schemaVersion !== 1 || typeof job.payload.signupId !== "string") throw new Error("Invalid fan confirmation job");
    return dispatchFanConfirmation(job.orgId, job.payload.signupId, context.signal);
  },
  tour_square_sync: async (job, context) => {
    if (job.schemaVersion !== 1 || typeof job.payload.projectId !== "string") throw new Error("Invalid tour Square sync job");
    return syncTourSquare(job.orgId, job.payload.projectId, context.signal);
  },
  notification_sync: async (job, context) => {
    if (job.schemaVersion !== 1) throw new Error("Unsupported notification sync version");
    const collection = await collectNativeNotifications(job.orgId, context.signal);
    return { ...collection, delivery: await dispatchNativeNotifications(job.orgId, context.signal) };
  },
  calendar_sync: async (job, context) => {
    if (job.schemaVersion !== 1) throw new Error("Unsupported calendar sync version");
    return syncCalendar(job.orgId, context.signal);
  },
  validation_sweep: async (job) => {
    if (job.schemaVersion !== 1) {
      const error = new Error(`Unsupported validation_sweep schema version: ${job.schemaVersion}`) as Error & { retryable: boolean };
      error.retryable = false;
      throw error;
    }
    return runValidationSweep(job.orgId);
  },
};
