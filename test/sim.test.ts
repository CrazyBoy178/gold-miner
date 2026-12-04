import assert from 'node:assert/strict'
import test from 'node:test'
import { ANCHORS, FIELD_H, FIELD_W, HOOK_R, REST_LENGTH, diamondValue, hookTip, swingAngle } from '../shared/constants.ts'
import { fieldCeiling, generateLevel, levelSpec } from '../shared/level.ts'
import {
  IDLE_INPUT,
  createMatch,
  step,
  testMatch,
  zeroMods,
  type SimState,
  type StepInput,
} from '../shared/sim.ts'
import type { Item, Mole } from '../shared/types.ts'

const NONE: StepInput = IDLE_INPUT

function arm(state: SimState, slot: 0 | 1, x: number, y: number, r: number) {
  const anchor = ANCHORS[slot]
  const ox = anchor.x
  const oy = anchor.y + REST_LENGTH
  const dist = Math.hypot(x - ox, y - oy)
  state.hooks[slot].angle = Math.atan2(x - ox, y - oy)
  state.hooks[slot].length = REST_LENGTH + Math.max(0, dist - HOOK_R - r - 6)
  state.hooks[slot].state = 'extending'
  state.hooks[slot].carry = null
  state.hooks[slot].fast = false
}

function item(partial: Partial<Item> & Pick<Item, 'id' | 'kind' | 'x' | 'y'>): Item {
  const radius = partial.r ?? 14
  return {
    r: radius,
    value: partial.value ?? 50,
    mass: partial.mass ?? 1,
    alive: true,
    ...partial,
  }
}

function mole(partial: Partial<Mole> & Pick<Mole, 'id' | 'x' | 'y'>): Mole {
  return {
    kind: 'mole',
    r: 15,
    value: 25,
    mass: 2.1,
    dir: 1,
    speed: 60,
    minX: 36,
    maxX: 324,
    alive: true,
    pushingId: null,
    prevX: partial.x,
    prevY: partial.y,
    ...partial,
  }
}

test('same level layout and same inputs stay in lockstep', () => {
  const mods = zeroMods()
  const run = () => {
    const state = createMatch(4, mods, 1)
    for (let i = 0; i < 180; i++) {
      const fire: [boolean, boolean] = [i === 12 || i === 80, i === 40]
      step(state, { ...NONE, fire })
    }
    return JSON.stringify({
      progress: state.progress,
      items: state.items.map((entry) => [entry.id, entry.x, entry.y, entry.alive]),
      moles: state.moles.map((entry) => [entry.id, entry.x, entry.alive]),
      seed: state.seed,
    })
  }
  assert.equal(run(), run())
})

test('one item is scored once when two hooks reach it', () => {
  const state = testMatch()
  state.items.push(item({ id: 1, kind: 'goldM', x: 180, y: 360, value: 140, mass: 2.3, r: 19 }))
  arm(state, 0, 180, 360, 19)
  arm(state, 1, 180, 360, 19)
  step(state, NONE)
  const carries = state.hooks.filter((hook) => hook.carry).length
  assert.equal(carries, 1)
  for (let i = 0; i < 500 && state.hooks.some((hook) => hook.state !== 'swinging'); i++) step(state, NONE)
  assert.equal(state.progress, 140)
})

test('shop dynamite drops the carried item without score', () => {
  const state = testMatch()
  state.dynamite = 2
  state.hooks[0].state = 'retracting'
  state.hooks[0].length = 240
  state.hooks[0].carry = { id: 7, kind: 'goldL', value: 380, mass: 4.4, r: 27, bag: false }
  const events = step(state, { ...NONE, blast: [true, false] })
  assert.equal(events.some((event) => event.type === 'blasted'), true)
  assert.equal(state.dynamite, 1)
  assert.equal(state.hooks[0].carry, null)
  for (let i = 0; i < 200; i++) step(state, NONE)
  assert.equal(state.progress, 0)
})

test('a grabbed explosive destroys neighbors and does not pay', () => {
  const state = testMatch()
  state.items.push(
    item({ id: 1, kind: 'tnt', x: 180, y: 320, r: 16, value: 0, mass: 0.4 }),
    item({ id: 2, kind: 'goldL', x: 210, y: 340, r: 27, value: 380, mass: 4.4 }),
    item({ id: 3, kind: 'rock', x: 150, y: 350, r: 22, value: 15, mass: 5 }),
    item({ id: 4, kind: 'diamond', x: 40, y: 560, r: 11, value: 480, mass: 0.5 }),
  )
  arm(state, 0, 180, 320, 16)
  step(state, NONE)
  assert.equal(state.items.find((entry) => entry.id === 2)?.alive, false)
  assert.equal(state.items.find((entry) => entry.id === 3)?.alive, false)
  assert.equal(state.items.find((entry) => entry.id === 4)?.alive, true)
  for (let i = 0; i < 300; i++) step(state, NONE)
  assert.equal(state.progress, 0)
  assert.equal(state.dynamite, 5)
})

test('explosive chain stops at four packs', () => {
  const state = testMatch()
  for (let i = 0; i < 5; i++) {
    state.items.push(item({ id: i + 1, kind: 'tnt', x: 40 + i * 60, y: 400, r: 16, value: 0, mass: 0.4 }))
  }
  arm(state, 0, 40, 400, 16)
  const events = step(state, NONE)
  const exploded = events.find((event) => event.type === 'exploded')
  assert.ok(exploded && exploded.type === 'exploded')
  const dead = state.items.filter((entry) => !entry.alive).length
  assert.equal(dead, 4)
  assert.equal(state.items.some((entry) => entry.alive && entry.kind === 'tnt'), true)
  assert.equal(state.progress, 0)
})

test('a mole walks past gold and leaves it where it spawned', () => {
  const state = testMatch()
  state.moles.push(mole({ id: 1, x: 80, y: 300, dir: 1, speed: 200, maxX: 340 }))
  state.items.push(item({ id: 2, kind: 'goldS', x: 160, y: 300, r: 13, value: 50 }))
  for (let i = 0; i < 40; i++) step(state, NONE)
  assert.equal(state.items[0].x, 160)
  assert.equal(state.items[0].y, 300)
  assert.equal(state.items[0].alive, true)
  assert.equal(state.progress, 0)
})

test('a fired hook follows its own aim, not the rope from the miner', () => {
  const state = testMatch()
  const angle = 0.9
  const anchor = ANCHORS[0]
  const s = Math.sin(angle)
  const c = Math.cos(angle)
  const aimed = { x: anchor.x + s * 160, y: anchor.y + REST_LENGTH + c * 160 }
  const alongRope = { x: anchor.x + s * 220, y: anchor.y + c * 220 }
  state.items.push(
    item({ id: 1, kind: 'goldS', x: aimed.x, y: aimed.y, r: 13, value: 50 }),
    item({ id: 2, kind: 'goldS', x: alongRope.x, y: alongRope.y, r: 13, value: 50 }),
  )
  state.hooks[0].state = 'extending'
  state.hooks[0].angle = angle
  state.hooks[0].length = REST_LENGTH
  for (let i = 0; i < 40 && !state.hooks[0].carry; i++) step(state, NONE)
  assert.equal(state.hooks[0].carry?.id, 1)
  assert.equal(state.items.find((entry) => entry.id === 2)?.alive, true)
  const tip = hookTip(0, angle, state.hooks[0].length)
  const travel = state.hooks[0].length - REST_LENGTH
  assert.ok(Math.abs(tip.x - (anchor.x + s * travel)) < 1e-6)
  assert.ok(Math.abs(tip.y - (anchor.y + REST_LENGTH + c * travel)) < 1e-6)
})

test('a sideways hook turns around at the edge and swing stays downward', () => {
  const state = testMatch()
  state.hooks[0].state = 'extending'
  state.hooks[0].angle = -1.1
  state.hooks[0].length = 42
  for (let i = 0; i < 40 && state.hooks[0].state === 'extending'; i++) step(state, NONE)
  assert.equal(state.hooks[0].state, 'retracting')
  assert.equal(state.hooks[0].fast, true)
  const tip = hookTip(0, state.hooks[0].angle, state.hooks[0].length)
  assert.ok(tip.x >= 0 && tip.x <= FIELD_W, `x ${tip.x}`)
  assert.ok(tip.y >= ANCHORS[0].y && tip.y <= FIELD_H, `y ${tip.y}`)
  for (let t = 0; t < 12; t += 0.05) {
    for (const slot of [0, 1] as const) {
      const angle = swingAngle(slot, t)
      assert.ok(Math.cos(angle) > 0.3, `aim ${angle}`)
      assert.ok(Math.abs(swingAngle(0, t, true)) <= 1.05 + 1e-6)
    }
  }
  const solo = createMatch(1, zeroMods(), 0, 60, true)
  assert.equal(solo.solo, true)
  assert.equal(hookTip(0, 0, 80, true).x, 180)
})

test('spawned items do not overlap', () => {
  for (const level of [1, 2, 4, 8]) {
    for (const layoutSeed of [0, 1, 99]) {
      const field = generateLevel(level, zeroMods(), layoutSeed)
      for (let i = 0; i < field.items.length; i++) {
        for (let j = i + 1; j < field.items.length; j++) {
          const a = field.items[i]
          const b = field.items[j]
          const dist = Math.hypot(a.x - b.x, a.y - b.y)
          assert.ok(dist >= a.r + b.r + 7, `level ${level} seed ${layoutSeed} ${a.kind}@${a.x},${a.y} ${b.kind}@${b.x},${b.y} ${dist}`)
        }
      }
    }
  }
})

test('hooking the diamond mole pays the polished diamond', () => {
  const state = testMatch()
  state.mods.polish = 2
  const value = diamondValue(2)
  state.moles.push(mole({
    id: 3,
    kind: 'diamondMole',
    x: 180,
    y: 340,
    r: 12,
    value,
    mass: 0.85,
    speed: 0,
  }))
  arm(state, 0, 180, 340, 12)
  step(state, NONE)
  assert.equal(state.hooks[0].carry?.kind, 'diamondMole')
  for (let i = 0; i < 400 && state.hooks[0].state !== 'swinging'; i++) step(state, NONE)
  assert.equal(state.progress, value)
})

test('the clock has to run out before the target can pass the level', () => {
  const ahead = testMatch()
  ahead.target = 100
  ahead.progress = 150
  ahead.timeLeft = 2
  step(ahead, NONE)
  assert.equal(ahead.over, false)
  ahead.timeLeft = 0.01
  const passed = step(ahead, NONE)
  assert.equal(ahead.over, true)
  assert.equal(ahead.passed, true)
  assert.ok(passed.some((event) => event.type === 'passed'))

  const short = testMatch()
  short.target = 100
  short.progress = 99
  short.timeLeft = 0.01
  const failed = step(short, NONE)
  assert.equal(short.over, true)
  assert.equal(short.passed, false)
  assert.ok(failed.some((event) => event.type === 'failed'))
})

test('an empty mine settles before the clock runs out', () => {
  const won = testMatch()
  won.items.push(item({ id: 1, kind: 'goldM', x: 180, y: 360 }))
  won.items[0].alive = false
  won.target = 100
  won.progress = 100
  won.timeLeft = 40
  const passed = step(won, NONE)
  assert.equal(won.over, true)
  assert.equal(won.passed, true)
  assert.ok(won.timeLeft > 30)
  assert.ok(passed.some((event) => event.type === 'passed'))

  const lost = testMatch()
  lost.items.push(item({ id: 1, kind: 'goldM', x: 180, y: 360 }))
  lost.moles.push(mole({ id: 2, x: 80, y: 400, alive: false }))
  lost.items[0].alive = false
  lost.target = 100
  lost.progress = 40
  lost.timeLeft = 40
  const failed = step(lost, NONE)
  assert.equal(lost.over, true)
  assert.equal(lost.passed, false)
  assert.ok(failed.some((event) => event.type === 'failed'))

  const remaining = testMatch()
  remaining.items.push(item({ id: 1, kind: 'goldM', x: 180, y: 360 }))
  remaining.timeLeft = 40
  step(remaining, NONE)
  assert.equal(remaining.over, false)

  const carrying = testMatch()
  carrying.items.push(item({ id: 1, kind: 'goldL', x: 180, y: 360, alive: false }))
  carrying.hooks[0].carry = { id: 1, kind: 'goldL', value: 380, mass: 4.4, r: 27, bag: false }
  carrying.hooks[0].state = 'swinging'
  carrying.target = 100
  carrying.progress = 0
  carrying.timeLeft = 40
  step(carrying, NONE)
  assert.equal(carrying.over, false)
})

test('level clock starts at 60 and the run eventually outgrows the mine', () => {
  for (const level of [1, 2, 8, 15]) assert.equal(levelSpec(level).timeLimit, 60)
  assert.equal(levelSpec(1).moles, 0)
  assert.ok(levelSpec(2).moles > 0)
  assert.equal(levelSpec(2).diamondMoles, 0)
  assert.ok(levelSpec(3).diamondMoles > 0)
  assert.ok(levelSpec(4).target > levelSpec(1).target)
  const first = createMatch(1, zeroMods(), 0)
  assert.equal(first.timeLeft, 60)
  assert.equal(first.moles.length, 0)
  const mods = { strength: 1, polish: 1, rockBook: 1, clover: 1, potion: true }
  let impossible = 0
  for (let level = 1; level <= 40; level++) {
    const field = fieldCeiling(level, mods)
    if (field.spec.target > field.sum) {
      impossible = level
      break
    }
  }
  assert.ok(impossible >= 8 && impossible <= 36, `impossible at ${impossible}`)
  const again = generateLevel(6, zeroMods())
  const twice = generateLevel(6, zeroMods())
  assert.deepEqual(again.items.map((entry) => [entry.kind, entry.x, entry.y]), twice.items.map((entry) => [entry.kind, entry.x, entry.y]))
  assert.ok(again.items.some((entry) => entry.x > 0 && entry.x < FIELD_W))
  const one = generateLevel(1, zeroMods(), 1)
  const other = generateLevel(1, zeroMods(), 2)
  const repeat = generateLevel(1, zeroMods(), 1)
  assert.deepEqual(one.items.map((entry) => [entry.kind, entry.x, entry.y]), repeat.items.map((entry) => [entry.kind, entry.x, entry.y]))
  assert.ok(one.items.some((entry, index) => {
    const twin = other.items[index]
    return !twin || entry.x !== twin.x || entry.y !== twin.y
  }))
})
