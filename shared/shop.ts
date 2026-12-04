import { BASE_TIME, MAX_DYNAMITE, MAX_TIME_BUYS, TIME_BONUS } from './constants.ts'
import { levelTarget } from './level.ts'
import { rngNext } from './rng.ts'
import type { ShopId } from './types.ts'

export type Team = {
  wallet: number
  strength: number
  polish: number
  rockBook: number
  clover: number
  dynamite: number
  pendingTime: number
  pendingPotion: boolean
}

export type CatalogRow = {
  id: ShopId
  name: string
  detail: string
  permanent: boolean
}

export const CATALOG: CatalogRow[] = [
  { id: 'strength', name: '大力水', detail: '这一局钩子拉回变成 1.25 倍。买下就一直有效，不能再买。', permanent: true },
  { id: 'polish', name: '宝石抛光剂', detail: '钻石和拿钻石的地鼠变成 1.5 倍价值。买下就一直有效，不能再买。', permanent: true },
  { id: 'rockBook', name: '石头收藏书', detail: '石头变成 2 倍价值。买下就一直有效，不能再买。', permanent: true },
  { id: 'clover', name: '幸运草', detail: '宝袋更常开出金子、钻石、炸药和加时。买下就一直有效，不能再买。', permanent: true },
  { id: 'dynamite', name: '炸药', detail: '拉回时按「炸」，丢掉钩上的东西，不加分。最多带 5 个。', permanent: false },
  { id: 'time', name: '加时', detail: '下一关在 60 秒上再加 15 秒。这一关最多加两次。', permanent: false },
]

export const SHELF: ShopId[] = ['dynamite', 'polish', 'strength', 'clover', 'rockBook', 'time']

const OWNED_PRICE: Record<'strength' | 'polish' | 'rockBook' | 'clover', number> = {
  strength: 800,
  polish: 700,
  rockBook: 600,
  clover: 700,
}

const ITEM_PRICE: Record<'dynamite' | 'time' | 'potion', number> = {
  dynamite: 300,
  time: 400,
  potion: 500,
}

export function emptyTeam(): Team {
  return {
    wallet: 0,
    strength: 0,
    polish: 0,
    rockBook: 0,
    clover: 0,
    dynamite: 0,
    pendingTime: 0,
    pendingPotion: false,
  }
}

export function rankOf(team: Team, id: ShopId) {
  if (id === 'strength') return team.strength
  if (id === 'polish') return team.polish
  if (id === 'rockBook') return team.rockBook
  if (id === 'clover') return team.clover
  return 0
}

export function forSale(team: Team, id: ShopId) {
  if (id === 'dynamite') return team.dynamite < MAX_DYNAMITE
  if (id === 'time') return team.pendingTime < MAX_TIME_BUYS
  if (id === 'potion') return !team.pendingPotion
  return priceOf(team, id) != null
}

export function rollOffers(seed: number, team: Team, count = 3) {
  let pool = SHELF.filter((id) => forSale(team, id))
  const offers: ShopId[] = []
  while (pool.length > 0 && offers.length < count) {
    const next = rngNext(seed)
    seed = next.seed
    const index = Math.min(pool.length - 1, Math.floor(next.value * pool.length))
    const pick = pool[index]
    if (!pick) break
    offers.push(pick)
    pool = pool.filter((_, i) => i !== index)
  }
  return { seed, offers }
}

export function priceOf(team: Team, id: ShopId) {
  if (id === 'dynamite' || id === 'time' || id === 'potion') return ITEM_PRICE[id]
  if (rankOf(team, id) >= 1) return null
  return OWNED_PRICE[id]
}

export function buy(team: Team, id: ShopId): { ok: true } | { ok: false; reason: string } {
  if (id === 'dynamite' && team.dynamite >= MAX_DYNAMITE) {
    return { ok: false, reason: '炸药最多带 5 个' }
  }
  if (id === 'time' && team.pendingTime >= MAX_TIME_BUYS) {
    return { ok: false, reason: '这一关最多加 30 秒' }
  }
  if (id === 'potion' && team.pendingPotion) {
    return { ok: false, reason: '强力药水一关只能带一瓶' }
  }
  const price = priceOf(team, id)
  if (price == null) return { ok: false, reason: '已经买过了' }
  if (team.wallet < price) return { ok: false, reason: '钱不够' }
  team.wallet -= price
  if (id === 'strength') team.strength = 1
  else if (id === 'polish') team.polish = 1
  else if (id === 'rockBook') team.rockBook = 1
  else if (id === 'clover') team.clover = 1
  else if (id === 'dynamite') team.dynamite += 1
  else if (id === 'time') team.pendingTime += 1
  else team.pendingPotion = true
  return { ok: true }
}

export function nextTimeLimit(team: Team) {
  return BASE_TIME + team.pendingTime * TIME_BONUS
}

export function consumeBuffs(team: Team) {
  const timeLimit = nextTimeLimit(team)
  const potion = team.pendingPotion
  team.pendingTime = 0
  team.pendingPotion = false
  return { timeLimit, potion }
}

export function shopSnapshot(team: Team, nextLevel: number, banner: string, offers: ShopId[]) {
  return {
    strength: team.strength,
    polish: team.polish,
    rockBook: team.rockBook,
    clover: team.clover,
    dynamite: team.dynamite,
    pendingTime: team.pendingTime,
    pendingPotion: team.pendingPotion,
    offers,
    nextLevel,
    nextTarget: levelTarget(nextLevel),
    nextTime: nextTimeLimit(team),
    banner,
  }
}
