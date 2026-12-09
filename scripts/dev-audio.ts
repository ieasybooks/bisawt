// Serves the audio the catalog builder downloaded, at the keys the catalog
// names, with the catalog itself, until our storage is up:
//   bun run dev:audio, then EXPO_PUBLIC_AUDIO_BASE=http://<this machine>:8790
// Phones and simulators on other machines reach it through the tailnet.
import catalog from "../packages/catalog/catalog.json";
import { loadReciters } from "./catalog/reciters.ts";
import { audioFile } from "./catalog/paths.ts";

const PORT = Number(process.env.PORT ?? 8790);
const recitations = new Map(loadReciters().map((r) => [r.id, r.recitation]));

Bun.serve({
  port: PORT,
  hostname: "0.0.0.0",
  fetch(request) {
    const path = decodeURIComponent(new URL(request.url).pathname);
    const headers = { "access-control-allow-origin": "*" };
    if (path === "/catalog.json") return Response.json(catalog, { headers });
    // <reciter>/<surah>.<hash>.mp3, which the builder keeps by its recitation.
    const match = /^\/([a-z0-9-]+)\/(\d{3})\.[0-9a-f]{12}\.mp3$/.exec(path);
    const recitation = match && recitations.get(match[1]!);
    if (!recitation) return new Response("not found", { status: 404, headers });
    return new Response(Bun.file(audioFile(recitation, Number(match[2]))), {
      headers: { ...headers, "content-type": "audio/mpeg" },
    });
  },
});
console.log(`audio on http://0.0.0.0:${PORT}`);
