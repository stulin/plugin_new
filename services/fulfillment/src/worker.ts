import { createApp } from "./app";
import { loadConfig } from "./config";
import { FulfillmentProcessor, executionErrorCode } from "./processor";
import { D1FulfillmentStore } from "./store";
import type { Env, ExecutionContextLike } from "./types";

function processorFor(env: Env, fetchImpl: typeof fetch): FulfillmentProcessor {
  const config = loadConfig(env);
  return new FulfillmentProcessor(
    config,
    new D1FulfillmentStore(env.DB),
    fetchImpl,
  );
}

export default {
  async fetch(
    request: Request,
    env: Env,
    ctx: ExecutionContextLike,
  ): Promise<Response> {
    const app = createApp({
      env,
      store: new D1FulfillmentStore(env.DB),
      fetchImpl: fetch,
    });
    const result = await app(request);
    if (result.background) ctx.waitUntil(result.background);
    return result.response;
  },

  async scheduled(_event: unknown, env: Env, ctx: ExecutionContextLike): Promise<void> {
    let processor: FulfillmentProcessor;
    try {
      processor = processorFor(env, fetch);
    } catch (error) {
      console.error("fulfillment_scheduled_config_invalid", {
        errorCode: executionErrorCode(error),
      });
      return;
    }
    ctx.waitUntil(
      processor.processDue().catch((error) => {
        console.error("fulfillment_scheduled_error", {
          errorCode: executionErrorCode(error),
        });
      }),
    );
  },
};
