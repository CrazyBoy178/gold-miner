import type { ClientMsg, ServerMsg } from '../shared/types.ts'

const TOKEN_KEY = 'gm-token'
const ROOM_KEY = 'gm-room'

function readStore(key: string) {
  try {
    return localStorage.getItem(key) || sessionStorage.getItem(key) || ''
  } catch {
    try { return sessionStorage.getItem(key) || '' } catch { return '' }
  }
}

function writeStore(key: string, value: string) {
  try { sessionStorage.setItem(key, value) } catch { /* private mode */ }
  try { localStorage.setItem(key, value) } catch { /* private mode */ }
}

function clearStore(key: string) {
  try { sessionStorage.removeItem(key) } catch { /* private mode */ }
  try { localStorage.removeItem(key) } catch { /* private mode */ }
}

export class Link {
  private ws: WebSocket | null = null
  private queue: ClientMsg[] = []
  private wantCreate = false
  private wantSolo = false
  private stopped = false
  private tries = 0
  private wakeId = 0
  token = readStore(TOKEN_KEY)
  room = readStore(ROOM_KEY)
  onMessage: (message: ServerMsg) => void = () => {}
  onStatus: (text: string) => void = () => {}

  remember(token: string, room: string) {
    this.token = token
    this.room = room
    writeStore(TOKEN_KEY, token)
    writeStore(ROOM_KEY, room)
  }

  forget() {
    this.wantCreate = false
    this.wantSolo = false
    this.room = ''
    this.token = ''
    this.tries = 0
    this.wakeId += 1
    clearStore(TOKEN_KEY)
    clearStore(ROOM_KEY)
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
      this.wakeId += 1
      this.tries = 0
      this.onMessage(JSON.parse(String(event.data)) as ServerMsg)
    }
    ws.onclose = () => {
      if (this.stopped || this.ws !== ws) return
      if (!this.room && !this.wantCreate) return
      this.tries += 1
      if (this.tries > 180) {
        this.onStatus('连接断了')
        return
      }
      this.onStatus('正在重连')
      const epoch = this.wakeId
      window.setTimeout(() => {
        if (this.wakeId !== epoch || this.ws !== ws) return
        this.ws = null
        this.open()
      }, 1000)
    }
  }

  wake() {
    if (!this.room || this.stopped) return
    this.tries = 0
    const ws = this.ws
    if (ws?.readyState === WebSocket.OPEN) {
      const id = ++this.wakeId
      try {
        ws.send(JSON.stringify({ type: 'join', room: this.room, token: this.token || undefined } satisfies ClientMsg))
      } catch {
        this.reopen()
        return
      }
      window.setTimeout(() => {
        if (this.wakeId !== id) return
        this.reopen()
      }, 2500)
      return
    }
    if (ws?.readyState === WebSocket.CONNECTING) return
    this.reopen()
  }

  private reopen() {
    const old = this.ws
    this.ws = null
    if (old) {
      old.onclose = null
      try { old.close() } catch { /* already closed */ }
    }
    this.onStatus('正在重连')
    this.open()
  }

  create(solo = false) {
    this.wantCreate = true
    this.wantSolo = solo
    this.forget()
    this.wantCreate = true
    this.wantSolo = solo
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.wantCreate = false
      this.wantSolo = false
      this.ws.send(JSON.stringify({ type: 'create', solo: solo || undefined } satisfies ClientMsg))
      return
    }
    this.open()
  }

  leave() {
    const ws = this.ws
    this.forget()
    if (ws?.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'leave' } satisfies ClientMsg))
    }
  }

  join(room: string) {
    const code = room.trim().toUpperCase()
    if (this.room !== code) {
      this.token = ''
      clearStore(TOKEN_KEY)
    }
    this.room = code
    writeStore(ROOM_KEY, code)
    if (this.token) writeStore(TOKEN_KEY, this.token)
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
