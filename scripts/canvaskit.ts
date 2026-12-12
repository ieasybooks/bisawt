// Skia's WebAssembly build, from the installed canvaskit-wasm, so it always
// matches React Native Skia's version. Run, it copies the build into
// apps/app/public, where the web's ayat page loads it
// (apps/app/src/ayat/loadDraw.web.ts); the scripts that draw pictures
// (icons.ts, surah-art.ts) load it here.
import { copyFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const app = new URL("../apps/app/", import.meta.url);
const skia = createRequire(new URL("package.json", app)).resolve("@shopify/react-native-skia/package.json");
const build = (file: string) => createRequire(skia).resolve(`canvaskit-wasm/bin/full/${file}`);

/** CanvasKit in Node or Bun, untyped: canvaskit-wasm is React Native Skia's dependency, not the scripts'. */
export async function loadCanvasKit() {
  const canvaskit = build("canvaskit.js");
  return createRequire(skia)(canvaskit)({ locateFile: (file: string) => join(dirname(canvaskit), file) });
}

if (import.meta.main) {
  const wasm = build("canvaskit.wasm");
  mkdirSync(new URL("public", app), { recursive: true });
  copyFileSync(wasm, new URL("public/canvaskit.wasm", app));
  console.log(`canvaskit.wasm from ${dirname(wasm)}`);
}
