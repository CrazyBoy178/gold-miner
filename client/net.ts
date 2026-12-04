import type { ClientMsg, ServerMsg } from '../shared/types.ts'

export class Link {
  private ws: WebSocket | null = null
  private queue: ClientMsg[] = []
  private wantCreate = false
  private wantSolo = false
  private stopped = false
  private tries = 0
  token = sessionStorage.getItem('gm-token') || ''
  room = sessionStorage.getItem('gm-room') || ''
  onMessage: (message: ServerMsg) => void = () => {}
  onStatus: (text: string) => void = () => {}

  remember(token: string, room: string) {
    this.token = token
    this.room = room
    sessionStorage.setItem('gm-token', token)
    sessionStorage.setItem('gm-room', room)
  }

  open() {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) return
    this.stopped = false
    const proto = location.protocol === 'https:' ? 'wss' : 'ws'
    const ws = new WebSocket(`${proto}://${location.host}/ws`)
    this.ws = ws
    ws.onopen = () => {
      this.tries = 0
      this.onStatus('')
      if (this.wantCreate) {
        const solo = this.wantSolo
        this.wantCreate = false
        this.wantSolo = false
        ws.send(JSON.stringify({ type: 'create', solo: solo || undefined } satisfies ClientMsg))
      } else if (this.room) {
        ws.send(JSON.stringify({ type: 'join', room: this.room, token: this.token || undefined } satisfies ClientMsg))
      }
      for (const message of this.queue) ws.send(JSON.stringify(message))
      this.queue = []
    }
    ws.onmessage = (event) => {
      this.onMessage(JSON.parse(String(event.data)) as ServerMsg)
    }
    ws.onclose = () => {
      if (this.stopped) return
      this.tries += 1
      if (this.tries > 60) {
        this.onStatus('连接断了')
        return
      }
      this.onStatus('正在重连')
      window.setTimeout(() => this.open(), 1000)
    }
  }

  create(solo = false) {
    this.wantCreate = true
    this.wantSolo = solo
    this.room = ''
    this.token = ''
    sessionStorage.removeItem('gm-token')
    sessionStorage.removeItem('gm-room')
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.wantCreate = false
      this.wantSolo = false
      this.ws.send(JSON.stringify({ type: 'create', solo: solo || undefined } satisfies ClientMsg))
      return
    }
    this.open()
  }

  leave() {
    this.wantCreate = false
    this.wantSolo = false
    this.room = ''
    this.token = ''
    sessionStorage.removeItem('gm-token')
    sessionStorage.removeItem('gm-room')
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'leave' } satisfies ClientMsg))
    }
  }

  join(room: string) {
    const code = room.trim().toUpperCase()
    if (this.room !== code) {
      this.token = ''
      sessionStorage.removeItem('gm-token')
    }
    this.room = code
    sessionStorage.setItem('gm-room', code)
    this.wantCreate = false
    const message = { type: 'join', room: code, token: this.token || undefined } satisfies ClientMsg
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(message))
    else this.open()
  }

  send(message: ClientMsg) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(message))
    else this.queue.push(message)
  }
}
