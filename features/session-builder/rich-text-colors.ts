export const richTextColorPalette = [
  { value: "ocean", label: "Ocean", hex: "#41748d", token: "--brand-primary" },
  { value: "deep-ocean", label: "Deep Ocean", hex: "#305669", token: "--info-strong" },
  { value: "forest", label: "Forest", hex: "#3f8368", token: "--success-strong" },
  { value: "amber", label: "Amber", hex: "#8a611a", token: "--warning-strong" },
  { value: "clay", label: "Clay", hex: "#964738", token: "--danger-strong" },
] as const;

export type RichTextColor = (typeof richTextColorPalette)[number]["value"];

export function isRichTextColor(value: unknown): value is RichTextColor {
  return typeof value === "string" && richTextColorPalette.some((color) => color.value === value);
}

export function richTextColorHex(value: unknown): string | null {
  return richTextColorPalette.find((color) => color.value === value)?.hex ?? null;
}

export function richTextColorToken(value: unknown): string | null {
  return richTextColorPalette.find((color) => color.value === value)?.token ?? null;
}
