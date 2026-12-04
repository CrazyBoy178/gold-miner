import { FIELD_H, FIELD_W, REST_LENGTH, anchorFor, hookTip } from '../shared/constants.ts'
import type { CarryKind, HookPhase, SnapCarry, SnapItem, SnapMole } from '../shared/types.ts'

export type SceneHook = {
  state: HookPhase
  angle: number
  length: number
  carry: SnapCarry | null
}

export type FloatText = { x: number; y: number; text: string; born: number }
export type Blast = { x: number; y: number; born: number }

export type Scene = {
  now: number
  you: 0 | 1
  solo?: boolean
  hooks: SceneHook[]
  items: SnapItem[]
  moles: Array<SnapMole & { frame?: number }>
  floats: FloatText[]
  blasts: Blast[]
  reduce: boolean
}

const INK = '#1c1410'
const DIRT = '#3a2a22'
const LAMP = '#f0c14a'
const GOLD = '#e6a317'
const GEM = '#7ed0d6'
const ROCK = '#8a8175'
const MOLE = '#8c5a3c'
const TNT = '#c4492c'
const PAPER = '#f3e6c8'

function unit(id: number, salt: number) {
  const raw = Math.sin(id * 127.1 + salt * 311.7) * 43758.5453
  return raw - Math.floor(raw)
}

function drawGold(ctx: CanvasRenderingContext2D, id: number, x: number, y: number, r: number, kind: CarryKind) {
  const lumps = kind === 'goldL' ? 5 : kind === 'goldM' ? 4 : 3
  ctx.fillStyle = kind === 'goldL' ? '#c98410' : GOLD
  for (let i = 0; i < lumps; i++) {
    ctx.beginPath()
    ctx.arc(x + (unit(id, i) - 0.5) * r, y + (unit(id, i + 3) - 0.5) * r * 0.8, r * (0.55 + unit(id, i + 6) * 0.35), 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.fillStyle = 'rgba(243, 230, 200, 0.7)'
  ctx.beginPath()
  ctx.arc(x - r * 0.25, y - r * 0.28, Math.max(1.5, r * 0.16), 0, Math.PI * 2)
  ctx.fill()
}

function drawDiamond(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(Math.PI / 4)
  ctx.fillStyle = GEM
  ctx.fillRect(-r * 0.62, -r * 0.62, r * 1.24, r * 1.24)
  ctx.fillStyle = 'rgba(243, 230, 200, 0.85)'
  ctx.fillRect(-r * 0.22, -r * 0.42, r * 0.22, r * 0.22)
  ctx.restore()
}

function drawRock(ctx: CanvasRenderingContext2D, id: number, x: number, y: number, r: number) {
  ctx.beginPath()
  for (let i = 0; i < 7; i++) {
    const a = (Math.PI * 2 * i) / 7 - Math.PI / 2
    const rad = r * (0.78 + unit(id, i) * 0.36)
    const px = x + Math.cos(a) * rad
    const py = y + Math.sin(a) * rad
    if (i === 0) ctx.moveTo(px, py)
    else ctx.lineTo(px, py)
  }
  ctx.closePath()
  ctx.fillStyle = ROCK
  ctx.fill()
  ctx.strokeStyle = '#5e584f'
  ctx.lineWidth = 2
  ctx.stroke()
}

function drawBag(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.fillStyle = '#a67c52'
  ctx.beginPath()
  ctx.ellipse(x, y + r * 0.15, r * 0.82, r * 0.95, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = PAPER
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(x, y - r * 0.7)
  ctx.lineTo(x, y - r * 0.15)
  ctx.moveTo(x - r * 0.28, y - r * 0.45)
  ctx.lineTo(x + r * 0.28, y - r * 0.45)
  ctx.stroke()
}

function drawTnt(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.fillStyle = TNT
  for (const dx of [-r * 0.38, 0, r * 0.38]) {
    ctx.fillRect(x + dx - r * 0.16, y - r * 0.7, r * 0.32, r * 1.5)
  }
  ctx.strokeStyle = PAPER
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.moveTo(x, y - r * 0.7)
  ctx.quadraticCurveTo(x + r * 0.6, y - r * 1.2, x + r * 0.2, y - r * 1.45)
  ctx.stroke()
  ctx.fillStyle = LAMP
  ctx.beginPath()
  ctx.arc(x + r * 0.2, y - r * 1.45, 2.4, 0, Math.PI * 2)
  ctx.fill()
}

function drawCarry(ctx: CanvasRenderingContext2D, kind: CarryKind, id: number, x: number, y: number, r: number) {
  if (kind === 'diamond' || kind === 'diamondMole') drawDiamond(ctx, x, y, kind === 'diamondMole' ? r * 0.7 : r)
  else if (kind === 'rock') drawRock(ctx, id, x, y, r)
  else if (kind === 'bag') drawBag(ctx, x, y, r)
  else if (kind === 'tnt') drawTnt(ctx, x, y, r)
  else if (kind === 'mole') drawMole(ctx, id, x, y, r, 1, 0, false)
  else drawGold(ctx, id, x, y, r, kind)
}

function drawMole(ctx: CanvasRenderingContext2D, id: number, x: number, y: number, r: number, dir: number, now: number, gem: boolean) {
  const step = Math.sin(now / 90 + id) * r * 0.25
  ctx.fillStyle = gem ? '#6d432c' : MOLE
  ctx.beginPath()
  ctx.ellipse(x, y, r * 1.15, r * 0.72, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.beginPath()
  ctx.arc(x + dir * r * 0.85, y - r * 0.1, r * 0.48, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = INK
  ctx.beginPath()
  ctx.arc(x + dir * r * 1.05, y - r * 0.18, r * 0.08, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#3b2418'
  ctx.fillRect(x - r * 0.4, y + r * 0.45, r * 0.22, r * 0.35 + step)
  ctx.fillRect(x + r * 0.2, y + r * 0.45, r * 0.22, r * 0.35 - step)
  if (gem) drawDiamond(ctx, x + dir * r * 1.35, y + r * 0.05, r * 0.55)
}

function drawMiner(ctx: CanvasRenderingContext2D, x: number, y: number, you: boolean, now: number, reduce: boolean) {
  ctx.fillStyle = you ? '#3d4c38' : '#3a312b'
  ctx.fillRect(x - 16, y - 8, 32, 26)
  ctx.fillStyle = you ? '#d7a441' : '#8d7344'
  ctx.beginPath()
  ctx.arc(x, y - 16, 14, Math.PI, 0)
  ctx.fill()
  ctx.fillRect(x - 16, y - 16, 32, 6)
  const glow = reduce ? 0.85 : 0.75 + Math.sin(now / 380 + x) * 0.15
  ctx.fillStyle = `rgba(240, 193, 74, ${glow})`
  ctx.beginPath()
  ctx.arc(x + 10, y - 12, 4, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = PAPER
  ctx.font = '12px "Songti SC", serif'
  ctx.textAlign = 'center'
  ctx.fillText(you ? '你' : '同伴', x, y + 32)
}

function strokeTwice(ctx: CanvasRenderingContext2D) {
  ctx.strokeStyle = '#3a2416'
  ctx.lineWidth = 7
  ctx.stroke()
  ctx.strokeStyle = '#f0c14a'
  ctx.lineWidth = 4
  ctx.stroke()
}

function drawJaw(ctx: CanvasRenderingContext2D, side: number, open: boolean) {
  const belly = open ? 15 : 6
  const tip = open ? 9 : 2
  ctx.beginPath()
  ctx.moveTo(side * 3, 5)
  ctx.quadraticCurveTo(side * belly, 16, side * tip, 28)
  ctx.lineTo(side * Math.max(1, tip - 5), 23)
  strokeTwice(ctx)
}

function drawHook(ctx: CanvasRenderingContext2D, x: number, y: number, angle: number, open: boolean) {
  ctx.save()
  ctx.translate(x, y)
  // Angle 0 is straight down. Canvas rotation is clockwise, so the sign flips.
  ctx.rotate(-angle)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  drawJaw(ctx, -1, open)
  drawJaw(ctx, 1, open)
  ctx.fillStyle = '#e6a317'
  ctx.strokeStyle = '#3a2416'
  ctx.lineWidth = 2.5
  ctx.beginPath()
  ctx.arc(0, 0, 7, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = '#f3e6c8'
  ctx.beginPath()
  ctx.arc(-2, -2, 2, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}

function hookPlace(slot: 0 | 1, hook: SceneHook, solo?: boolean) {
  const anchor = anchorFor(slot, solo)
  const hang = { x: anchor.x, y: anchor.y + REST_LENGTH }
  // Aiming keeps the hook on the hang point. In flight the tip rides the aim,
  // and the rope is the vertical drop plus that same aim, so the claw stays on the line.
  const length = hook.state === 'swinging' ? REST_LENGTH : hook.length
  return { anchor, hang, tip: hookTip(slot, hook.angle, length, solo) }
}

function lamp(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, alpha: number) {
  const light = ctx.createRadialGradient(x, y, 4, x, y, radius)
  light.addColorStop(0, `rgba(240, 193, 74, ${alpha})`)
  light.addColorStop(1, 'rgba(240, 193, 74, 0)')
  ctx.fillStyle = light
  ctx.beginPath()
  ctx.arc(x, y, radius, 0, Math.PI * 2)
  ctx.fill()
}

export function drawScene(ctx: CanvasRenderingContext2D, scene: Scene) {
  ctx.clearRect(0, 0, FIELD_W, FIELD_H)
  const dirt = ctx.createLinearGradient(0, 120, 0, FIELD_H)
  dirt.addColorStop(0, '#4a3428')
  dirt.addColorStop(1, DIRT)
  ctx.fillStyle = dirt
  ctx.fillRect(0, 0, FIELD_W, FIELD_H)
  ctx.fillStyle = INK
  ctx.fillRect(0, 0, FIELD_W, 132)
  ctx.fillStyle = '#6b3e26'
  ctx.fillRect(0, 118, FIELD_W, 16)
  ctx.fillStyle = '#3d2416'
  for (let x = 18; x < FIELD_W; x += 42) ctx.fillRect(x, 112, 8, 28)
  ctx.strokeStyle = 'rgba(28, 20, 16, 0.28)'
  ctx.lineWidth = 8
  for (let y = 180; y < FIELD_H; y += 46) {
    ctx.beginPath()
    ctx.moveTo(0, y)
    ctx.bezierCurveTo(90, y + 8, 220, y - 10, FIELD_W, y + 4)
    ctx.stroke()
  }

  for (const item of scene.items) {
    if (item.kind === 'goldS' || item.kind === 'goldM' || item.kind === 'goldL') drawGold(ctx, item.id, item.x, item.y, item.r, item.kind)
    else if (item.kind === 'diamond') drawDiamond(ctx, item.x, item.y, item.r)
    else if (item.kind === 'rock') drawRock(ctx, item.id, item.x, item.y, item.r)
    else if (item.kind === 'bag') drawBag(ctx, item.x, item.y, item.r)
    else drawTnt(ctx, item.x, item.y, item.r)
  }
  for (const mole of scene.moles) {
    drawMole(ctx, mole.id, mole.x, mole.y, mole.r, mole.dir, scene.reduce ? 0 : scene.now, mole.kind === 'diamondMole')
  }

  scene.hooks.forEach((hook, index) => {
    if (scene.solo && index === 1) return
    const slot = index as 0 | 1
    const { anchor, hang, tip } = hookPlace(slot, hook, scene.solo)
    drawMiner(ctx, anchor.x, anchor.y, slot === scene.you, scene.now, scene.reduce)
    ctx.strokeStyle = '#cbb48a'
    ctx.lineWidth = 2.5
    ctx.lineJoin = 'round'
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(anchor.x, anchor.y)
    ctx.lineTo(hang.x, hang.y)
    ctx.lineTo(tip.x, tip.y)
    ctx.stroke()
    if (hook.carry) {
      const px = tip.x + Math.sin(hook.angle) * 18
      const py = tip.y + Math.cos(hook.angle) * 18
      drawCarry(ctx, hook.carry.kind, hook.carry.id, px, py, hook.carry.r)
    }
    drawHook(ctx, tip.x, tip.y, hook.angle, !hook.carry)
  })

  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  const pulse = scene.reduce ? 0.16 : 0.14 + Math.sin(scene.now / 420) * 0.04
  lamp(ctx, 180, 78, 150, pulse)
  scene.hooks.forEach((hook, index) => {
    if (scene.solo && index === 1) return
    const { tip } = hookPlace(index as 0 | 1, hook, scene.solo)
    lamp(ctx, tip.x, tip.y, 78, 0.22)
  })
  ctx.restore()

  if (!scene.reduce) {
    for (const blast of scene.blasts) {
      const age = (scene.now - blast.born) / 1000
      if (age < 0 || age > 0.45) continue
      ctx.strokeStyle = `rgba(240, 193, 74, ${1 - age / 0.45})`
      ctx.lineWidth = 3
      ctx.beginPath()
      ctx.arc(blast.x, blast.y, 12 + age * 120, 0, Math.PI * 2)
      ctx.stroke()
    }
  }
  ctx.fillStyle = LAMP
  ctx.font = '16px "DM Mono", monospace'
  ctx.textAlign = 'center'
  for (const floater of scene.floats) {
    const age = (scene.now - floater.born) / 1000
    if (age < 0 || age > 0.9) continue
    ctx.globalAlpha = 1 - age / 0.9
    ctx.fillText(floater.text, floater.x, floater.y - age * 28)
    ctx.globalAlpha = 1
  }
}
