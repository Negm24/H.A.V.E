// H.A.V.E / AutoPharm brand tokens and mark geometry (all coordinates in a 120×120 viewBox).
export type Theme = "light" | "dark";

export interface MarkColors {
  /** "Auto" half (circuit side) */
  auto: string;
  /** "Pharm" half (prescription side) + smile */
  pharm: string;
}

export const MARK_COLORS: Record<Theme, MarkColors> = {
  light: { auto: "#A796E6", pharm: "#5D5296" },
  dark: { auto: "#8C7BD8", pharm: "#D9D0FF" },
};

export const BRAND = {
  ink: "#232136",
  purple: "#5D5296",
  lavender: "#A796E6",
  lavenderOnDark: "#B3A4F0",
  muted: "#5E5878",
  mutedOnDark: "#B4AECB",
  surface: "#F7F6FB",
  fontFamily: "'Plus Jakarta Sans', sans-serif",
} as const;

/** Rotates the horizontal pill drawing into the logo's 45° pose. */
export const PILL_TRANSFORM = "translate(60 60) scale(0.84) rotate(-45) translate(-60 -79)";

export const PATHS = {
  autoHalf: "M57 38 H32 A22 22 0 0 0 32 82 H57 Z",
  pharmHalf: "M63 38 H88 A22 22 0 0 1 88 82 H63 Z",
  smile: "M20 99 Q60 127 100 99",
  /** End state of SadMark. */
  frown: "M21 113 Q60 96 99 113",
  /** Circuit traces cut into the Auto half (the third turns 90° and exits the pill edge). */
  circuits: ["M60 49 H43", "M60 60 H30", "M60 71 H50 V90"],
  circuitNodes: [
    { cx: 40, cy: 49 },
    { cx: 27, cy: 60 },
  ],
} as const;

/** Jagged crack used by the cracked/error mark (viewBox -14 -14 148 148). */
export const CRACK: ReadonlyArray<readonly [number, number]> = [
  [34, -14], [38, 4], [35, 12], [43, 22], [41, 31], [49, 40], [46, 47], [55, 55],
  [52, 63], [61, 72], [57, 80], [66, 90], [63, 99], [71, 110], [68, 120], [76, 134],
];

/** Loading arc: a circle that passes through the resting smile. */
export const LOADING_ARC = { cx: 42.3, cy: 42.3, r: 53.6, startDeg: 6.2, lengthDeg: 77.6 } as const;
