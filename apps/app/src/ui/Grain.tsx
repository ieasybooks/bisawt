// The paper grain over every page and sheet, as in the mocks. The phones tile
// it with Skia: Android's Image draws a "repeat" image once.
import { Canvas, Fill, ImageShader, useImage } from "@shopify/react-native-skia";
import { StyleSheet } from "react-native";

/** The tile's size, which the ayat page's edges line up with (ayat/Edges). */
export const GRAIN_TILE = 160;

export function Grain() {
  const grain = useImage(require("../../assets/grain.png"));
  if (!grain) return null;
  return (
    <Canvas pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Fill>
        <ImageShader image={grain} tx="repeat" ty="repeat" fit="none" rect={{ x: 0, y: 0, width: GRAIN_TILE, height: GRAIN_TILE }} />
      </Fill>
    </Canvas>
  );
}
