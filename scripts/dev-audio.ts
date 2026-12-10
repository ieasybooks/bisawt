// Stands in for the audio bucket, to try a catalog built here (a new reciter, a
// timing fix) on a phone or the web before it is uploaded: the apps take the
// catalog at their audio address over the one they bundle, so only a server
// like this can show them one the bucket doesn't have yet. It serves
// catalog.json as the build last wrote it, each file from
// ~/.cache/bisawt/files where the build keeps it (files.ts), and sends the apps
// to the bucket for the rest.
//
//   bun run dev:audio, then EXPO_PUBLIC_AUDIO_BASE=http://<this machine>:8790
//
// Phones and simulators on other machines reach it through the tailnet.
import { join } from "node:path";
import { FILES } from "./catalog/files.ts";
import { CATALOG_FILE } from "./catalog/paths.ts";

const PORT = Number(process.env.PORT ?? 8790);
/** The bucket the apps read when nothing points them elsewhere (apps/app/src/player/config.ts). */
const BUCKET = "https://bisawt-audio.ieasybooks.com";

Bun.serve({
  port: PORT,
  hostname: "0.0.0.0",
  async fetch(request) {
    const path = decodeURIComponent(new URL(request.url).pathname);
    const headers = { "access-control-allow-origin": "*" };
    if (path === "/catalog.json") return new Response(Bun.file(CATALOG_FILE), { headers });
    const file = join(FILES, path);
    if (!file.startsWith(`${FILES}/`)) return new Response("not found", { status: 404, headers });
    if (await Bun.file(file).exists()) return new Response(Bun.file(file), { headers });
    return new Response(null, { status: 302, headers: { ...headers, location: `${BUCKET}${path}` } });
  },
});
console.log(`audio on http://0.0.0.0:${PORT}`);
