export function hashSeed(level: number) {
  let x = (Math.floor(level) * 374761393 + 668265263) >>> 0
  x = Math.imul(x ^ (x >>> 13), 1274126177)
  return (x ^ (x >>> 16)) >>> 0
}

export function rngNext(seed: number) {
  let a = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(a ^ (a >>> 15), a | 1)
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296
  return { seed: a >>> 0, value }
}

export function rngRange(seed: number, min: number, max: number) {
  const next = rngNext(seed)
  return { seed: next.seed, value: min + (max - min) * next.value }
}
