import { Manrope, Playfair_Display } from "next/font/google";

export const manrope = Manrope({ subsets: ["latin"], variable: "--home-sans", display: "swap" });
export const playfair = Playfair_Display({ subsets: ["latin"], style: ["normal", "italic"], variable: "--home-serif", display: "swap" });
