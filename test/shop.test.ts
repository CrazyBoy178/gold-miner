import assert from 'node:assert/strict'
import test from 'node:test'
import { BASE_TIME } from '../shared/constants.ts'
import { SHELF, buy, consumeBuffs, emptyTeam, priceOf, rollOffers } from '../shared/shop.ts'
import { rollLoot } from '../shared/loot.ts'

test('the stall refuses what the team cannot carry or afford', () => {
  const team = emptyTeam()
  assert.equal(buy(team, 'strength').ok, false)
  team.wallet = 20000
  assert.equal(buy(team, 'strength').ok, true)
  assert.equal(team.strength, 1)
  assert.equal(team.wallet, 20000 - 800)
  assert.equal(priceOf(team, 'strength'), null)
  assert.equal(buy(team, 'strength').ok, false)
  assert.equal(team.strength, 1)
  for (let i = 0; i < 5; i++) assert.equal(buy(team, 'dynamite').ok, true)
  assert.equal(buy(team, 'dynamite').ok, false)
  assert.equal(team.dynamite, 5)
  assert.equal(buy(team, 'time').ok, true)
  assert.equal(buy(team, 'time').ok, true)
  assert.equal(buy(team, 'time').ok, false)
  assert.equal(buy(team, 'potion').ok, true)
  assert.equal(buy(team, 'potion').ok, false)
  const started = consumeBuffs(team)
  assert.equal(started.timeLimit, BASE_TIME + 30)
  assert.equal(started.potion, true)
  assert.equal(team.pendingTime, 0)
  assert.equal(team.pendingPotion, false)
  assert.equal(team.dynamite, 5)
})

test('each stall shows three random goods from the shelf', () => {
  const team = emptyTeam()
  const first = rollOffers(11, team)
  const again = rollOffers(11, team)
  assert.deepEqual(again.offers, first.offers)
  assert.equal(first.offers.length, 3)
  assert.equal(new Set(first.offers).size, 3)
  for (const id of first.offers) assert.ok(SHELF.includes(id))
  const full = emptyTeam()
  full.strength = 1
  full.polish = 1
  full.rockBook = 1
  full.clover = 1
  full.dynamite = 5
  full.pendingTime = 2
  assert.deepEqual(rollOffers(11, full).offers, [])
  let sawDynamite = false
  let sawOther = false
  for (let seed = 1; seed < 40; seed++) {
    const offers = rollOffers(seed, team).offers
    if (offers.includes('dynamite')) sawDynamite = true
    if (offers.some((id) => id !== 'dynamite')) sawOther = true
  }
  assert.equal(sawDynamite && sawOther, true)
})

test('clover shifts bags off rocks and a full belt does not grow past five', () => {
  let rocks = 0
  let seed = 99
  for (let i = 0; i < 200; i++) {
    const rolled = rollLoot(seed, 0, 0, 0, 0)
    seed = rolled.seed
    if (rolled.result.kind === 'rock') rocks += 1
  }
  let luckyRocks = 0
  seed = 99
  for (let i = 0; i < 200; i++) {
    const rolled = rollLoot(seed, 3, 0, 0, 0)
    seed = rolled.seed
    if (rolled.result.kind === 'rock') luckyRocks += 1
  }
  assert.ok(luckyRocks < rocks)
  let dynamiteRolls = 0
  let stocked = 0
  seed = 3
  for (let i = 0; i < 80; i++) {
    const rolled = rollLoot(seed, 3, 5, 2, 1)
    seed = rolled.seed
    if (rolled.result.kind === 'dynamite') {
      dynamiteRolls += 1
      if (rolled.result.stocked) stocked += 1
      assert.equal(rolled.dynamite, 5)
    }
  }
  assert.ok(dynamiteRolls > 0)
  assert.equal(stocked, 0)
})
