export const FIELD_W = 360
export const FIELD_H = 640
export const DT = 1 / 30
export const REST_LENGTH = 42
export const MAX_ROPE = 530
export const EXTEND_SPEED = 300
export const RETRACT_BASE = 230
export const RETRACT_EMPTY = 460
export const RETRACT_FAST = 720
export const HOOK_R = 10
export const BLAST_RADIUS = 70
export const MAX_CHAIN = 4
export const BASE_TIME = 60
export const TIME_BONUS = 15
export const BAG_TIME = 10
export const MAX_DYNAMITE = 5
export const MAX_TIME_BUYS = 2
export const POTION_MULT = 1.4
export const STRENGTH_MULT = [1, 1.25, 1.5, 1.8] as const
export const POLISH_MULT = [1, 1.5, 2, 3] as const
export const ROCK_MULT = [1, 2, 3, 4] as const

export const GOLD_S = 50
export const GOLD_M = 140
export const GOLD_L = 380
export const DIAMOND_BASE = 480
export const ROCK_BASE = 15
export const MOLE_VALUE = 25
export const BAG_GOLD_MIN = 80
export const BAG_GOLD_MAX = 220

export const ANCHORS = [
  { x: 108, y: 86 },
  { x: 252, y: 86 },
] as const

export const SOLO_ANCHOR = { x: FIELD_W / 2, y: 86 }

// Peak stays below horizontal, so a fired hook always travels down into the mine.
export const AIM_LIMIT = 1.15

export const SWING = [
  { center: -0.08, amp: 1.05, period: 2.4, phase: 0.4 },
  { center: 0.08, amp: 1.05, period: 2.7, phase: 1.7 },
] as const

export function anchorFor(slot: 0 | 1, solo = false) {
  if (solo && slot === 0) return SOLO_ANCHOR
  return ANCHORS[slot]
}

export function swingAngle(slot: 0 | 1, elapsed: number, solo = false) {
  const raw = solo && slot === 0
    ? Math.sin((Math.PI * 2 * elapsed) / 2.5) * 1.05
    : SWING[slot].center + SWING[slot].amp * Math.sin((Math.PI * 2 * elapsed) / SWING[slot].period + SWING[slot].phase)
  return Math.max(-AIM_LIMIT, Math.min(AIM_LIMIT, raw))
}

// While aiming, the rope hangs straight down and only the hook turns.
// `length` is REST_LENGTH plus how far the hook has flown from that hanging
// spot, along its own aim. The shot does not pivot around the miner.
export function hookTip(slot: 0 | 1, angle: number, length: number, solo = false) {
  const anchor = anchorFor(slot, solo)
  const travel = Math.max(0, length - REST_LENGTH)
  return {
    x: anchor.x + Math.sin(angle) * travel,
    y: anchor.y + REST_LENGTH + Math.cos(angle) * travel,
  }
}

export function ropeLimit(slot: 0 | 1, angle: number, solo = false) {
  const anchor = anchorFor(slot, solo)
  const s = Math.sin(angle)
  const c = Math.cos(angle)
  if (!(c > 1e-4)) return { length: REST_LENGTH, edge: true }
  let travel = MAX_ROPE
  let edge = false
  const clip = (reach: number) => {
    if (reach < travel) {
      travel = reach
      edge = true
    }
  }
  if (s > 1e-4) clip((FIELD_W - 1 - anchor.x) / s)
  else if (s < -1e-4) clip((1 - anchor.x) / s)
  clip((FIELD_H - 1 - anchor.y - REST_LENGTH) / c)
  return { length: REST_LENGTH + Math.max(0, travel), edge }
}

export function diamondValue(polish: number) {
  return Math.round(DIAMOND_BASE * POLISH_MULT[clampRank(polish)])
}

export function rockValue(book: number) {
  return ROCK_BASE * ROCK_MULT[clampRank(book)]
}

export function clampRank(rank: number) {
  return Math.max(0, Math.min(3, rank)) as 0 | 1 | 2 | 3
}

export function pullSpeed(mass: number | null, strength: number, potion: boolean, fast: boolean) {
  if (fast) return RETRACT_FAST
  if (mass == null) return RETRACT_EMPTY
  const mult = STRENGTH_MULT[clampRank(strength)] * (potion ? POTION_MULT : 1)
  return (RETRACT_BASE * mult) / Math.max(0.2, mass)
}
