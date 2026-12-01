/**
 * Preset names for the name picker. Each is picked by its picture (zero reading);
 * the word is shown small under the picture for grown-ups. Pure data.
 */
export type NameIcon = 'sun' | 'rose' | 'star' | 'daisy' | 'berry' | 'cloud' | 'moon' | 'bubbles';

export interface NamePreset {
  name: string;
  icon: NameIcon;
}

export const NAME_PRESETS: readonly NamePreset[] = [
  { name: 'Sunny', icon: 'sun' },
  { name: 'Rosie', icon: 'rose' },
  { name: 'Star', icon: 'star' },
  { name: 'Daisy', icon: 'daisy' },
  { name: 'Berry', icon: 'berry' },
  { name: 'Cloudy', icon: 'cloud' },
  { name: 'Luna', icon: 'moon' },
  { name: 'Bubbles', icon: 'bubbles' },
];

/** Longest name the typing field accepts. */
export const MAX_NAME_LENGTH = 16;

/** Index of the preset with this name (case-insensitive), or -1. */
export function presetIndexOf(name: string | null): number {
  if (!name) return -1;
  const wanted = name.trim().toLowerCase();
  return NAME_PRESETS.findIndex((p) => p.name.toLowerCase() === wanted);
}
