// A scrolling column whose top and bottom fade into the page, so a line isn't
// cut off straight under the top bar or above the ring. The phones draw the
// page itself over the column's edges, its sky and its grain lined up with the
// page's own; Skia draws it, as it can fade grain and colour together. The web
// masks the column instead (Faded.web).
import { Canvas, Group, ImageShader, LinearGradient, Mask, Rect, vec, type SkImage } from "@shopify/react-native-skia";
import type { ReactNode } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { useTheme } from "../theme";
import { gradientOf, STOPS } from "../theme/sky";
import { useGrain } from "./Grain";
import { useWindowPlace } from "./viewport";

/** The web's Faded (Faded.web.tsx) takes the same. */
export type FadedProps = {
  /** How far the column fades at its top and at its bottom, in px. */
  fade: [number, number];
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
};

export function Faded({ fade: [top, bottom], style, children }: FadedProps) {
  const { ref, onLayout, place } = useWindowPlace();
  const grain = useGrain();
  return (
    <View ref={ref} style={style} onLayout={onLayout}>
      {children}
      {place && (
        <>
          <Band x={place.left} y={place.top} height={top} width={place.width} page={place.page} grain={grain} from="top" />
          <Band
            x={place.left}
            y={place.bottom - bottom}
            height={bottom}
            width={place.width}
            page={place.page}
            grain={grain}
            from="bottom"
          />
        </>
      )}
    </View>
  );
}

function Band({
  x,
  y,
  height,
  width,
  page,
  grain,
  from,
}: {
  /** The band's left and top, from the window's. */
  x: number;
  y: number;
  height: number;
  width: number;
  page: number;
  grain: SkImage | null;
  /** The column's side, where the band is fully drawn. */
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
            <LinearGradient start={vec(0, -y)} end={vec(0, page - y)} positions={[...STOPS]} colors={[...gradientOf(palette)]} />
          </Rect>
          {grain && (
            <Rect x={0} y={0} width={width} height={height}>
              <ImageShader
                image={grain}
                tx="repeat"
                ty="repeat"
                fit="none"
                rect={{ x: -x, y: -y, width: grain.width(), height: grain.height() }}
              />
            </Rect>
          )}
        </Group>
      </Mask>
    </Canvas>
  );
}

const styles = StyleSheet.create({
  band: { position: "absolute", left: 0 },
});
