// A block of ayat painted by Skia's software renderer into a plain 2D canvas:
// the web's way to show many blocks at once, since each Skia <Canvas> would
// take one of the page's few WebGL contexts.
import { useLayoutEffect, useRef } from "react";
import { View } from "react-native";

export function Raster({ pixels, width, height }: { pixels: () => ImageData; width: number; height: number }) {
  const host = useRef<HTMLElement>(null);
  // Painted before the browser shows the block, which is never seen empty.
  useLayoutEffect(() => {
    const data = pixels();
    const canvas = document.createElement("canvas");
    canvas.width = data.width;
    canvas.height = data.height;
    Object.assign(canvas.style, { display: "block", width: `${width}px`, height: `${height}px` });
    canvas.getContext("2d")!.putImageData(data, 0, 0);
    host.current!.appendChild(canvas);
    return () => canvas.remove();
  }, [pixels, width, height]);
  // React Native Web renders a View as a div.
  return <View ref={host as never} style={{ width, height }} />;
}
