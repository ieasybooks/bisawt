// The phones' version of the web's mask over a scrolling column (Edges.web):
// at the column's top and bottom the page itself, its sky and its grain lined
// up with the page's own, fades in over the text, so a line isn't cut off
// straight under the top bar or above the ring. Skia draws it, as it can fade
// grain and colour together.
import { Canvas, Group, ImageShader, LinearGradient, Mask, Rect, useImage, vec } from "@shopify/react-native-skia";
import { Dimensions, StyleSheet } from "react-native";
import { useTheme } from "../theme";
import { GRAIN_TILE as TILE } from "./Grain";

export function Edges({ top, bottom, width, fade }: { top: number; bottom: number; width: number; fade: [number, number] }) {
  const grain = useImage(require("../../assets/grain.png"));
  const screen = Dimensions.get("window").height;
  const height = bottom - top;
  return (
    <>
      <Band y={top} height={height * fade[0]} width={width} screen={screen} grain={grain} from="top" />
      <Band y={bottom - height * fade[1]} height={height * fade[1]} width={width} screen={screen} grain={grain} from="bottom" />
    </>
  );
}

function Band({
  y,
  height,
  width,
  screen,
  grain,
  from,
}: {
  /** The band's top, from the window's. */
  y: number;
  height: number;
  width: number;
  screen: number;
  grain: ReturnType<typeof useImage>;
  /** The page's side, which is fully drawn. */
  from: "top" | "bottom";
}) {
  const { palette } = useTheme();
  return (
    <Canvas pointerEvents="none" style={[styles.band, from === "top" ? { top: 0 } : { bottom: 0 }, { width, height }]}>
      <Mask
        mask={
          <Rect x={0} y={0} width={width} height={height}>
            <LinearGradient
              start={vec(0, 0)}
              end={vec(0, height)}
              colors={from === "top" ? ["black", "transparent"] : ["transparent", "black"]}
            />
          </Rect>
        }
      >
        <Group>
          <Rect x={0} y={0} width={width} height={height}>
            <LinearGradient
              start={vec(0, -y)}
              end={vec(0, screen - y)}
              positions={[0, 0.5, 0.93, 1]}
              colors={[palette.t, palette.m, palette.l, palette.h]}
            />
          </Rect>
          {grain && (
            <Rect x={0} y={0} width={width} height={height}>
              <ImageShader image={grain} tx="repeat" ty="repeat" fit="none" rect={{ x: 0, y: -y, width: TILE, height: TILE }} />
            </Rect>
          )}
        </Group>
      </Mask>
    </Canvas>
  );
}

/** The phones draw the edges over the column instead (Edges). */
export function edgeMask(_: [number, number]): object | undefined {
  return undefined;
}

const styles = StyleSheet.create({
  band: { position: "absolute", left: 0 },
});
