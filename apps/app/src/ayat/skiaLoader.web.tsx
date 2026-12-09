// The web loads Skia's WebAssembly build (public/canvaskit.wasm, about 3 MB
// compressed) only when the ayat page opens; until then the page shows the
// ayat as plain text. Nothing may import Skia before it is loaded.
import { lazy } from "react";

export const SkiaLayer = lazy(async () => {
  const { LoadSkiaWeb } = await import("@shopify/react-native-skia/lib/module/web");
  await LoadSkiaWeb({ locateFile: (file: string) => `/${file}` });
  return { default: (await import("./SkiaLayer")).SkiaLayer };
});
