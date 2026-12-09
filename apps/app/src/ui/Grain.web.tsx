// The paper grain over every page and sheet, as in the mocks: a repeating
// background in the browser, which loads Skia only with the ayat.
import { Image, StyleSheet } from "react-native";

export const GRAIN_TILE = 160;

export function Grain() {
  return <Image source={require("../../assets/grain.png")} resizeMode="repeat" style={styles.grain} pointerEvents="none" />;
}

const styles = StyleSheet.create({
  grain: { position: "absolute", top: 0, left: 0, width: "100%", height: "100%" },
});
