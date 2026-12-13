// A block of ayat painted by Skia's software renderer into a plain 2D canvas:
// the web's way to show many blocks at once, since each Skia <Canvas> would
// take one of the page's few WebGL contexts.
import { useLayoutEffect, useRef } from "react";
import { View } from "react-native";
import type { Bleed } from "./draw";

/** `width` and `height` are the block's; the canvas reaches `bleed` past them, which doesn't change its layout. */
export function Raster({ pixels, width, height, bleed }: { pixels: () => ImageData; width: number; height: number; bleed: Bleed }) {
  const host = useRef<HTMLElement>(null);
  // Painted before the browser shows the block, which is never seen empty.
  useLayoutEffect(() => {
    const data = pixels();
    const canvas = document.createElement("canvas");
    canvas.width = data.width;
    canvas.height = data.height;
    Object.assign(canvas.style, { display: "block", width: `${width + 2 * bleed.x}px`, height: `${height + 2 * bleed.y}px` });
    canvas.getContext("2d")!.putImageData(data, 0, 0);
    host.current!.appendChild(canvas);
    return () => canvas.remove();
  }, [pixels, width, height, bleed.x, bleed.y]);
  // React Native Web renders a View as a div.
  return (
    <View
      ref={host as never}
      style={{ width: width + 2 * bleed.x, height: height + 2 * bleed.y, marginHorizontal: -bleed.x, marginVertical: -bleed.y }}
    />
  );
}
