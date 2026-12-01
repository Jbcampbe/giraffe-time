/**
 * The giraffe rig: where every layered part sits, as plain data (no Phaser).
 *
 * Swapping in final art without code changes:
 *   Each part is a texture with the key in `PartSpec.key`. Its image must be
 *   (right - left) × (bottom - top) pixels, with the part's pivot at pixel (-left, -top).
 *   Load a PNG/atlas frame under the same key in Preload and `ensureGiraffeTextures` will
 *   skip generating the procedural art for it. Anchors (x, y) can be nudged here if needed.
 *
 * Coordinates:
 *   - "root" parts are relative to the giraffe's origin: the center of its feet on the ground.
 *     y grows downward, so the head is at negative y. The giraffe faces right.
 *   - "head" parts are relative to the head group's anchor (the center of the head), so the
 *     whole head (ears, eyes, mouth, hat, bow) moves and tilts together.
 *
 * Layer order, back to front:
 *   root: shadow, body (legs + torso + tail), shoes, dress, neck, necklace, head group
 *   head group: earLeft, earRight, head, eyes, mouth, hat, bow
 *   then the thought bubble and name tag (never flipped or tinted with the rig).
 */
import type { GiraffeId } from '../state/schema';

export type GiraffeVariant = GiraffeId;
/** Mouth layers. 'chew' is the open mouth used while eating. */
export type Expression = 'happy' | 'sad' | 'neutral' | 'chew';
export const EXPRESSIONS: readonly Expression[] = ['happy', 'sad', 'neutral', 'chew'];
export type OutfitSlot = 'dress' | 'hat' | 'shoes' | 'necklace' | 'bow';
export const OUTFIT_SLOTS: readonly OutfitSlot[] = ['dress', 'shoes', 'necklace', 'hat', 'bow'];

/** A texture box around a pivot, placed at (x, y) in its parent. */
export interface PartSpec {
  key: string;
  x: number;
  y: number;
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface SlotSpec {
  parent: 'root' | 'head';
  /** Where the outfit item's origin goes (items are drawn centered on this point). */
  x: number;
  y: number;
}

/** The numbers the art is drawn from (and the rig is derived from). */
export interface GiraffeDims {
  legHeight: number;
  legWidth: number;
  /** x of back-far, back-near, front-far, front-near legs. */
  legXs: readonly [number, number, number, number];
  bodyWidth: number;
  bodyHeight: number;
  /** y of the torso's center (negative: above the feet). */
  bodyY: number;
  neckBase: { x: number; y: number };
  neckTop: { x: number; y: number };
  neckWidth: number;
  headWidth: number;
  headHeight: number;
  /** Height of the little horns (ossicones). */
  hornHeight: number;
  eyeWidth: number;
  eyeHeight: number;
  /** Horizontal distance from the head's center to each eye. */
  eyeSpacing: number;
  earWidth: number;
  earHeight: number;
}

export interface GiraffeRig {
  variant: GiraffeVariant;
  dims: GiraffeDims;
  /** Root parts. */
  body: PartSpec;
  neck: PartSpec;
  /** Anchor of the head group in root coordinates. */
  head: { x: number; y: number };
  /** Head-group parts. */
  headParts: {
    head: PartSpec;
    earLeft: PartSpec;
    earRight: PartSpec;
    eyesOpen: PartSpec;
    /** Same box and anchor as eyesOpen. */
    eyesClosed: PartSpec;
    /**
     * One texture per expression, all with the same box and anchor. The anchor is the mouth; the
     * box also covers the eyebrows above the eyes (only 'sad' draws them).
     */
    mouth: Record<Expression, PartSpec>;
  };
  slots: Record<OutfitSlot, SlotSpec>;
  /** Center of the thought bubble in root coordinates. */
  bubble: { x: number; y: number };
  /** Shadow ellipse size under the feet. */
  shadow: { width: number; height: number };
  /** Top of the tallest point (horns), in root coordinates (negative). */
  top: number;
}

export const MOMMY_DIMS: GiraffeDims = {
  legHeight: 196,
  legWidth: 34,
  legXs: [-72, -104, 70, 102],
  bodyWidth: 290,
  bodyHeight: 150,
  bodyY: -236,
  neckBase: { x: 94, y: -272 },
  neckTop: { x: 124, y: -470 },
  neckWidth: 60,
  headWidth: 162,
  headHeight: 142,
  hornHeight: 40,
  eyeWidth: 34,
  eyeHeight: 42,
  eyeSpacing: 34,
  earWidth: 60,
  earHeight: 30,
};

/**
 * The baby is smaller, with a much bigger head (about as wide as her body is tall), huge eyes,
 * a short neck and short chunky legs: extra cute.
 */
export const BABY_DIMS: GiraffeDims = {
  legHeight: 104,
  legWidth: 30,
  legXs: [-42, -64, 44, 66],
  bodyWidth: 184,
  bodyHeight: 112,
  bodyY: -152,
  neckBase: { x: 56, y: -180 },
  neckTop: { x: 74, y: -286 },
  neckWidth: 46,
  headWidth: 168,
  headHeight: 150,
  hornHeight: 26,
  eyeWidth: 40,
  eyeHeight: 48,
  eyeSpacing: 34,
  earWidth: 50,
  earHeight: 28,
};

function box(key: string, x: number, y: number, left: number, top: number, right: number, bottom: number): PartSpec {
  return { key, x, y, left, top, right, bottom };
}

export function makeRig(variant: GiraffeVariant, d: GiraffeDims): GiraffeRig {
  const k = (part: string): string => `giraffe.${variant}.${part}`;
  const headX = d.neckTop.x;
  const headY = d.neckTop.y - d.headHeight * 0.28;
  const hw = d.headWidth / 2;
  const hh = d.headHeight / 2;

  const neckDx = d.neckTop.x - d.neckBase.x;
  const neckDy = d.neckTop.y - d.neckBase.y;
  const pad = d.neckWidth / 2 + 14;

  const eyesBox = (key: string): PartSpec =>
    box(key, 0, -hh * 0.12, -(d.eyeSpacing + d.eyeWidth), -d.eyeHeight, d.eyeSpacing + d.eyeWidth, d.eyeHeight);
  // The mouth layer also carries the eyebrows (worried brows make 'sad' read at a glance), so its
  // box reaches up over the eyes; the anchor (the mouth itself) stays the feeding drop point.
  const mouthY = hh * 0.5;
  const browTop = -hh * 0.12 - d.eyeHeight / 2 - 30 - mouthY;
  const mouthHalfW = d.eyeSpacing + d.eyeWidth;
  const mouthBox = (e: Expression): PartSpec => box(k(`mouth.${e}`), 0, mouthY, -mouthHalfW, browTop, mouthHalfW, 26);

  return {
    variant,
    dims: d,
    body: box(
      k('body'),
      0,
      0,
      -d.bodyWidth / 2 - 70,
      d.bodyY - d.bodyHeight / 2 - 12,
      d.bodyWidth / 2 + 24,
      8,
    ),
    neck: box(
      k('neck'),
      d.neckBase.x,
      d.neckBase.y,
      Math.min(0, neckDx) - pad,
      Math.min(0, neckDy) - pad,
      Math.max(0, neckDx) + pad,
      Math.max(0, neckDy) + pad,
    ),
    head: { x: headX, y: headY },
    headParts: {
      head: box(k('head'), 0, 0, -hw - 8, -hh - d.hornHeight - 18, hw + 8, hh + 10),
      earLeft: box(k('earLeft'), -hw * 0.78, -hh * 0.42, -d.earWidth - 4, -d.earHeight / 2 - 6, 8, d.earHeight / 2 + 6),
      earRight: box(k('earRight'), hw * 0.78, -hh * 0.42, -8, -d.earHeight / 2 - 6, d.earWidth + 4, d.earHeight / 2 + 6),
      eyesOpen: eyesBox(k('eyes.open')),
      eyesClosed: eyesBox(k('eyes.closed')),
      mouth: { happy: mouthBox('happy'), sad: mouthBox('sad'), neutral: mouthBox('neutral'), chew: mouthBox('chew') },
    },
    slots: {
      dress: { parent: 'root', x: 0, y: d.bodyY },
      shoes: { parent: 'root', x: 0, y: -8 },
      necklace: { parent: 'root', x: d.neckBase.x + neckDx * 0.28, y: d.neckBase.y + neckDy * 0.28 },
      hat: { parent: 'head', x: 0, y: -hh - 4 },
      bow: { parent: 'head', x: hw * 0.6, y: -hh * 0.76 },
    },
    bubble: { x: headX + d.headWidth * 0.9, y: headY - hh - d.hornHeight - 120 },
    shadow: { width: d.bodyWidth * 1.15, height: d.bodyWidth * 0.18 },
    top: headY - hh - d.hornHeight - 10,
  };
}

export const GIRAFFE_RIGS: Readonly<Record<GiraffeVariant, GiraffeRig>> = {
  mommy: makeRig('mommy', MOMMY_DIMS),
  baby: makeRig('baby', BABY_DIMS),
};

/** Shared textures (not per variant). */
export const SHARED_TEXTURES = {
  shadow: 'giraffe.shadow',
  bubble: 'giraffe.bubble',
} as const;
