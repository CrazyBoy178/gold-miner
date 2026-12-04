import {
  BASE_TIME,
  BLAST_RADIUS,
  DT,
  EXTEND_SPEED,
  FIELD_W,
  HOOK_R,
  MAX_CHAIN,
  REST_LENGTH,
  hookTip,
  pullSpeed,
  ropeLimit,
  swingAngle,
} from './constants.ts'
import { generateLevel } from './level.ts'
import { rollLoot } from './loot.ts'
import { hashSeed } from './rng.ts'
import type {
  Carry,
  Hook,
  Item,
  Mods,
  Mole,
  SimEvent,
  SnapHook,
  Snapshot,
} from './types.ts'

export type SimState = {
  level: number
  tick: number
  elapsed: number
  timeLeft: number
  progress: number
  target: number
  dynamite: number
  mods: Mods
  items: Item[]
  moles: Mole[]
  hooks: [Hook, Hook]
  seed: number
  over: boolean
  passed: boolean
  solo: boolean
  events: SimEvent[]
}

export type StepInput = {
  fire: [boolean, boolean]
  blast: [boolean, boolean]
  frozen: [boolean, boolean]
}

export const IDLE_INPUT: StepInput = {
  fire: [false, false],
  blast: [false, false],
  frozen: [false, false],
}

export function zeroMods(): Mods {
  return { strength: 0, polish: 0, rockBook: 0, clover: 0, potion: false }
}

function makeHook(slot: 0 | 1, solo = false): Hook {
  return {
    state: 'swinging',
    angle: swingAngle(slot, 0, solo),
    length: REST_LENGTH,
    carry: null,
    fast: false,
  }
}

export function testMatch(): SimState {
  return {
    level: 1,
    tick: 0,
    elapsed: 0,
    timeLeft: 1000,
    progress: 0,
    target: 999999,
    dynamite: 5,
    mods: zeroMods(),
    items: [],
    moles: [],
    hooks: [makeHook(0), makeHook(1)],
    seed: 1,
    over: false,
    passed: false,
    solo: false,
    events: [],
  }
}

export function createMatch(level: number, mods: Mods, dynamite: number, timeLimit = BASE_TIME, solo = false, layoutSeed = 0): SimState {
  const field = generateLevel(level, mods, layoutSeed)
  return {
    level: field.spec.level,
    tick: 0,
    elapsed: 0,
    timeLeft: timeLimit,
    progress: 0,
    target: field.spec.target,
    dynamite,
    mods,
    items: field.items,
    moles: field.moles,
    hooks: [makeHook(0, solo), makeHook(1, solo)],
    seed: (hashSeed(field.spec.level) ^ layoutSeed ^ 0x9e3779b9) >>> 0,
    over: false,
    passed: false,
    solo,
    events: [],
  }
}

type Target = {
  key: string
  id: number
  dist: number
  item: Item | null
  mole: Mole | null
}

function distPointToSeg(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const abx = bx - ax
  const aby = by - ay
  const ab2 = abx * abx + aby * aby
  const t = ab2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * abx + (py - ay) * aby) / ab2))
  const dx = px - (ax + abx * t)
  const dy = py - (ay + aby * t)
  return Math.hypot(dx, dy)
}

function inBlast(x: number, y: number, r: number, ox: number, oy: number) {
  return Math.hypot(x - ox, y - oy) - r <= BLAST_RADIUS
}

function closest(state: SimState, slot: 0 | 1, from: number, to: number, skip: Set<string>): Target | null {
  const hook = state.hooks[slot]
  const start = hookTip(slot, hook.angle, from, state.solo)
  const end = hookTip(slot, hook.angle, to, state.solo)
  let best: Target | null = null
  const consider = (key: string, id: number, dist: number, item: Item | null, mole: Mole | null, radius: number) => {
    if (skip.has(key) || dist > HOOK_R + radius) return
    if (!best || dist < best.dist) best = { key, id, dist, item, mole }
  }
  for (const item of state.items) {
    if (!item.alive) continue
    const dist = distPointToSeg(item.x, item.y, start.x, start.y, end.x, end.y)
    consider(`i${item.id}`, item.id, dist, item, null, item.r)
  }
  for (const mole of state.moles) {
    if (!mole.alive) continue
    const alongHook = Math.min(
      distPointToSeg(mole.prevX, mole.prevY, start.x, start.y, end.x, end.y),
      distPointToSeg(mole.x, mole.y, start.x, start.y, end.x, end.y),
    )
    const alongMole = distPointToSeg(end.x, end.y, mole.prevX, mole.prevY, mole.x, mole.y)
    consider(`m${mole.id}`, mole.id, Math.min(alongHook, alongMole), null, mole, mole.r)
  }
  return best
}

function releaseCarry(state: SimState, id: number) {
  for (const hook of state.hooks) {
    if (hook.carry?.id !== id) continue
    hook.carry = null
    hook.fast = true
    if (hook.state !== 'swinging') hook.state = 'retracting'
  }
}

function explode(state: SimState, origin: Item) {
  const removedIds: number[] = []
  const blasts: { x: number; y: number }[] = []
  const seen = new Set<number>()
  const queue: Item[] = [origin]
  let tntCount = 0
  while (queue.length > 0 && tntCount < MAX_CHAIN) {
    const tnt = queue.shift()
    if (!tnt || seen.has(tnt.id)) continue
    seen.add(tnt.id)
    tntCount += 1
    tnt.alive = false
    removedIds.push(tnt.id)
    blasts.push({ x: tnt.x, y: tnt.y })
    releaseCarry(state, tnt.id)
    for (const item of state.items) {
      if (!item.alive || item.id === tnt.id || !inBlast(item.x, item.y, item.r, tnt.x, tnt.y)) continue
      if (item.kind === 'tnt') {
        if (!seen.has(item.id) && tntCount + queue.length < MAX_CHAIN) queue.push(item)
        continue
      }
      item.alive = false
      removedIds.push(item.id)
      releaseCarry(state, item.id)
    }
    for (const mole of state.moles) {
      if (!mole.alive || !inBlast(mole.x, mole.y, mole.r, tnt.x, tnt.y)) continue
      mole.alive = false
      removedIds.push(mole.id)
      releaseCarry(state, mole.id)
    }
    for (const slot of [0, 1] as const) {
      const hook = state.hooks[slot]
      if (!hook.carry) continue
      const tip = hookTip(slot, hook.angle, hook.length, state.solo)
      if (!inBlast(tip.x, tip.y, hook.carry.r, tnt.x, tnt.y)) continue
      removedIds.push(hook.carry.id)
      hook.carry = null
      hook.fast = true
      hook.state = 'retracting'
    }
  }
  state.events.push({ type: 'exploded', blasts, removedIds })
}

function attach(state: SimState, slot: 0 | 1, carry: Carry) {
  const hook = state.hooks[slot]
  hook.carry = carry
  hook.state = 'retracting'
  hook.fast = false
  state.events.push({ type: 'grabbed', slot, id: carry.id, kind: carry.kind })
}

function deliver(state: SimState, slot: 0 | 1) {
  const hook = state.hooks[slot]
  hook.length = REST_LENGTH
  hook.state = 'swinging'
  hook.fast = false
  const carry = hook.carry
  hook.carry = null
  if (!carry) return
  if (carry.bag) {
    const rolled = rollLoot(state.seed, state.mods.clover, state.dynamite, state.mods.polish, state.mods.rockBook)
    state.seed = rolled.seed
    state.dynamite = rolled.dynamite
    state.timeLeft += rolled.time
    state.progress += rolled.value
    state.events.push({ type: 'loot', slot, id: carry.id, result: rolled.result })
    return
  }
  state.progress += carry.value
  state.events.push({ type: 'delivered', slot, id: carry.id, kind: carry.kind, value: carry.value })
}

function moveMoles(state: SimState) {
  for (const mole of state.moles) {
    if (!mole.alive) continue
    mole.prevX = mole.x
    mole.prevY = mole.y
    mole.pushingId = null
    mole.x += mole.dir * mole.speed * DT
    if (mole.kind === 'diamondMole') {
      if (mole.x < mole.r || mole.x > FIELD_W - mole.r) {
        mole.alive = false
        state.events.push({ type: 'moleLeft', id: mole.id })
      }
      continue
    }
    if (mole.x < mole.minX) {
      mole.x = mole.minX
      mole.dir = 1
    } else if (mole.x > mole.maxX) {
      mole.x = mole.maxX
      mole.dir = -1
    }
  }
}

function resolveGrabs(state: SimState, from: [number, number]) {
  const skip = new Set<string>()
  const picks: Array<Target | null> = [null, null]
  for (const slot of [0, 1] as const) {
    const hook = state.hooks[slot]
    if (hook.state !== 'extending') continue
    picks[slot] = closest(state, slot, from[slot], hook.length, skip)
  }
  if (picks[0] && picks[1] && picks[0].key === picks[1].key && picks[0].item?.kind !== 'tnt') {
    const loser: 0 | 1 = picks[0].dist <= picks[1].dist ? 1 : 0
    skip.add(picks[loser]!.key)
    const hook = state.hooks[loser]
    picks[loser] = closest(state, loser, from[loser], hook.length, skip)
  }
  for (const slot of [0, 1] as const) {
    const pick = picks[slot]
    if (!pick) continue
    const hook = state.hooks[slot]
    if (pick.item) {
      if (!pick.item.alive) {
        hook.state = 'retracting'
        hook.fast = true
        hook.carry = null
        continue
      }
      if (pick.item.kind === 'tnt') {
        explode(state, pick.item)
        hook.state = 'retracting'
        hook.carry = null
        hook.fast = true
        continue
      }
      pick.item.alive = false
      attach(state, slot, {
        id: pick.item.id,
        kind: pick.item.kind,
        value: pick.item.value,
        mass: pick.item.mass,
        r: pick.item.r,
        bag: pick.item.kind === 'bag',
      })
      continue
    }
    if (!pick.mole) continue
    if (!pick.mole.alive) {
      hook.state = 'retracting'
      hook.fast = true
      hook.carry = null
      continue
    }
    pick.mole.alive = false
    pick.mole.pushingId = null
    attach(state, slot, {
      id: pick.mole.id,
      kind: pick.mole.kind,
      value: pick.mole.value,
      mass: pick.mole.mass,
      r: pick.mole.r,
      bag: false,
    })
  }
}

export function step(state: SimState, input: StepInput = IDLE_INPUT) {
  if (state.over) return [] as SimEvent[]
  state.events = []
  const from: [number, number] = [state.hooks[0].length, state.hooks[1].length]
  for (const slot of [0, 1] as const) {
    if (input.frozen[slot]) continue
    const hook = state.hooks[slot]
    if (input.blast[slot] && hook.state === 'retracting' && hook.carry && state.dynamite > 0) {
      state.dynamite -= 1
      state.events.push({ type: 'blasted', slot, id: hook.carry.id })
      hook.carry = null
      hook.fast = true
    }
    if (hook.state === 'swinging') hook.angle = swingAngle(slot, state.elapsed + DT, state.solo)
    if (input.fire[slot] && hook.state === 'swinging') hook.state = 'extending'
  }
  for (const slot of [0, 1] as const) {
    if (input.frozen[slot]) continue
    const hook = state.hooks[slot]
    if (hook.state === 'extending') {
      const limit = ropeLimit(slot, hook.angle, state.solo)
      hook.length = Math.min(limit.length, hook.length + EXTEND_SPEED * DT)
    } else if (hook.state === 'retracting') {
      const mass = hook.carry ? hook.carry.mass : null
      const speed = pullSpeed(mass, state.mods.strength, state.mods.potion, hook.fast)
      hook.length = Math.max(REST_LENGTH, hook.length - speed * DT)
      if (hook.length <= REST_LENGTH + 0.001) deliver(state, slot)
    }
  }
  moveMoles(state)
  resolveGrabs(state, from)
  for (const slot of [0, 1] as const) {
    const hook = state.hooks[slot]
    if (hook.state !== 'extending') continue
    const limit = ropeLimit(slot, hook.angle, state.solo)
    if (hook.length < limit.length - 0.01) continue
    hook.length = limit.length
    hook.state = 'retracting'
    hook.fast = limit.edge
  }
  state.timeLeft -= DT
  state.elapsed += DT
  state.tick += 1
  const cleared =
    state.items.length + state.moles.length > 0 &&
    state.items.every((item) => !item.alive) &&
    state.moles.every((mole) => !mole.alive) &&
    state.hooks.every((hook) => !hook.carry)
  if (state.timeLeft <= 0 || cleared) {
    state.over = true
    state.passed = state.progress >= state.target
    state.events.push({ type: state.passed ? 'passed' : 'failed' })
  }
  return state.events
}

function snapHook(state: SimState, slot: 0 | 1, hold: boolean): SnapHook {
  const hook = state.hooks[slot]
  let speed = 0
  if (!hold && hook.state === 'extending') speed = EXTEND_SPEED
  else if (!hold && hook.state === 'retracting') {
    speed = -pullSpeed(hook.carry ? hook.carry.mass : null, state.mods.strength, state.mods.potion, hook.fast)
  }
  return {
    state: hook.state,
    angle: hook.angle,
    length: hook.length,
    speed,
    hold,
    carry: hook.carry ? { id: hook.carry.id, kind: hook.carry.kind, r: hook.carry.r } : null,
  }
}

export function toSnapshot(state: SimState, wallet: number, hold: [boolean, boolean] = [false, false]): Snapshot {
  return {
    type: 'snapshot',
    tick: state.tick,
    elapsed: state.elapsed,
    level: state.level,
    timeLeft: state.timeLeft,
    progress: state.progress,
    target: state.target,
    wallet,
    dynamite: state.dynamite,
    hooks: [snapHook(state, 0, hold[0]), snapHook(state, 1, hold[1])],
    items: state.items.filter((item) => item.alive).map((item) => ({
      id: item.id,
      kind: item.kind,
      x: item.x,
      y: item.y,
      r: item.r,
    })),
    moles: state.moles.filter((mole) => mole.alive).map((mole) => ({
      id: mole.id,
      kind: mole.kind,
      x: mole.x,
      y: mole.y,
      r: mole.r,
      dir: mole.dir,
    })),
  }
}
