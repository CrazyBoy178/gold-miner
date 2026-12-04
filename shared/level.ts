import {
  BAG_GOLD_MAX,
  BASE_TIME,
  FIELD_H,
  FIELD_W,
  GOLD_L,
  GOLD_M,
  GOLD_S,
  MOLE_VALUE,
  diamondValue,
  rockValue,
} from './constants.ts'
import { hashSeed, rngNext } from './rng.ts'
import type { Item, ItemKind, Mods, Mole } from './types.ts'

export type LevelSpec = {
  level: number
  timeLimit: number
  target: number
  goldS: number
  goldM: number
  goldL: number
  diamond: number
  rock: number
  bag: number
  tnt: number
  moles: number
  diamondMoles: number
}

export function levelTarget(level: number) {
  const n = Math.max(1, Math.floor(level))
  return Math.round(650 * Math.pow(1.26, n - 1))
}

export function levelSpec(level: number): LevelSpec {
  const n = Math.max(1, Math.floor(level))
  return {
    level: n,
    timeLimit: BASE_TIME,
    target: levelTarget(n),
    goldS: 5 + Math.min(n, 5),
    goldM: 2 + Math.min(Math.floor(n / 2), 4),
    goldL: 1 + Math.min(Math.floor((n - 1) / 2), 3),
    diamond: 1 + Math.min(Math.floor((n - 1) / 3), 2),
    rock: 3 + Math.min(n + 1, 9),
    bag: n === 1 ? 0 : Math.min(1 + Math.floor((n - 1) / 4), 3),
    tnt: n >= 5 ? 2 : 1,
    moles: n < 2 ? 0 : Math.min(1 + Math.floor((n - 2) / 2), 4),
    diamondMoles: n < 3 ? 0 : Math.min(1 + Math.floor((n - 3) / 3), 3),
  }
}

type Circle = { x: number; y: number; r: number }

const MASS: Record<ItemKind, number> = {
  goldS: 1.15,
  goldM: 2.3,
  goldL: 4.4,
  diamond: 0.55,
  rock: 5.2,
  bag: 1.5,
  tnt: 0.4,
}

const RADIUS: Record<ItemKind, number> = {
  goldS: 13,
  goldM: 19,
  goldL: 27,
  diamond: 11,
  rock: 22,
  bag: 15,
  tnt: 16,
}

function itemValue(kind: ItemKind, mods: Mods) {
  if (kind === 'goldS') return GOLD_S
  if (kind === 'goldM') return GOLD_M
  if (kind === 'goldL') return GOLD_L
  if (kind === 'diamond') return diamondValue(mods.polish)
  if (kind === 'rock') return rockValue(mods.rockBook)
  return 0
}

export function fieldCeiling(level: number, mods: Mods) {
  const spec = levelSpec(level)
  const field = generateLevel(level, mods, 0)
  let sum = 0
  for (const item of field.items) {
    if (item.kind === 'bag') sum += BAG_GOLD_MAX
    else sum += item.value
  }
  for (const mole of field.moles) sum += mole.value
  return { spec, sum, items: field.items.length, moles: field.moles.length }
}

export function generateLevel(level: number, mods: Mods, layoutSeed = 0) {
  const spec = levelSpec(level)
  let seed = (hashSeed(spec.level) ^ (layoutSeed >>> 0)) >>> 0
  let nextId = 1
  const placed: Circle[] = []
  const items: Item[] = []
  const moles: Mole[] = []

  const take = () => {
    const next = rngNext(seed)
    seed = next.seed
    return next.value
  }

  const overlaps = (x: number, y: number, r: number, pad = 14) => {
    if (x < r + 10 || x > FIELD_W - r - 10 || y < r + 168 || y > FIELD_H - r - 14) return true
    return placed.some((spot) => {
      const dx = spot.x - x
      const dy = spot.y - y
      return dx * dx + dy * dy < (spot.r + r + pad) * (spot.r + r + pad)
    })
  }

  const putItem = (kind: ItemKind, x: number, y: number) => {
    const item: Item = {
      id: nextId++,
      kind,
      x,
      y,
      r: RADIUS[kind],
      value: itemValue(kind, mods),
      mass: MASS[kind],
      alive: true,
    }
    items.push(item)
    placed.push({ x, y, r: item.r })
    return item
  }

  const tryItem = (kind: ItemKind, yMin: number, yMax: number) => {
    const r = RADIUS[kind]
    for (let attempt = 0; attempt < 120; attempt++) {
      const x = 18 + r + take() * (FIELD_W - 36 - r * 2)
      const y = yMin + take() * Math.max(8, yMax - yMin)
      if (!overlaps(x, y, r)) {
        putItem(kind, x, y)
        return true
      }
    }
    return false
  }

  // TNT in front of a loose rock cluster, large gold behind it. The cluster slides with the run seed.
  const shelfX = 90 + take() * 180
  const shelfY = 220 + take() * 160
  const fixed = new Set<number>()
  const pin = (kind: ItemKind, x: number, y: number) => {
    fixed.add(putItem(kind, x, y).id)
  }
  pin('tnt', shelfX, shelfY)
  pin('rock', shelfX - 54, shelfY + 50)
  pin('rock', shelfX + 54, shelfY + 50)
  pin('rock', shelfX, shelfY + 88)
  pin('goldL', shelfX, shelfY + 200)

  const lanes: number[] = []
  for (let i = 0; i < spec.moles; i++) {
    const y = 230 + (i + 1) * (300 / (spec.moles + 1))
    lanes.push(y)
    let x = 70 + take() * 180
    for (let attempt = 0; attempt < 24; attempt++) {
      if (!overlaps(x, y, 15)) break
      x = 40 + take() * (FIELD_W - 80)
    }
    const mole: Mole = {
      id: nextId++,
      kind: 'mole',
      x,
      y,
      r: 15,
      value: MOLE_VALUE,
      mass: 2.1,
      dir: take() < 0.5 ? -1 : 1,
      speed: 58 + take() * 16,
      minX: 36,
      maxX: FIELD_W - 36,
      alive: true,
      pushingId: null,
      prevX: 0,
      prevY: y,
    }
    mole.prevX = mole.x
    moles.push(mole)
    placed.push({ x: mole.x, y: mole.y, r: mole.r })
  }

  for (let i = 0; i < spec.diamondMoles; i++) {
    const goingRight = i % 2 === 0
    let y = Math.min(540, 220 + i * 80 + take() * 20)
    const x = goingRight ? 28 : FIELD_W - 28
    for (let attempt = 0; attempt < 8 && overlaps(x, y, 12); attempt++) y = Math.min(560, y + 36)
    const mole: Mole = {
      id: nextId++,
      kind: 'diamondMole',
      x,
      y,
      r: 12,
      value: diamondValue(mods.polish),
      mass: 0.85,
      dir: goingRight ? 1 : -1,
      speed: 78 + take() * 12,
      minX: 12,
      maxX: FIELD_W - 12,
      alive: true,
      pushingId: null,
      prevX: 0,
      prevY: 0,
    }
    mole.prevX = mole.x
    mole.prevY = mole.y
    moles.push(mole)
    placed.push({ x: mole.x, y: mole.y, r: mole.r })
  }

  for (const lane of lanes) {
    tryItem('goldS', lane - 4, lane + 4)
    if (spec.bag > 0 && take() > 0.4) tryItem('bag', lane - 4, lane + 4)
  }

  const queue: ItemKind[] = []
  const pushKind = (kind: ItemKind, count: number) => {
    const already = items.filter((item) => item.kind === kind).length
    for (let i = 0; i < Math.max(0, count - already); i++) queue.push(kind)
  }
  pushKind('goldS', spec.goldS)
  pushKind('goldM', spec.goldM)
  pushKind('goldL', spec.goldL)
  pushKind('diamond', spec.diamond)
  pushKind('rock', spec.rock)
  pushKind('bag', spec.bag)
  pushKind('tnt', spec.tnt)
  for (const kind of queue) {
    const deep = kind === 'goldL' || kind === 'rock'
    tryItem(kind, deep ? 360 : 190, deep ? 600 : 560)
  }

  const obstacles: Circle[] = moles.map((mole) => ({ x: mole.x, y: mole.y, r: mole.r }))
  const clampItem = (entry: Item) => {
    entry.x = Math.max(entry.r + 10, Math.min(FIELD_W - entry.r - 10, entry.x))
    entry.y = Math.max(entry.r + 168, Math.min(FIELD_H - entry.r - 14, entry.y))
  }
  const gap = (a: Circle, b: Circle) => {
    const dx = b.x - a.x
    const dy = b.y - a.y
    const dist = Math.hypot(dx, dy) || 0.01
    return { dx, dy, dist, need: a.r + b.r + 14 }
  }
  for (let pass = 0; pass < 16; pass++) {
    let hit = false
    for (let i = 0; i < items.length; i++) {
      const others: Circle[] = [...items.filter((_, index) => index !== i), ...obstacles]
      for (const other of others) {
        const { dx, dy, dist, need } = gap(items[i], other)
        if (dist >= need) continue
        if (fixed.has(items[i].id)) continue
        hit = true
        const push = need - dist + 0.4
        items[i].x -= (dx / dist) * push
        items[i].y -= (dy / dist) * push
        clampItem(items[i])
      }
    }
    if (!hit) break
  }
  const kept: Item[] = []
  for (const entry of items) {
    const crowded = [...kept, ...obstacles].some((other) => gap(entry, other).dist < other.r + entry.r + 8)
    if (!crowded || fixed.has(entry.id)) kept.push(entry)
  }
  items.length = 0
  items.push(...kept)

  return { spec, items, moles, seed }
}
