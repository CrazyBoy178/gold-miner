export type ItemKind = 'goldS' | 'goldM' | 'goldL' | 'diamond' | 'rock' | 'bag' | 'tnt'
export type MoleKind = 'mole' | 'diamondMole'
export type CarryKind = ItemKind | MoleKind
export type HookPhase = 'swinging' | 'extending' | 'retracting'
export type ShopId = 'strength' | 'polish' | 'rockBook' | 'clover' | 'dynamite' | 'time' | 'potion'
export type Phase = 'lobby' | 'countdown' | 'playing' | 'shop' | 'failed'
export type Vote = 'retry' | 'shop'

export type Mods = {
  strength: number
  polish: number
  rockBook: number
  clover: number
  potion: boolean
}

export type Item = {
  id: number
  kind: ItemKind
  x: number
  y: number
  r: number
  value: number
  mass: number
  alive: boolean
}

export type Mole = {
  id: number
  kind: MoleKind
  x: number
  y: number
  r: number
  value: number
  mass: number
  dir: 1 | -1
  speed: number
  minX: number
  maxX: number
  alive: boolean
  pushingId: number | null
  prevX: number
  prevY: number
}

export type Carry = {
  id: number
  kind: CarryKind
  value: number
  mass: number
  r: number
  bag: boolean
}

export type Hook = {
  state: HookPhase
  angle: number
  length: number
  carry: Carry | null
  fast: boolean
}

export type LootResult =
  | { kind: 'gold'; value: number }
  | { kind: 'diamond'; value: number }
  | { kind: 'rock'; value: number }
  | { kind: 'dynamite'; stocked: boolean }
  | { kind: 'time'; seconds: number }

export type SimEvent =
  | { type: 'grabbed'; slot: 0 | 1; id: number; kind: CarryKind }
  | { type: 'delivered'; slot: 0 | 1; id: number; kind: CarryKind; value: number }
  | { type: 'loot'; slot: 0 | 1; id: number; result: LootResult }
  | { type: 'exploded'; blasts: { x: number; y: number }[]; removedIds: number[] }
  | { type: 'blasted'; slot: 0 | 1; id: number }
  | { type: 'stolen'; id: number }
  | { type: 'moleLeft'; id: number }
  | { type: 'passed' }
  | { type: 'failed' }

export type SnapItem = { id: number; kind: ItemKind; x: number; y: number; r: number }
export type SnapMole = { id: number; kind: MoleKind; x: number; y: number; r: number; dir: 1 | -1 }
export type SnapCarry = { id: number; kind: CarryKind; r: number }
export type SnapHook = {
  state: HookPhase
  angle: number
  length: number
  speed: number
  hold: boolean
  carry: SnapCarry | null
}

export type Snapshot = {
  type: 'snapshot'
  tick: number
  elapsed: number
  level: number
  timeLeft: number
  progress: number
  target: number
  wallet: number
  dynamite: number
  hooks: [SnapHook, SnapHook]
  items: SnapItem[]
  moles: SnapMole[]
}

export type ShopView = {
  strength: number
  polish: number
  rockBook: number
  clover: number
  dynamite: number
  pendingTime: number
  pendingPotion: boolean
  offers: ShopId[]
  nextLevel: number
  nextTarget: number
  nextTime: number
  banner: string
}

export type PlayerView = {
  slot: 0 | 1
  online: boolean
  ready: boolean
  vote: Vote | null
}

export type RoomView = {
  type: 'state'
  code: string
  phase: Phase
  level: number
  wallet: number
  you: 0 | 1
  players: PlayerView[]
  shop: ShopView
  countdown: number | null
  fail: { progress: number; target: number } | null
  banner: string
  lanUrls: string[]
  solo: boolean
}

export type Welcome = {
  type: 'welcome'
  playerId: string
  token: string
  slot: 0 | 1
  state: RoomView
}

export type ErrorMsg = { type: 'error'; text: string }

export type ServerMsg = Welcome | RoomView | Snapshot | { type: 'event'; event: SimEvent } | { type: 'kicked' } | ErrorMsg

export type ClientMsg =
  | { type: 'create'; solo?: boolean }
  | { type: 'join'; room: string; token?: string }
  | { type: 'fire' }
  | { type: 'blast' }
  | { type: 'buy'; id: ShopId }
  | { type: 'ready'; down: boolean }
  | { type: 'vote'; choice: Vote }
  | { type: 'refresh' }
  | { type: 'kick' }
  | { type: 'leave' }
