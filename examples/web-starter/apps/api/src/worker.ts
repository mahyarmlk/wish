import { createWorker, type WorkflowClassType } from "@flarebase/server";
// import { magicLink, twoFactor, organization } from "better-auth/plugins";
import { app } from "./app";
import type { Env } from "./env";

/**
 * Worker entrypoint.
 *
 * Auth plugins: pass any Better Auth plugin via the second argument — they are
 * merged with Flarebase defaults (bearer for native SDKs):
 *
 *   createWorker(app, {
 *     auth: {
 *       plugins: [magicLink({ sendMagicLink: async () => {} }), twoFactor()],
 *       options: { socialProviders: { github: { clientId, clientSecret } } },
 *     },
 *   });
 */
const worker = createWorker<Env>(app, {
  auth: {
    // plugins: [],
  },
});

export default {
  fetch: worker.fetch,
  queue: worker.queue,
  scheduled: worker.scheduled,
};

export const RealtimeGateway = worker.RealtimeGateway;
export const FlarebaseWorkflows: WorkflowClassType = worker.FlarebaseWorkflows;
