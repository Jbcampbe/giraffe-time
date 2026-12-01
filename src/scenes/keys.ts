export const SceneKeys = {
  Boot: 'Boot',
  Preload: 'Preload',
  World: 'World',
  Hud: 'Hud',
} as const;

export type SceneKey = (typeof SceneKeys)[keyof typeof SceneKeys];
