import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { WebSocketServer } from 'ws'
import { connect, setLanUrls, sweepRooms } from './rooms.ts'

const PORT = Number(process.env.PORT) || 3780
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const useVite = process.env.NODE_ENV !== 'production'
const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
  '.webp': 'image/webp',
}

function lanAddresses() {
  const urls = [`http://localhost:${PORT}`]
  for (const nets of Object.values(os.networkInterfaces())) {
    for (const net of nets ?? []) {
      if (net.family === 'IPv4' && !net.internal) urls.push(`http://${net.address}:${PORT}`)
    }
  }
  return urls
}

function safeFile(dist: string, urlPath: string) {
  const clean = decodeURIComponent(urlPath.split('?')[0])
  const rel = clean === '/' ? 'index.html' : clean.replace(/^\/+/, '')
  const file = path.resolve(dist, rel)
  if (file !== dist && !file.startsWith(dist + path.sep)) return null
  return file
}

function serveDist(req: http.IncomingMessage, res: http.ServerResponse) {
  const dist = path.join(root, 'dist')
  let file = safeFile(dist, req.url || '/')
  if (!file || !fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(dist, 'index.html')
  if (!fs.existsSync(file)) {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' })
    res.end('还没有构建。先运行 npm run build。')
    return
  }
  res.writeHead(200, {
    'content-type': MIME[path.extname(file)] || 'application/octet-stream',
    'cache-control': 'no-cache',
  })
  fs.createReadStream(file).pipe(res)
}

const urls = lanAddresses()
setLanUrls(urls.filter((url) => !url.includes('localhost')))

const httpServer = http.createServer()
const wss = new WebSocketServer({ noServer: true })

httpServer.on('upgrade', (req, socket, head) => {
  const url = new URL(req.url || '/', 'http://localhost')
  if (url.pathname !== '/ws') return
  wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req))
})

wss.on('connection', (ws) => {
  const client = connect(ws)
  ws.on('message', (data) => client.message(String(data)))
  ws.on('close', () => client.close())
})

setInterval(() => sweepRooms(), 30_000)

if (useVite) {
  const { createServer: createVite } = await import('vite')
  const vite = await createVite({
    configFile: path.join(root, 'vite.config.ts'),
    server: { middlewareMode: true, hmr: { server: httpServer } },
    appType: 'spa',
  })
  httpServer.on('request', (req, res) => {
    vite.middlewares(req, res, () => {
      res.statusCode = 404
      res.end()
    })
  })
} else {
  httpServer.on('request', serveDist)
}

httpServer.listen(PORT, '0.0.0.0', () => {
  console.log('黄金矿工')
  for (const url of urls) console.log(url)
  console.log('手机和电脑连同一个 Wi-Fi。手机打开上面的局域网地址，不要用 localhost。')
})
