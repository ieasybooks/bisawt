import { Slot } from "expo-router";
import { Listen } from "../../../listen/Listen";

/**
 * The listen page and the ayat page are one screen whose middle swaps in
 * place, so the dial, the ring and the player stay put between them. The
 * address says which shows; the routes under here only name it.
 */
export default function ListenLayout() {
  return (
    <>
      <Listen />
      <Slot />
    </>
  );
}
