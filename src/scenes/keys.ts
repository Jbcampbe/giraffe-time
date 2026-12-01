export const SceneKeys = {
  Boot: 'Boot',
  Preload: 'Preload',
  World: 'World',
  NamePicker: 'NamePicker',
  Hud: 'Hud',
  GrownUps: 'GrownUps',
} as const;

export type SceneKey = (typeof SceneKeys)[keyof typeof SceneKeys];
