// The web loads Skia's WebAssembly build (public/canvaskit.wasm, about 3 MB
// compressed) only when the ayat are first shown; until then the page shows
// them as plain text. Nothing may import Skia before it is loaded. Skia keeps
// a failed load, so the plain text stays until the page is opened again.
let loading: Promise<typeof import("./draw")> | undefined;

export function loadDraw(): Promise<typeof import("./draw")> {
  loading ??= (async () => {
    const { LoadSkiaWeb } = await import("@shopify/react-native-skia/lib/module/web");
    await LoadSkiaWeb({ locateFile: (file: string) => `/${file}` });
    return import("./draw");
  })();
  return loading;
}
