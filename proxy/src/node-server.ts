import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { handle } from './handler.js'

function loadDevVars(): Record<string, string> {
  try {
    const text = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', '.dev.vars'), 'utf8')
    return Object.fromEntries(
      text
        .split('\n')
        .map((l) => l.trim())
        .filter((l) => l && !l.startsWith('#') && l.includes('='))
        .map((l) => [
          l.slice(0, l.indexOf('=')).trim(),
          l
            .slice(l.indexOf('=') + 1)
            .trim()
            .replace(/^"|"$/g, ''),
        ]),
    )
  } catch {
    return {}
  }
}

const env = { ...loadDevVars(), ...process.env } as unknown as Parameters<typeof handle>[1]
const port = Number(process.env.PORT ?? 8787)

createServer(async (req, res) => {
  const chunks: Buffer[] = []
  for await (const c of req) chunks.push(c as Buffer)
  const headers = new Headers()
  for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v)
  if (!headers.has('x-forwarded-for') && req.socket.remoteAddress)
    headers.set('x-forwarded-for', req.socket.remoteAddress)
  const request = new Request(`http://${req.headers.host ?? 'localhost'}${req.url}`, {
    body: chunks.length && req.method !== 'GET' && req.method !== 'HEAD' ? Buffer.concat(chunks) : undefined,
    headers,
    method: req.method,
  })
  const response = await handle(request, env)
  res.writeHead(response.status, Object.fromEntries(response.headers))
  res.end(Buffer.from(await response.arrayBuffer()))
}).listen(port, '0.0.0.0', () => console.log(`caja-mate proxy on :${port}`))
