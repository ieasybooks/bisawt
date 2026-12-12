// React Native Skia's web loader, which its package doesn't type at this path.
declare module "@shopify/react-native-skia/lib/module/web" {
  export function LoadSkiaWeb(options?: { locateFile?: (file: string) => string }): Promise<void>;
}
