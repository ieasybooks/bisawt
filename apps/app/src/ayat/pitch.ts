// How the ayat's lines stand, drawn or as the web's plain text before the drawing: each line is New Madina's own
// height, PITCH apart, so a block's height follows from how many lines it has, the same for both.
import { MADINA_LINE } from "../ui/fonts";

/** Lines between a line's top and the next line's, in ems: a touch closer than New Madina's own 2.2, as in the mocks. */
export const PITCH = 2;

/** How tall a block of `lines` lines is at `fontSize`. */
export const blockHeight = (lines: number, fontSize: number) => (lines - 1) * PITCH * fontSize + MADINA_LINE * fontSize;
