let ctx: AudioContext | null = null

export function unlock() {
  if (!ctx) ctx = new AudioContext()
  if (ctx.state === 'suspended') void ctx.resume()
}

export function blip(kind: 'fire' | 'grab' | 'coin' | 'boom' | 'buy' | 'win' | 'lose' | 'out') {
  if (!ctx) return
  const now = ctx.currentTime
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  const tone = {
    fire: [230, 0.07, 'triangle'],
    grab: [480, 0.08, 'square'],
    coin: [660, 0.12, 'triangle'],
    boom: [90, 0.22, 'sawtooth'],
    buy: [540, 0.08, 'triangle'],
    win: [520, 0.18, 'triangle'],
    lose: [140, 0.24, 'sine'],
    out: [180, 0.1, 'square'],
  }[kind] as [number, number, OscillatorType]
  osc.type = tone[2]
  osc.frequency.setValueAtTime(tone[0], now)
  if (kind === 'win') osc.frequency.exponentialRampToValueAtTime(880, now + 0.16)
  gain.gain.setValueAtTime(0.0001, now)
  gain.gain.exponentialRampToValueAtTime(0.07, now + 0.02)
  gain.gain.exponentialRampToValueAtTime(0.0001, now + tone[1])
  osc.connect(gain).connect(ctx.destination)
  osc.start(now)
  osc.stop(now + tone[1] + 0.02)
}
