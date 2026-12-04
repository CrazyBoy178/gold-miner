import assert from 'node:assert/strict'
import test from 'node:test'
import { levelTarget } from '../shared/level.ts'
import { connect, forceProgress, resetRooms, stockShop, type GameSocket } from '../server/rooms.ts'
import { SHELF } from '../shared/shop.ts'
import type { ServerMsg } from '../shared/types.ts'

process.env.GOLD_COUNTDOWN_MS = '20'

class Fake implements GameSocket {
  readyState = 1
  msgs: ServerMsg[] = []
  send(data: string) {
    this.msgs.push(JSON.parse(data) as ServerMsg)
  }
}

function lastState(socket: Fake) {
  const states = socket.msgs.filter((message) => message.type === 'state')
  return states[states.length - 1]
}

async function waitFor(check: () => boolean) {
  const start = Date.now()
  while (!check()) {
    if (Date.now() - start > 2000) throw new Error('timed out')
    await new Promise((resolve) => setTimeout(resolve, 15))
  }
}

test('two players share a room, a level, and the stall', async () => {
  resetRooms()
  const host = new Fake()
  const guest = new Fake()
  const hostLink = connect(host)
  const guestLink = connect(guest)
  hostLink.message(JSON.stringify({ type: 'create' }))
  const welcome = host.msgs.find((message) => message.type === 'welcome')
  assert.ok(welcome && welcome.type === 'welcome')
  guestLink.message(JSON.stringify({ type: 'join', room: welcome.state.code }))
  assert.equal(lastState(host).players.length, 2)
  hostLink.message(JSON.stringify({ type: 'ready', down: true }))
  const waiting = lastState(host)
  assert.equal(waiting.phase, 'lobby')
  assert.equal(waiting.countdown, null)
  assert.equal(waiting.players.find((player) => player.slot === 0)?.ready, true)
  assert.equal(waiting.players.find((player) => player.slot === 1)?.ready, false)
  guestLink.message(JSON.stringify({ type: 'ready', down: true }))
  await waitFor(() => guest.msgs.some((message) => message.type === 'snapshot'))
  assert.equal(lastState(host).phase, 'playing')
  assert.equal(lastState(host).countdown, null)
  const snap = guest.msgs.find((message) => message.type === 'snapshot')
  assert.ok(snap && snap.type === 'snapshot')
  assert.equal(snap.level, 1)
  assert.ok(snap.timeLeft <= 60 && snap.timeLeft > 58)
  assert.equal(snap.target, levelTarget(1))
  assert.equal(snap.moles.length, 0)
  guestLink.message(JSON.stringify({ type: 'buy', id: 'strength' }))
  assert.ok(guest.msgs.some((message) => message.type === 'error' && message.text === '现在不能买'))
  forceProgress(welcome.state.code, snap.target)
  await waitFor(() => lastState(host).phase === 'shop')
  const passed = lastState(host)
  assert.equal(passed.wallet, snap.target)
  assert.equal(passed.level, 2)
  assert.equal(passed.shop.nextTime, 60)
  assert.ok(passed.shop.offers.length > 0 && passed.shop.offers.length <= 3)
  for (const id of passed.shop.offers) assert.ok(SHELF.includes(id))
  stockShop(welcome.state.code, ['dynamite', 'strength'])
  hostLink.message(JSON.stringify({ type: 'buy', id: 'polish' }))
  assert.ok(host.msgs.some((message) => message.type === 'error' && message.text === '这件这次没上架'))
  hostLink.message(JSON.stringify({ type: 'buy', id: 'dynamite' }))
  assert.equal(lastState(guest).wallet, snap.target - 300)
  assert.equal(lastState(guest).shop.dynamite, 1)
  assert.ok(lastState(guest).shop.offers.includes('dynamite'))
  hostLink.message(JSON.stringify({ type: 'ready', down: true }))
  assert.equal(lastState(host).phase, 'shop')
  assert.equal(lastState(guest).players.find((player) => player.slot === 1)?.ready, false)
  guestLink.message(JSON.stringify({ type: 'ready', down: true }))
  await waitFor(() => lastState(host).phase === 'playing')
  assert.equal(lastState(host).countdown, null)
  hostLink.close()
  guestLink.close()
  resetRooms()
})

test('solo starts from one ready and refuses a second player', async () => {
  resetRooms()
  const host = new Fake()
  const hostLink = connect(host)
  hostLink.message(JSON.stringify({ type: 'create', solo: true }))
  const welcome = host.msgs.find((message) => message.type === 'welcome')
  assert.ok(welcome && welcome.type === 'welcome')
  assert.equal(welcome.state.solo, true)
  assert.equal(welcome.state.players.length, 1)
  const stranger = new Fake()
  connect(stranger).message(JSON.stringify({ type: 'join', room: welcome.state.code }))
  assert.ok(stranger.msgs.some((message) => message.type === 'error' && message.text === '这是单人矿井'))
  hostLink.message(JSON.stringify({ type: 'ready', down: true }))
  await waitFor(() => host.msgs.some((message) => message.type === 'snapshot'))
  const snap = host.msgs.find((message) => message.type === 'snapshot')
  assert.ok(snap && snap.type === 'snapshot')
  assert.equal(snap.hooks[1].hold, true)
  assert.equal(snap.hooks[0].hold, false)
  assert.equal(snap.target, levelTarget(1))
  hostLink.close()
  resetRooms()
})
