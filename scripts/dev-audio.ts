// Serves the catalog's files at their keys, from ~/.cache/bisawt/files (the
// bytes catalog.json names, which the builder keeps there; files.ts), with the
// catalog itself, until our storage is up:
//   bun run dev:audio, then EXPO_PUBLIC_AUDIO_BASE=http://<this machine>:8790
// Phones and simulators on other machines reach it through the tailnet.
import { join } from "node:path";
import catalog from "../packages/catalog/catalog.json";
import { FILES } from "./catalog/files.ts";

const PORT = Number(process.env.PORT ?? 8790);

Bun.serve({
  port: PORT,
  hostname: "0.0.0.0",
  async fetch(request) {
    const path = decodeURIComponent(new URL(request.url).pathname);
    const headers = { "access-control-allow-origin": "*" };
    if (path === "/catalog.json") return Response.json(catalog, { headers });
    // <reciter>/<surah>.<hash>.mp3
    const key = /^\/([a-z0-9-]+\/\d{3}\.[0-9a-f]{12}\.mp3)$/.exec(path)?.[1];
    const file = key && Bun.file(join(FILES, key));
    if (!file || !(await file.exists())) return new Response("not found", { status: 404, headers });
    return new Response(file, { headers: { ...headers, "content-type": "audio/mpeg" } });
  },
});
console.log(`audio on http://0.0.0.0:${PORT}`);
