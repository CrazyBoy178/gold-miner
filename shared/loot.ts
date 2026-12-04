import { BAG_GOLD_MAX, BAG_GOLD_MIN, BAG_TIME, MAX_DYNAMITE, diamondValue, rockValue } from './constants.ts'
import { rngNext } from './rng.ts'
import type { LootResult } from './types.ts'

const TABLES = [
  [40, 65, 80, 90, 100],
  [42, 57, 77, 89, 100],
  [44, 52, 76, 88, 100],
  [40, 44, 72, 86, 100],
] as const

export function rollLoot(seed: number, clover: number, dynamite: number, polish: number, rockBook: number) {
  const table = TABLES[Math.max(0, Math.min(3, clover))]
  const roll = rngNext(seed)
  const mark = roll.value * 100
  let kind: 'gold' | 'rock' | 'diamond' | 'dynamite' | 'time' = 'time'
  if (mark < table[0]) kind = 'gold'
  else if (mark < table[1]) kind = 'rock'
  else if (mark < table[2]) kind = 'diamond'
  else if (mark < table[3]) kind = 'dynamite'
  seed = roll.seed

  let result: LootResult
  let value = 0
  let time = 0
  if (kind === 'gold') {
    const span = rngNext(seed)
    seed = span.seed
    value = BAG_GOLD_MIN + Math.floor(span.value * (BAG_GOLD_MAX - BAG_GOLD_MIN + 1))
    result = { kind: 'gold', value }
  } else if (kind === 'rock') {
    value = rockValue(rockBook)
    result = { kind: 'rock', value }
  } else if (kind === 'diamond') {
    value = diamondValue(polish)
    result = { kind: 'diamond', value }
  } else if (kind === 'dynamite' && dynamite < MAX_DYNAMITE) {
    dynamite += 1
    result = { kind: 'dynamite', stocked: true }
  } else if (kind === 'dynamite') {
    value = 50
    result = { kind: 'dynamite', stocked: false }
  } else {
    time = BAG_TIME
    result = { kind: 'time', seconds: BAG_TIME }
  }
  return { seed, result, value, time, dynamite }
}
