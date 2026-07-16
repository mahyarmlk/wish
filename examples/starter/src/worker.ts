import { createWorker, type WorkflowClassType } from "@flarebase/server";
import { app } from "./app";
import type { Env } from "./env";

/**
 * Worker entrypoint. All the wiring comes from the app definition:
 *   fetch     -> /api/auth/* (Better-Auth), /actions/*, /db/*, /storage/*, /realtime/*
 *   queue     -> typed job handlers (Cloudflare Queues consumer)
 *   scheduled -> typed cron handlers
 *   RealtimeGateway     -> Durable Object (WebSocket hibernation)
 *   FlarebaseWorkflows  -> Workflow entrypoint class
 */
const worker = createWorker<Env>(app);

export default {
  fetch: worker.fetch,
  queue: worker.queue,
  scheduled: worker.scheduled,
};

export const RealtimeGateway = worker.RealtimeGateway;
export const FlarebaseWorkflows: WorkflowClassType = worker.FlarebaseWorkflows;
