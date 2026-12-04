import { EXTEND_SPEED, REST_LENGTH, anchorFor, ropeLimit, swingAngle } from '../shared/constants.ts'
import { CATALOG, priceOf, type Team } from '../shared/shop.ts'
import type { RoomView, ServerMsg, ShopId, Snapshot } from '../shared/types.ts'
import { blip, unlock } from './audio.ts'
import { Link } from './net.ts'
import { drawScene, type Blast, type FloatText, type Scene } from './render.ts'

const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
const app = document.querySelector('#app') as HTMLElement
const link = new Link()

const ui = {
  room: null as RoomView | null,
  snap: null as Snapshot | null,
  snapAt: 0,
  error: '',
  status: '',
  floats: [] as FloatText[],
  blasts: [] as Blast[],
  pending: null as { at: number; angle: number } | null,
  hinted: false,
  shopPick: null as ShopId | null,
}

app.innerHTML = `
  <section id="home" class="home">
    <canvas id="home-mine"></canvas>
    <div class="plaque">
      <p class="eyebrow">一口井</p>
      <h1>黄金矿工</h1>
      <p class="lede">钩子自己摆。点一下，把它放下去。一个人也能挖。两个人挖的话，金子进同一个钱包。</p>
      <div class="actions">
        <button class="primary" id="solo" type="button">一个人玩</button>
        <button class="ghost" id="create" type="button">两个人玩</button>
      </div>
      <form class="join" id="join-form">
        <input id="code" maxlength="4" placeholder="房间码" autocomplete="off" enterkeyhint="go" />
        <button class="ghost" type="submit">加入</button>
      </form>
      <p class="error" id="home-error"></p>
    </div>
  </section>
  <section id="room" class="panel" hidden>
    <div class="wood">
      <button class="ghost menu-back" id="room-menu" type="button">返回主菜单</button>
      <p class="eyebrow" id="room-eyebrow">把链接发给同伴</p>
      <h2 class="code num" id="code-big"></h2>
      <div id="invite-block">
        <p class="invite" id="invite"></p>
        <div class="actions">
          <button class="primary" id="copy" type="button">复制链接</button>
          <button class="ghost" id="refresh-code" type="button" hidden>换个邀请码</button>
        </div>
      </div>
      <p class="note" id="who"></p>
      <div class="crew" id="room-crew">
        <p id="room-you-row"><span>你</span><b id="room-you-state">还没点</b></p>
        <p id="room-peer-row"><span>同伴</span><b id="room-peer-state">还没点</b></p>
      </div>
      <div class="actions">
        <button class="ghost" id="kick" type="button" hidden>请出同伴</button>
        <button class="primary" id="down" type="button">下井</button>
      </div>
      <p class="note" id="ready-note"></p>
      <p class="error" id="room-error"></p>
    </div>
  </section>
  <section id="shop" class="panel" hidden>
    <div class="wood">
      <button class="ghost menu-back" id="shop-menu" type="button">返回主菜单</button>
      <p class="eyebrow" id="shop-level"></p>
      <h2 class="display" id="shop-title">井口商店</h2>
      <p class="note" id="shop-banner"></p>
      <p class="num" id="shop-wallet"></p>
      <div class="shop-list" id="shop-list"></div>
      <div class="pick" id="shop-pick" hidden>
        <p class="note" id="shop-pick-detail">点一个图标，再决定买不买。</p>
        <div class="actions"><button class="primary" id="shop-buy" type="button">买下</button></div>
      </div>
      <div class="crew" id="shop-crew">
        <p id="shop-you-row"><span>你</span><b id="shop-you-state">还没点</b></p>
        <p id="shop-peer-row"><span>同伴</span><b id="shop-peer-state">还没点</b></p>
      </div>
      <div class="actions">
        <button class="ghost" id="shop-kick" type="button" hidden>请出同伴</button>
        <button class="primary" id="shop-down" type="button">下井</button>
      </div>
      <p class="note" id="shop-note"></p>
      <p class="error" id="shop-error"></p>
    </div>
  </section>
  <section id="fail" class="panel" hidden>
    <div class="plaque">
      <p class="eyebrow">结算</p>
      <h2 class="display">这关没过</h2>
      <p class="num" id="fail-score"></p>
      <p class="note">没达到目标，这一局到此结束。</p>
      <div class="actions">
        <button class="primary" id="end-run" type="button">返回主菜单</button>
      </div>
      <p class="error" id="fail-error"></p>
    </div>
  </section>
  <section id="play" class="play" hidden>
    <div class="frame" id="frame">
      <canvas id="mine"></canvas>
      <div class="hud">
        <div><div class="kicker">本关</div><div class="score num"><span id="progress">0</span>/<span id="target">0</span></div></div>
        <div class="time num" id="time">1:00</div>
        <div><div class="kicker">钱包</div><div class="num" id="wallet">0</div></div>
      </div>
      <div class="subhud">
        <span class="num" id="level-label">第 1 关</span>
        <span class="num boom">炸药 × <b id="dynamite">0</b></span>
      </div>
      <div class="banner" id="play-banner" hidden></div>
      <div class="hint" id="hint">点一下，放下钩子</div>
      <div class="count" id="count" hidden>3</div>
      <button class="blast" id="blast" type="button" hidden>炸</button>
    </div>
    <button class="ghost play-menu" id="play-menu" type="button">返回主菜单</button>
  </section>
`

const ICONS: Partial<Record<ShopId, string>> = {
  dynamite: `<svg viewBox="0 0 64 64" aria-hidden="true"><rect x="16" y="24" width="8" height="28" rx="2" fill="#c4492c"/><rect x="28" y="18" width="8" height="34" rx="2" fill="#e15a3a"/><rect x="40" y="24" width="8" height="28" rx="2" fill="#c4492c"/><path d="M32 18c8-8 4-12 2-16" fill="none" stroke="#f3e6c8" stroke-width="2"/><circle cx="34" cy="4" r="3" fill="#f0c14a"/></svg>`,
  polish: `<svg viewBox="0 0 64 64" aria-hidden="true"><polygon points="32,6 54,26 32,58 10,26" fill="#7ed0d6"/><polygon points="32,6 44,26 32,22 20,26" fill="#f3e6c8"/></svg>`,
  strength: `<svg viewBox="0 0 64 64" aria-hidden="true"><rect x="27" y="6" width="10" height="10" rx="2" fill="#f3e6c8"/><path d="M20 20h24l6 8v22a8 8 0 0 1-8 8H22a8 8 0 0 1-8-8V28z" fill="#e6a317"/><path d="M18 36h28v14a6 6 0 0 1-6 6H24a6 6 0 0 1-6-6z" fill="#f0c14a"/></svg>`,
  clover: `<svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="24" cy="24" r="10" fill="#7dae63"/><circle cx="40" cy="24" r="10" fill="#7dae63"/><circle cx="24" cy="40" r="10" fill="#7dae63"/><circle cx="40" cy="40" r="10" fill="#6a9a52"/><rect x="30" y="34" width="4" height="20" rx="2" fill="#3d6b32"/></svg>`,
  rockBook: `<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M10 16h18c4 0 8 3 8 8v28H18c-4 0-8 2-8 2z" fill="#f3e6c8"/><path d="M54 16H36c-4 0-8 3-8 8v28h18c4 0 8 2 8 2z" fill="#e7d3ae"/><polygon points="32,22 42,32 32,44 22,32" fill="#8a8175"/></svg>`,
  time: `<svg viewBox="0 0 64 64" aria-hidden="true"><rect x="28" y="8" width="8" height="6" rx="1" fill="#f0c14a"/><circle cx="32" cy="36" r="18" fill="#1c1410" stroke="#f0c14a" stroke-width="4"/><path d="M32 36V24M32 36h10" fill="none" stroke="#f3e6c8" stroke-width="3" stroke-linecap="round"/></svg>`,
}

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const homeMine = $<HTMLCanvasElement>('home-mine')
const mine = $<HTMLCanvasElement>('mine')
const screens = ['home', 'room', 'shop', 'fail', 'play']

function show(name: string) {
  for (const id of screens) {
    const node = $(id)
    node.hidden = id !== name
  }
}

function inviteUrl(room: RoomView) {
  const host = location.hostname
  const local = host === 'localhost' || host === '127.0.0.1'
  const base = local && room.lanUrls[0] ? room.lanUrls[0] : location.origin
  return `${base}/?room=${room.code}`
}

function clock(seconds: number) {
  const whole = Math.max(0, Math.ceil(seconds))
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`
}

function teamOf(room: RoomView): Team {
  return {
    wallet: room.wallet,
    strength: room.shop.strength,
    polish: room.shop.polish,
    rockBook: room.shop.rockBook,
    clover: room.shop.clover,
    dynamite: room.shop.dynamite,
    pendingTime: room.shop.pendingTime,
    pendingPotion: room.shop.pendingPotion,
  }
}

function readyLine(room: RoomView) {
  const me = room.players.find((player) => player.slot === room.you)
  if (room.solo) return me?.ready ? '马上下井。' : '点下井就开始。'
  const peer = room.players.find((player) => player.slot !== room.you)
  if (!peer) return '把链接打开在另一台手机或电脑上。'
  if (!peer.online) return '同伴暂时不在。一个人点了也不会下井。'
  if (me?.ready && peer.ready) return '两人都点了，正在下井。'
  if (me?.ready) return '你点了下井。同伴也点了才继续。'
  if (peer.ready) return '同伴点了下井。你也点了才继续。'
  return '两人都点下井才继续。'
}

function paintCrew(room: RoomView, youRow: string, youState: string, peerRow: string, peerState: string) {
  const me = room.players.find((player) => player.slot === room.you)
  const peer = room.players.find((player) => player.slot !== room.you)
  const you = $(youRow)
  const youLabel = $(youState)
  you.classList.toggle('wait', !me?.ready)
  youLabel.textContent = me?.ready ? '已点下井' : '还没点'
  const row = $(peerRow)
  row.hidden = room.solo || !peer
  if (!peer) return
  const peerLabel = $(peerState)
  row.classList.toggle('wait', !peer.online || !peer.ready)
  peerLabel.textContent = !peer.online ? '不在' : peer.ready ? '已点下井' : '还没点'
}

function paintRoom(room: RoomView) {
  $('room-eyebrow').textContent = room.solo ? '一个人下井' : '把链接发给同伴'
  $('code-big').hidden = room.solo
  $('code-big').textContent = room.code
  $('invite-block').hidden = room.solo
  $('invite').textContent = inviteUrl(room)
  const host = room.you === 0 && !room.solo
  const peer = room.players.some((player) => player.slot !== room.you)
  $<HTMLButtonElement>('refresh-code').hidden = !host
  $<HTMLButtonElement>('kick').hidden = !(host && peer)
  const me = room.players.find((player) => player.slot === room.you)
  $('who').textContent = room.solo
    ? '井里只有你的钩子。'
    : room.players.length < 2 ? '还差一个人。' : `你是矿工${room.you === 0 ? '甲' : '乙'}。`
  const down = $<HTMLButtonElement>('down')
  down.textContent = me?.ready ? '取消准备' : '下井'
  down.disabled = room.solo ? false : !room.players.some((player) => player.slot !== room.you && player.online)
  paintCrew(room, 'room-you-row', 'room-you-state', 'room-peer-row', 'room-peer-state')
  $('ready-note').textContent = readyLine(room)
  $('room-error').textContent = ui.error || ui.status
  const local = location.hostname === 'localhost' || location.hostname === '127.0.0.1'
  if (!room.solo && local && room.lanUrls[0]) $('ready-note').textContent += ' 手机请用局域网链接，不要用 localhost。'
}

function paintShop(room: RoomView) {
  $('shop-level').textContent = `第 ${room.shop.nextLevel} 关`
  $('shop-banner').textContent = room.shop.banner
  $('shop-wallet').textContent = `钱包 ${room.wallet}  ·  目标 ${room.shop.nextTarget}  ·  ${room.shop.nextTime} 秒`
  const list = $('shop-list')
  list.replaceChildren()
  const team = teamOf(room)
  const offers = room.shop.offers
    .map((id) => CATALOG.find((row) => row.id === id))
    .filter((row): row is (typeof CATALOG)[number] => !!row)
  if (ui.shopPick && !offers.some((row) => row.id === ui.shopPick)) ui.shopPick = null
  if (offers.length === 0) {
    const empty = document.createElement('p')
    empty.className = 'note'
    empty.textContent = '这回架子是空的。'
    list.append(empty)
  }
  for (const row of offers) {
    const price = priceOf(team, row.id)
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'shop-icon'
    button.setAttribute('aria-pressed', String(ui.shopPick === row.id))
    if (ui.shopPick === row.id) button.classList.add('on')
    const glyph = document.createElement('span')
    glyph.className = 'glyph'
    glyph.innerHTML = ICONS[row.id] ?? ''
    const name = document.createElement('span')
    name.className = 'shop-name'
    name.textContent = row.name
    const cost = document.createElement('span')
    cost.className = 'num shop-price'
    cost.textContent = price == null ? '买过了' : String(price)
    button.append(glyph, name, cost)
    button.addEventListener('click', () => {
      ui.shopPick = row.id
      if (ui.room) paintShop(ui.room)
    })
    list.append(button)
  }
  const picked = offers.find((row) => row.id === ui.shopPick) ?? null
  const pick = $('shop-pick')
  pick.hidden = offers.length === 0
  const detail = $('shop-pick-detail')
  const buy = $<HTMLButtonElement>('shop-buy')
  if (!picked) {
    detail.textContent = '点一个图标，再决定买不买。'
    buy.hidden = true
  } else {
    const price = priceOf(team, picked.id)
    const stock = picked.id === 'dynamite' ? `库存 ${team.dynamite}。`
      : picked.id === 'time' ? `已加 ${team.pendingTime} 次。`
        : ''
    const capped = (picked.id === 'dynamite' && team.dynamite >= 5)
      || (picked.id === 'time' && team.pendingTime >= 2)
      || (picked.id === 'potion' && team.pendingPotion)
    detail.textContent = `${picked.name}。${picked.detail}${stock ? ` ${stock}` : ''}`
    buy.hidden = false
    buy.disabled = price == null || capped || room.wallet < (price ?? 0)
    buy.textContent = price == null || capped ? '买过了' : room.wallet < price ? '钱不够' : `买下 ${price}`
  }
  const me = room.players.find((player) => player.slot === room.you)
  const host = room.you === 0 && !room.solo
  const peer = room.players.some((player) => player.slot !== room.you)
  $<HTMLButtonElement>('shop-kick').hidden = !(host && peer)
  $<HTMLButtonElement>('shop-down').textContent = me?.ready ? '取消准备' : '下井'
  paintCrew(room, 'shop-you-row', 'shop-you-state', 'shop-peer-row', 'shop-peer-state')
  $('shop-note').textContent = readyLine(room)
  $('shop-error').textContent = ui.error || ui.status
}

function paintFail(room: RoomView) {
  const progress = room.fail?.progress ?? 0
  const target = room.fail?.target ?? room.shop.nextTarget
  $('fail-score').textContent = `${progress} / ${target}`
  $('fail-error').textContent = ui.error || ui.status
}

function paintPlay(room: RoomView) {
  const counting = room.phase === 'countdown' && room.countdown
  $('count').hidden = !counting
  if (counting) $('count').textContent = String(room.countdown)
  $('play-banner').hidden = !room.banner
  $('play-banner').textContent = room.banner
  $('hint').hidden = ui.hinted || room.phase !== 'playing'
}

function renderChrome() {
  const room = ui.room
  if (!room) {
    show('home')
    $('home-error').textContent = ui.error || ui.status
    return
  }
  if (room.phase === 'lobby') {
    show('room')
    paintRoom(room)
  } else if (room.phase === 'shop') {
    show('shop')
    paintShop(room)
  } else if (room.phase === 'failed') {
    ui.shopPick = null
    show('fail')
    paintFail(room)
  } else {
    ui.shopPick = null
    show('play')
    paintPlay(room)
  }
}

function addFloat(slot: 0 | 1, text: string) {
  const anchor = anchorFor(slot, ui.room?.solo)
  ui.floats.push({ x: anchor.x, y: 130, text, born: performance.now() })
}

function putRoomInUrl(code: string) {
  const url = new URL(location.href)
  if (url.searchParams.get('room') === code) return
  url.searchParams.set('room', code)
  history.replaceState(null, '', url)
}

function goHome(error: string) {
  link.forget()
  ui.room = null
  ui.snap = null
  ui.pending = null
  ui.error = error
  const url = new URL(location.href)
  url.search = ''
  history.replaceState(null, '', url)
  renderChrome()
}

function onServer(message: ServerMsg) {
  if (message.type === 'welcome') {
    link.remember(message.token, message.state.code)
    putRoomInUrl(message.state.code)
    ui.room = message.state
    ui.error = ''
    renderChrome()
    return
  }
  if (message.type === 'state') {
    if (link.token && message.code !== link.room) link.remember(link.token, message.code)
    putRoomInUrl(message.code)
    ui.room = message
    if (message.phase === 'playing') ui.error = ''
    renderChrome()
    return
  }
  if (message.type === 'kicked') {
    goHome('你被请出了这口井')
    return
  }
  if (message.type === 'error') {
    if (message.text === '房间不存在' || message.text === '这局已经认不出你了') {
      goHome(message.text)
      return
    }
    ui.error = message.text
    renderChrome()
    return
  }
  if (message.type === 'snapshot') {
    ui.snap = message
    ui.snapAt = performance.now()
    if (ui.pending && message.hooks[ui.room?.you ?? 0].state !== 'swinging') ui.pending = null
    $('progress').textContent = String(message.progress)
    $('target').textContent = String(message.target)
    $('time').textContent = clock(message.timeLeft)
    $('wallet').textContent = String(message.wallet)
    $('level-label').textContent = `第 ${message.level} 关`
    $('dynamite').textContent = String(message.dynamite)
    const me = message.hooks[ui.room?.you ?? 0]
    const blast = $<HTMLButtonElement>('blast')
    const armed = me.state === 'retracting' && !!me.carry && message.dynamite > 0 && !me.hold
    blast.hidden = !armed
    return
  }
  const event = message.event
  if (event.type === 'grabbed') blip('grab')
  if (event.type === 'delivered') {
    blip('coin')
    addFloat(event.slot, `+${event.value}`)
  }
  if (event.type === 'loot') {
    blip('coin')
    const text = event.result.kind === 'gold' || event.result.kind === 'diamond' || event.result.kind === 'rock'
      ? `+${event.result.value}`
      : event.result.kind === 'time' ? '+10秒' : event.result.stocked ? '炸药+1' : '+50'
    addFloat(event.slot, text)
  }
  if (event.type === 'exploded') {
    blip('boom')
    for (const blast of event.blasts) ui.blasts.push({ ...blast, born: performance.now() })
  }
  if (event.type === 'blasted') blip('boom')
  if (event.type === 'moleLeft' || event.type === 'stolen') blip('out')
  if (event.type === 'passed') blip('win')
  if (event.type === 'failed') blip('lose')
}

function fire() {
  if (ui.room?.phase !== 'playing' || !ui.snap) return
  unlock()
  const you = ui.room.you
  const hook = ui.snap.hooks[you]
  if (hook.hold || hook.state !== 'swinging') return
  const elapsed = ui.snap.elapsed + (performance.now() - ui.snapAt) / 1000
  ui.pending = { at: performance.now(), angle: swingAngle(you, elapsed, ui.room.solo) }
  ui.hinted = true
  $('hint').hidden = true
  blip('fire')
  link.send({ type: 'fire' })
}

function blast() {
  if (ui.room?.phase !== 'playing') return
  unlock()
  link.send({ type: 'blast' })
}

function sceneNow(now: number): Scene | null {
  if (!ui.snap || !ui.room) return null
  const you = ui.room.you
  const dt = Math.min(0.08, (now - ui.snapAt) / 1000)
  const elapsed = ui.snap.elapsed + dt
  if (ui.pending && now - ui.pending.at > 280 && ui.snap.hooks[you].state === 'swinging') ui.pending = null
  const solo = ui.room.solo
  return {
    now,
    you,
    solo,
    hooks: ui.snap.hooks.map((hook, index) => {
      const slot = index as 0 | 1
      const swinging = !hook.hold && hook.state === 'swinging' && hook.length <= REST_LENGTH + 1
      let angle = swinging ? swingAngle(slot, elapsed, solo) : hook.angle
      let length = hook.hold ? hook.length : hook.length + hook.speed * dt
      let state = hook.state
      if (slot === you && ui.pending && hook.state === 'swinging' && !hook.hold) {
        state = 'extending'
        angle = ui.pending.angle
        length = REST_LENGTH + ((now - ui.pending.at) / 1000) * EXTEND_SPEED
      }
      length = Math.max(REST_LENGTH, Math.min(ropeLimit(slot, angle, solo).length, length))
      return { state, angle, length, carry: hook.carry }
    }),
    items: ui.snap.items,
    moles: ui.snap.moles,
    floats: ui.floats,
    blasts: ui.blasts,
    reduce,
  }
}

function drawHome(now: number) {
  const ctx = prepare(homeMine, homeMine.parentElement as HTMLElement, true)
  if (!ctx) return
  const elapsed = now / 1000
  drawScene(ctx, {
    now,
    you: 0,
    hooks: [0, 1].map((slot) => ({
      state: 'swinging' as const,
      angle: swingAngle(slot as 0 | 1, elapsed),
      length: REST_LENGTH,
      carry: null,
    })),
    items: [
      { id: 1, kind: 'goldM', x: 120, y: 280, r: 19 },
      { id: 2, kind: 'goldL', x: 200, y: 470, r: 27 },
      { id: 3, kind: 'diamond', x: 250, y: 340, r: 11 },
      { id: 4, kind: 'rock', x: 160, y: 390, r: 22 },
      { id: 5, kind: 'tnt', x: 250, y: 430, r: 16 },
    ],
    moles: [{ id: 9, kind: 'diamondMole', x: 70 + (elapsed * 40) % 220, y: 520, r: 12, dir: 1 }],
    floats: [],
    blasts: [],
    reduce,
  })
}

function fitApp() {
  const view = window.visualViewport
  const width = Math.max(1, Math.round(view?.width || document.documentElement.clientWidth))
  const height = Math.max(1, Math.round(view?.height || window.innerHeight))
  const root = document.documentElement
  root.style.setProperty('--app-w', `${width}px`)
  root.style.setProperty('--app-h', `${height}px`)
  const ratio = 360 / 640
  let frameW = width
  let frameH = Math.round(frameW / ratio)
  if (frameH > height) {
    frameH = height
    frameW = Math.round(frameH * ratio)
  }
  const frame = $('frame')
  frame.style.width = `${frameW}px`
  frame.style.height = `${frameH}px`
}

function prepare(canvas: HTMLCanvasElement, box: HTMLElement, cover: boolean) {
  const dpr = Math.min(2, window.devicePixelRatio || 1)
  const width = Math.max(1, box.clientWidth)
  const height = Math.max(1, box.clientHeight)
  const nextW = Math.round(width * dpr)
  const nextH = Math.round(height * dpr)
  if (canvas.width !== nextW || canvas.height !== nextH) {
    canvas.width = nextW
    canvas.height = nextH
  }
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  if (cover) {
    const scale = Math.max(width / 360, height / 640) * dpr
    ctx.setTransform(scale, 0, 0, scale, (width * dpr - 360 * scale) / 2, (height * dpr - 640 * scale) / 2)
  } else {
    ctx.setTransform((width * dpr) / 360, 0, 0, (height * dpr) / 640, 0, 0)
  }
  return ctx
}

function frame(now: number) {
  requestAnimationFrame(frame)
  fitApp()
  ui.floats = ui.floats.filter((item) => now - item.born < 900)
  ui.blasts = ui.blasts.filter((item) => now - item.born < 450)
  const screen = ui.room?.phase
  if (!ui.room) drawHome(now)
  if (screen === 'playing' || screen === 'countdown') {
    const ctx = prepare(mine, $('frame'), false)
    const scene = sceneNow(now)
    if (ctx && scene) drawScene(ctx, scene)
    else if (ctx) drawHomeOnto(ctx, now)
  }
}

function drawHomeOnto(ctx: CanvasRenderingContext2D, now: number) {
  drawScene(ctx, {
    now,
    you: ui.room?.you ?? 0,
    solo: ui.room?.solo,
    hooks: [0, 1].map((slot) => ({
      state: 'swinging' as const,
      angle: swingAngle(slot as 0 | 1, now / 1000, ui.room?.solo),
      length: REST_LENGTH,
      carry: null,
    })),
    items: [],
    moles: [],
    floats: [],
    blasts: [],
    reduce,
  })
}

$('solo').addEventListener('click', () => {
  unlock()
  ui.error = ''
  link.create(true)
})
$('create').addEventListener('click', () => {
  unlock()
  ui.error = ''
  link.create()
})
$('join-form').addEventListener('submit', (event) => {
  event.preventDefault()
  unlock()
  const code = $<HTMLInputElement>('code').value
  if (code.trim().length < 4) {
    ui.error = '房间码是 4 位'
    $('home-error').textContent = ui.error
    return
  }
  link.join(code)
})
$('refresh-code').addEventListener('click', () => {
  unlock()
  link.send({ type: 'refresh' })
})
$('kick').addEventListener('click', () => {
  unlock()
  link.send({ type: 'kick' })
})
$('shop-kick').addEventListener('click', () => {
  unlock()
  link.send({ type: 'kick' })
})
$('copy').addEventListener('click', async () => {
  if (!ui.room) return
  const text = inviteUrl(ui.room)
  try {
    await navigator.clipboard.writeText(text)
    $('copy').textContent = '已复制'
  } catch {
    $('copy').textContent = '请长按链接复制'
  }
  window.setTimeout(() => { $('copy').textContent = '复制链接' }, 1200)
})
$('down').addEventListener('click', () => {
  unlock()
  const me = ui.room?.players.find((player) => player.slot === ui.room?.you)
  link.send({ type: 'ready', down: !me?.ready })
})
$('shop-buy').addEventListener('click', () => {
  if (!ui.shopPick || !ui.room || ui.room.phase !== 'shop') return
  unlock()
  link.send({ type: 'buy', id: ui.shopPick })
})
$('shop-down').addEventListener('click', () => {
  unlock()
  const me = ui.room?.players.find((player) => player.slot === ui.room?.you)
  link.send({ type: 'ready', down: !me?.ready })
})
function backToMenu() {
  unlock()
  link.leave()
  ui.room = null
  ui.snap = null
  ui.pending = null
  ui.shopPick = null
  ui.error = ''
  const url = new URL(location.href)
  url.search = ''
  history.replaceState(null, '', url)
  renderChrome()
}

$('room-menu').addEventListener('click', backToMenu)
$('shop-menu').addEventListener('click', backToMenu)
$('play-menu').addEventListener('pointerdown', (event) => event.stopPropagation())
$('play-menu').addEventListener('click', backToMenu)
$('end-run').addEventListener('click', backToMenu)
mine.addEventListener('pointerdown', (event) => {
  event.preventDefault()
  fire()
})
$('blast').addEventListener('pointerdown', (event) => {
  event.preventDefault()
  blast()
})
window.addEventListener('keydown', (event) => {
  if (event.repeat || ui.room?.phase !== 'playing') return
  if (event.code === 'Space') {
    event.preventDefault()
    fire()
  } else if (event.code === 'KeyX') {
    blast()
  }
})
window.addEventListener('pointerdown', () => unlock(), { once: false })
window.addEventListener('resize', () => {
  homeMine.width = 0
  mine.width = 0
})
window.visualViewport?.addEventListener('resize', () => {
  homeMine.width = 0
  mine.width = 0
})

link.onMessage = onServer
link.onStatus = (text) => {
  ui.status = text
  if (!ui.room) {
    $('home-error').textContent = ui.error || text
    return
  }
  if (ui.room.phase === 'playing') {
    if (text) {
      $('play-banner').hidden = false
      $('play-banner').textContent = text
    } else if (!ui.room.banner) {
      $('play-banner').hidden = true
    }
    return
  }
  const slot = ui.room.phase === 'shop' ? 'shop-error' : ui.room.phase === 'failed' ? 'fail-error' : 'room-error'
  $(slot).textContent = ui.error || text
}

const params = new URLSearchParams(location.search)
const queryRoom = (params.get('room') || '').toUpperCase()
if (queryRoom) link.join(queryRoom)
else if (link.room) link.join(link.room)
else link.open()

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') link.wake()
})
window.addEventListener('pageshow', () => link.wake())
window.addEventListener('online', () => link.wake())

requestAnimationFrame(frame)
