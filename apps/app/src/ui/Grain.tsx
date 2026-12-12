// The paper grain over every page and sheet, as in the mocks. The phones tile
// it with Skia: Android's Image draws a "repeat" image once.
import { Canvas, Fill, ImageShader, useImage } from "@shopify/react-native-skia";
import { StyleSheet } from "react-native";

/** The grain's tile (scripts/grain.ts), which the faded edges over a column line up with. */
export const useGrain = () => useImage(require("../../assets/grain.png"));

export function Grain() {
  const grain = useGrain();
  if (!grain) return null;
  return (
    <Canvas pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Fill>
        <ImageShader image={grain} tx="repeat" ty="repeat" fit="none" rect={{ x: 0, y: 0, width: grain.width(), height: grain.height() }} />
      </Fill>
    </Canvas>
  );
}
