// The web loads Skia's WebAssembly build (public/canvaskit.wasm, about 3 MB
// compressed) only when the ayat are first shown; until then the page shows
// them as plain text. Nothing may import Skia before it is loaded. A failed
// load leaves the plain text, and the next showing tries again.
let loading: Promise<typeof import("./draw")> | undefined;

export function loadDraw(): Promise<typeof import("./draw")> {
  loading ??= (async () => {
    const { LoadSkiaWeb } = await import("@shopify/react-native-skia/lib/module/web");
    await LoadSkiaWeb({ locateFile: (file: string) => `/${file}` });
    return import("./draw");
  })().catch((error: unknown) => {
    loading = undefined;
    throw error;
  });
  return loading;
}
