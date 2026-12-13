// The bisawt-web Worker's entry. Workers takes every named export of this module for an entry point of its own,
// so the serving is in serve.ts.
import { serve, type Assets } from "./serve";

let respond: ReturnType<typeof serve> | null = null;

export default {
  fetch(request: Request, env: { ASSETS: Assets }): Promise<Response> {
    respond ??= serve(env.ASSETS);
    return respond(request);
  },
};
