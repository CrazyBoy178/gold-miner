import { randomBytes, randomUUID } from 'node:crypto'
import { BASE_TIME } from '../shared/constants.ts'
import { levelTarget } from '../shared/level.ts'
import { consumeBuffs, buy, emptyTeam, forSale, rollOffers, shopSnapshot, type Team } from '../shared/shop.ts'
import { createMatch, step, toSnapshot, type SimState } from '../shared/sim.ts'
import type { ClientMsg, Phase, PlayerView, RoomView, ServerMsg, ShopId, Vote } from '../shared/types.ts'

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const EMPTY_MS = 10 * 60 * 1000

export type GameSocket = {
  readyState: number
  send: (data: string) => void
  close?: () => void
}

type Player = {
  id: string
  token: string
  slot: 0 | 1
  ws: GameSocket | null
  ready: boolean
  vote: Vote | null
  online: boolean
}

type Room = {
  code: string
  solo: boolean
  players: [Player | null, Player | null]
  phase: Phase
  resumePhase: 'lobby' | 'shop' | 'failed'
  level: number
  team: Team
  sim: SimState | null
  shopBanner: string
  shopSeed: number
  layoutSeed: number
  offers: ShopId[]
  fail: { progress: number; target: number } | null
  banner: string
  countdown: number | null
  inputs: { fire: [boolean, boolean]; blast: [boolean, boolean] }
  timers: NodeJS.Timeout[]
  play?: NodeJS.Timeout
  disconnect?: NodeJS.Timeout
  emptyAt: number | null
}

const rooms = new Map<string, Room>()
const sockets = new Map<GameSocket, { code: string; slot: 0 | 1 }>()
let lanUrls: string[] = []

function disconnectMs() {
  return Number(process.env.GOLD_DISCONNECT_MS || 180_000)
}

export function setLanUrls(urls: string[]) {
  lanUrls = urls
}

export function resetRooms() {
  for (const room of rooms.values()) clearTimers(room)
  rooms.clear()
  sockets.clear()
}

function clearTimers(room: Room) {
  for (const timer of room.timers) clearTimeout(timer)
  room.timers = []
  if (room.play) clearInterval(room.play)
  room.play = undefined
  if (room.disconnect) clearTimeout(room.disconnect)
  room.disconnect = undefined
}

function codeOf() {
  let code = ''
  do {
    code = ''
    const bytes = randomBytes(4)
    for (let i = 0; i < 4; i++) code += ALPHABET[bytes[i] % ALPHABET.length]
  } while (rooms.has(code))
  return code
}

function send(socket: GameSocket | null, message: ServerMsg) {
  if (!socket || socket.readyState !== 1) return
  socket.send(JSON.stringify(message))
}

function view(room: Room, slot: 0 | 1): RoomView {
  const players: PlayerView[] = []
  for (const player of room.players) {
    if (!player) continue
    players.push({ slot: player.slot, online: player.online, ready: player.ready, vote: player.vote })
  }
  return {
    type: 'state',
    code: room.code,
    phase: room.phase,
    level: room.level,
    wallet: room.team.wallet,
    you: slot,
    players,
    shop: shopSnapshot(room.team, room.level, room.shopBanner, room.offers),
    countdown: room.countdown,
    fail: room.fail,
    banner: room.banner,
    lanUrls,
    solo: room.solo,
  }
}

function broadcastState(room: Room) {
  for (const player of room.players) {
    if (!player) continue
    send(player.ws, view(room, player.slot))
  }
}

function broadcast(room: Room, message: ServerMsg) {
  for (const player of room.players) send(player?.ws ?? null, message)
}

function welcome(room: Room, player: Player) {
  send(player.ws, {
    type: 'welcome',
    playerId: player.id,
    token: player.token,
    slot: player.slot,
    state: view(room, player.slot),
  })
}

function makePlayer(slot: 0 | 1, ws: GameSocket): Player {
  return {
    id: randomUUID(),
    token: randomBytes(18).toString('hex'),
    slot,
    ws,
    ready: false,
    vote: null,
    online: true,
  }
}

function makeRoom(code: string): Room {
  return {
    code,
    solo: false,
    players: [null, null],
    phase: 'lobby',
    resumePhase: 'lobby',
    level: 1,
    team: emptyTeam(),
    sim: null,
    shopBanner: '',
    shopSeed: randomBytes(4).readUInt32BE(0),
    layoutSeed: randomBytes(4).readUInt32BE(0),
    offers: [],
    fail: null,
    banner: '',
    countdown: null,
    inputs: { fire: [false, false], blast: [false, false] },
    timers: [],
    emptyAt: null,
  }
}

function markPresence(room: Room) {
  const online = room.players.some((player) => player?.online)
  room.emptyAt = online ? null : Date.now()
}

function bind(room: Room, player: Player, ws: GameSocket) {
  const previous = sockets.get(ws)
  if (previous && (previous.code !== room.code || previous.slot !== player.slot)) {
    sockets.delete(ws)
  }
  if (player.ws && player.ws !== ws) sockets.delete(player.ws)
  player.ws = ws
  player.online = true
  sockets.set(ws, { code: room.code, slot: player.slot })
  markPresence(room)
  if (room.disconnect && room.players.every((item) => !item || item.online)) {
    clearTimeout(room.disconnect)
    room.disconnect = undefined
    if (room.phase === 'playing') room.banner = ''
  }
}

function absentText(room: Room) {
  return room.solo ? '连接断了' : '对方暂时断开'
}

function holds(room: Room): [boolean, boolean] {
  return [!room.players[0]?.online, room.solo || !room.players[1]?.online]
}

function startDisconnect(room: Room) {
  if (room.disconnect || room.phase !== 'playing') return
  room.banner = absentText(room)
  room.disconnect = setTimeout(() => {
    room.disconnect = undefined
    if (room.phase !== 'playing' || !room.sim) return
    room.sim.over = true
    room.sim.passed = false
    finish(room, false)
  }, disconnectMs())
}

function cancelCountdown(room: Room) {
  clearTimers(room)
  room.countdown = null
  room.phase = room.resumePhase
  for (const player of room.players) {
    if (!player) continue
    player.ready = false
    player.vote = null
  }
  room.banner = absentText(room)
}

function restock(room: Room) {
  const rolled = rollOffers(room.shopSeed, room.team)
  room.shopSeed = rolled.seed
  room.offers = rolled.offers
}

function beginCountdown(room: Room) {
  beginPlay(room)
}

function crewReady(room: Room) {
  if (room.solo) return !!room.players[0]?.online && room.players[0].ready
  return !!room.players[0]?.online && !!room.players[1]?.online && room.players[0].ready && room.players[1].ready
}

function beginPlay(room: Room) {
  clearTimers(room)
  const buffs = consumeBuffs(room.team)
  room.sim = createMatch(room.level, {
    strength: room.team.strength,
    polish: room.team.polish,
    rockBook: room.team.rockBook,
    clover: room.team.clover,
    potion: buffs.potion,
  }, room.team.dynamite, buffs.timeLimit, room.solo, room.layoutSeed)
  room.phase = 'playing'
  room.countdown = null
  room.fail = null
  room.banner = ''
  room.inputs = { fire: [false, false], blast: [false, false] }
  for (const player of room.players) {
    if (!player) continue
    player.ready = false
    player.vote = null
  }
  broadcastState(room)
  broadcast(room, toSnapshot(room.sim, room.team.wallet, holds(room)))
  room.play = setInterval(() => tick(room), 1000 / 30)
}

function finish(room: Room, passed: boolean) {
  if (room.play) clearInterval(room.play)
  room.play = undefined
  if (room.disconnect) clearTimeout(room.disconnect)
  room.disconnect = undefined
  const sim = room.sim
  room.team.dynamite = sim?.dynamite ?? room.team.dynamite
  if (passed && sim) {
    room.team.wallet += sim.progress
    room.shopBanner = `过关了，本关 ${sim.progress} 块金子进了钱包。`
    room.level += 1
    room.phase = 'shop'
    restock(room)
    room.fail = null
  } else {
    room.phase = 'failed'
    room.fail = { progress: sim?.progress ?? 0, target: sim?.target ?? levelTarget(room.level) }
    room.shopBanner = '这关的金子没有进钱包。'
  }
  room.banner = ''
  room.sim = null
  for (const player of room.players) {
    if (!player) continue
    player.ready = false
    player.vote = null
  }
  if (room.phase === 'shop') adoptSolo(room)
  broadcastState(room)
}

function promoteGuest(room: Room) {
  if (room.players[0] || !room.players[1]) return
  const guest = room.players[1]
  guest.slot = 0
  room.players[0] = guest
  room.players[1] = null
  if (guest.ws) sockets.set(guest.ws, { code: room.code, slot: 0 })
}

function adoptSolo(room: Room) {
  if (room.solo || (room.players[0] && room.players[1])) return
  promoteGuest(room)
  if (room.players[0] && !room.players[1]) room.solo = true
}

function vacate(ws: GameSocket) {
  const seat = sockets.get(ws)
  if (!seat) return
  sockets.delete(ws)
  const room = rooms.get(seat.code)
  const player = room?.players[seat.slot]
  if (!room || !player || player.ws !== ws) return
  player.ws = null
  room.players[seat.slot] = null
  if (!room.players[0] && !room.players[1]) {
    clearTimers(room)
    rooms.delete(room.code)
    return
  }
  if (room.phase === 'playing') {
    if (!room.solo) room.banner = '同伴离开了'
  } else if (room.phase === 'shop') {
    adoptSolo(room)
    for (const miner of room.players) {
      if (!miner) continue
      miner.ready = false
    }
  } else {
    promoteGuest(room)
  }
  markPresence(room)
  if (room.phase === 'countdown') cancelCountdown(room)
  broadcastState(room)
}

function tick(room: Room) {
  if (room.phase !== 'playing' || !room.sim || room.sim.over) return
  const frozen = holds(room)
  if (frozen[0] && frozen[1]) return
  const fired = room.inputs.fire
  const blasted = room.inputs.blast
  room.inputs.fire = [false, false]
  room.inputs.blast = [false, false]
  const events = step(room.sim, { fire: fired, blast: blasted, frozen })
  room.team.dynamite = room.sim.dynamite
  for (const event of events) {
    if (event.type === 'passed' || event.type === 'failed') continue
    broadcast(room, { type: 'event', event })
  }
  if (room.sim.over) finish(room, room.sim.passed)
  else {
    broadcast(room, toSnapshot(room.sim, room.team.wallet, holds(room)))
  }
}

function actVote(room: Room, choice: Vote) {
  if (choice === 'retry') {
    beginCountdown(room)
    return
  }
  room.phase = 'shop'
  room.fail = null
  room.banner = ''
  restock(room)
  for (const player of room.players) {
    if (!player) continue
    player.vote = null
    player.ready = false
  }
  broadcastState(room)
}

function considerVotes(room: Room) {
  const online = room.players.filter((player): player is Player => !!player && player.online)
  if (online.length === 0) return
  if (online.length === 1 && online[0].vote) {
    actVote(room, online[0].vote)
    return
  }
  if (online.length === 2 && online[0].vote && online[0].vote === online[1].vote) {
    actVote(room, online[0].vote)
  }
}

function releaseSocket(ws: GameSocket) {
  const seat = sockets.get(ws)
  if (!seat) return
  sockets.delete(ws)
  const room = rooms.get(seat.code)
  const player = room?.players[seat.slot]
  if (!room || !player || player.ws !== ws) return
  player.ws = null
  player.online = false
  player.ready = false
  player.vote = null
  markPresence(room)
  if (room.phase === 'countdown') cancelCountdown(room)
  else if (room.phase === 'playing') startDisconnect(room)
  broadcastState(room)
}

function seated(ws: GameSocket) {
  const seat = sockets.get(ws)
  if (!seat) return null
  const room = rooms.get(seat.code)
  const player = room?.players[seat.slot]
  if (!room || !player || player.ws !== ws) return null
  return { room, player }
}

function refreshCode(ws: GameSocket) {
  const found = seated(ws)
  if (!found) return
  const { room, player } = found
  if (room.solo) {
    send(ws, { type: 'error', text: '单人矿井没有邀请码' })
    return
  }
  if (player.slot !== 0) {
    send(ws, { type: 'error', text: '只有开房的人能换邀请码' })
    return
  }
  if (room.phase !== 'lobby') {
    send(ws, { type: 'error', text: '现在不能换邀请码' })
    return
  }
  const prev = room.code
  const next = codeOf()
  rooms.delete(prev)
  room.code = next
  rooms.set(next, room)
  for (const seat of sockets.values()) {
    if (seat.code === prev) seat.code = next
  }
  broadcastState(room)
}

function kickGuest(ws: GameSocket) {
  const found = seated(ws)
  if (!found) return
  const { room, player } = found
  if (player.slot !== 0) {
    send(ws, { type: 'error', text: '只有开房的人能请人离开' })
    return
  }
  if (room.phase !== 'lobby' && room.phase !== 'shop') {
    send(ws, { type: 'error', text: '现在不能请人离开' })
    return
  }
  const guest = room.players[1]
  if (!guest) {
    send(ws, { type: 'error', text: '现在没有同伴' })
    return
  }
  const guestSocket = guest.ws
  if (guestSocket) {
    sockets.delete(guestSocket)
    send(guestSocket, { type: 'kicked' })
    guestSocket.close?.()
  }
  room.players[1] = null
  markPresence(room)
  broadcastState(room)
}

function onCreate(ws: GameSocket, solo = false) {
  releaseSocket(ws)
  const code = codeOf()
  const room = makeRoom(code)
  room.solo = solo
  const player = makePlayer(0, ws)
  room.players[0] = player
  rooms.set(code, room)
  bind(room, player, ws)
  welcome(room, player)
}

function onJoin(ws: GameSocket, roomCode: string, token?: string) {
  const code = roomCode.trim().toUpperCase()
  const room = rooms.get(code)
  if (!room) {
    send(ws, { type: 'error', text: '房间不存在' })
    return
  }
  if (token) {
    const player = room.players.find((item) => item?.token === token) ?? null
    if (!player) {
      send(ws, { type: 'error', text: '这局已经认不出你了' })
      return
    }
    bind(room, player, ws)
    if (room.phase === 'playing' && room.players.every((item) => !item || item.online)) room.banner = ''
    welcome(room, player)
    broadcastState(room)
    if (room.sim) {
      send(ws, toSnapshot(room.sim, room.team.wallet, holds(room)))
    }
    return
  }
  if (room.solo) {
    send(ws, { type: 'error', text: '这是单人矿井' })
    return
  }
  if (room.phase !== 'lobby' && room.phase !== 'shop') {
    send(ws, { type: 'error', text: '这局已经开始了' })
    return
  }
  const slot = room.players[0] ? (room.players[1] ? null : 1) : 0
  if (slot == null) {
    send(ws, { type: 'error', text: '这个房间已经有两个人了' })
    return
  }
  const player = makePlayer(slot, ws)
  room.players[slot] = player
  bind(room, player, ws)
  welcome(room, player)
  broadcastState(room)
}

function onMessage(ws: GameSocket, raw: string) {
  let message: ClientMsg
  try {
    message = JSON.parse(raw) as ClientMsg
  } catch {
    return
  }
  if (message.type === 'create') {
    onCreate(ws, message.solo === true)
    return
  }
  if (message.type === 'join') {
    onJoin(ws, message.room, message.token)
    return
  }
  if (message.type === 'leave') {
    vacate(ws)
    return
  }
  if (message.type === 'refresh') {
    refreshCode(ws)
    return
  }
  if (message.type === 'kick') {
    kickGuest(ws)
    return
  }
  const seat = sockets.get(ws)
  if (!seat) return
  const room = rooms.get(seat.code)
  const player = room?.players[seat.slot]
  if (!room || !player) return
  if (message.type === 'fire' && room.phase === 'playing') room.inputs.fire[player.slot] = true
  if (message.type === 'blast' && room.phase === 'playing') room.inputs.blast[player.slot] = true
  if (message.type === 'buy') {
    if (room.phase !== 'shop') {
      send(ws, { type: 'error', text: '现在不能买' })
      return
    }
    if (!room.offers.includes(message.id)) {
      send(ws, { type: 'error', text: '这件这次没上架' })
      broadcastState(room)
      return
    }
    const result = buy(room.team, message.id)
    if (!result.ok) send(ws, { type: 'error', text: result.reason })
    else if ((message.id !== 'dynamite' && message.id !== 'time') || !forSale(room.team, message.id)) {
      room.offers = room.offers.filter((id) => id !== message.id)
    }
    broadcastState(room)
    return
  }
  if (message.type === 'ready' && (room.phase === 'lobby' || room.phase === 'shop')) {
    player.ready = message.down
    broadcastState(room)
    if (message.down && crewReady(room)) beginCountdown(room)
    return
  }
  if (message.type === 'vote' && room.phase === 'failed') {
    player.vote = message.choice
    broadcastState(room)
    considerVotes(room)
  }
}

export function connect(ws: GameSocket) {
  return {
    message(raw: string) {
      onMessage(ws, raw)
    },
    close() {
      releaseSocket(ws)
    },
  }
}

export function stockShop(code: string, offers: ShopId[]) {
  const room = rooms.get(code)
  if (!room) return
  room.offers = offers
  broadcastState(room)
}

export function forceProgress(code: string, progress: number) {
  const room = rooms.get(code)
  if (!room?.sim) return
  room.sim.progress = progress
  room.sim.timeLeft = 0
  tick(room)
}

export function sweepRooms(now = Date.now()) {
  for (const [code, room] of rooms) {
    if (room.emptyAt != null && now - room.emptyAt >= EMPTY_MS) {
      clearTimers(room)
      rooms.delete(code)
    }
  }
}

export function debugRoom(code: string) {
  const room = rooms.get(code)
  if (!room) return null
  return { phase: room.phase, level: room.level, wallet: room.team.wallet, time: room.sim?.timeLeft ?? BASE_TIME }
}
