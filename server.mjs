import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname } from 'node:path'
import { pathToFileURL } from 'node:url'

const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
}

export function app(base = process.env.MODEL_BASE_URL) {
  return createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self' https: http://localhost:* http://127.0.0.1:* http://[::1]:*; frame-ancestors 'none'; base-uri 'none'; object-src 'none'",
    )
    if (base && req.method === 'POST' && req.url === '/v1/chat/completions') {
      if (
        !req.headers['content-type']?.startsWith('application/json') ||
        (req.headers.origin &&
          !['https://' + req.headers.host, 'http://' + req.headers.host].includes(req.headers.origin))
      ) {
        res.writeHead(403).end()
        return
      }
      const controller = new AbortController()
      res.on('close', () => controller.abort())
      try {
        const chunks = []
        let size = 0
        for await (const chunk of req) {
          size += chunk.length
          if (size > 2_000_000) {
            res.writeHead(413).end()
            return
          }
          chunks.push(chunk)
        }
        const upstream = await fetch(base.replace(/\/+$/, '') + '/chat/completions', {
          method: 'POST',
          redirect: 'error',
          headers: {
            'Content-Type': 'application/json',
            ...(req.headers.authorization ? { Authorization: req.headers.authorization } : {}),
          },
          body: Buffer.concat(chunks),
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(120000)]),
        })
        const data = await upstream.arrayBuffer()
        res
          .writeHead(upstream.status, {
            'Content-Type': 'application/json',
            'Cache-Control': 'no-store',
          })
          .end(Buffer.from(data))
      } catch {
        res.writeHead(502).end()
      }
      return
    }
    const path = req.url.split('?')[0]
    const file = path === '/' ? '/index.html' : path
    if (
      req.method !== 'GET' ||
      !/^\/(index\.html|mark\.svg|assets\/[\w.-]+\.(css|js|woff2))$/.test(file)
    ) {
      res.writeHead(404).end()
      return
    }
    try {
      const data = await readFile(new URL('./dist' + file, import.meta.url))
      res.writeHead(200, { 'Content-Type': types[extname(file)] }).end(data)
    } catch {
      res.writeHead(404).end()
    }
  })
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT || 4173)
  const host = process.env.HOST || '127.0.0.1'
  app().listen(port, host, () => console.log('AskFirst http://' + host + ':' + port))
}
