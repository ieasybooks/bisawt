// Copies Skia's WebAssembly build into apps/app/public, where the web's ayat
// page loads it (apps/app/src/ayat/skiaLoader.web.tsx). It comes from the
// installed canvaskit-wasm, so it always matches React Native Skia's version.
import { copyFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname } from "node:path";

const app = new URL("../apps/app/", import.meta.url);
const skia = createRequire(new URL("package.json", app)).resolve("@shopify/react-native-skia/package.json");
const wasm = createRequire(skia).resolve("canvaskit-wasm/bin/full/canvaskit.wasm");
mkdirSync(new URL("public", app), { recursive: true });
copyFileSync(wasm, new URL("public/canvaskit.wasm", app));
console.log(`canvaskit.wasm from ${dirname(wasm)}`);
