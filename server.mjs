// Small local server for the project maps.
// Serves the page (index.html), delivers the maps, and remembers which point
// was clicked. The "Map" panel in Claude Code reads that selection and puts
// the marker into the prompt field.
// Start: node server.mjs   (only reachable on this machine)
// Options: PORT (default 4488), MAPS_DIR (default ./maps next to this file)

import { createServer } from 'node:http'
import { readFile, readdir, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = dirname(fileURLToPath(import.meta.url))
const MAPS_DIR = process.env.MAPS_DIR ? resolve(process.env.MAPS_DIR) : join(ROOT, 'maps')
const PORT = Number(process.env.PORT ?? 4488)
const ID = /^[a-z0-9][a-z0-9-]*$/
const SELECTION = join(MAPS_DIR, '.selection.json')

async function maps() {
  const names = (await readdir(MAPS_DIR)).filter(n => n.endsWith('.json') && !n.startsWith('.') && !n.endsWith('.layout.json')).sort()
  const list = []
  for (const name of names) {
    try {
      const id = name.replace(/\.json$/, '')
      const map = JSON.parse(await readFile(join(MAPS_DIR, name), 'utf8'))
      const layout = await readFile(join(MAPS_DIR, `${id}.layout.json`), 'utf8').then(JSON.parse, () => ({}))
      list.push({ ...map, id, layout })
    } catch {
      // One broken file must not take the others down with it.
    }
  }
  return list
}

async function body(req) {
  let text = ''
  for await (const chunk of req) {
    text += chunk
    if (text.length > 20_000) throw new Error('too large')
  }
  return JSON.parse(text || '{}')
}

function reply(res, status, content, type = 'application/json; charset=utf-8') {
  res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store' })
  res.end(typeof content === 'string' ? content : JSON.stringify(content))
}

const today = () => new Date().toISOString().slice(0, 10)

const server = createServer(async (req, res) => {
  try {
    const path = new URL(req.url ?? '/', 'http://localhost').pathname
    if (req.method === 'GET' && path === '/') return reply(res, 200, await readFile(join(ROOT, 'index.html'), 'utf8'), 'text/html; charset=utf-8')
    if (req.method === 'GET' && path === '/maps') return reply(res, 200, await maps())

    // Only requests from our own page may write anything.
    const origin = req.headers.origin
    if (req.method === 'POST' && origin && origin !== `http://localhost:${PORT}` && origin !== `http://127.0.0.1:${PORT}`) return reply(res, 403, { error: 'foreign origin' })

    // A point was clicked: "Ask here" (kind "here") or "Own chat" (kind "chat").
    if (req.method === 'POST' && path === '/selection') {
      const s = await body(req)
      if (!ID.test(String(s.map ?? '')) || !ID.test(String(s.node ?? ''))) return reply(res, 400, { error: 'invalid' })
      const part = s.part && ID.test(String(s.part)) ? String(s.part) : null
      await writeFile(SELECTION, JSON.stringify({ map: s.map, node: s.node, part, kind: s.kind === 'chat' ? 'chat' : 'here', time: Date.now() }))
      return reply(res, 200, { ok: true })
    }

    // An open end: tick it off (moves to "recent") or hand it to the chat for discussion.
    if (req.method === 'POST' && path === '/open') {
      const a = await body(req)
      const text = String(a.text ?? '')
      if (!ID.test(String(a.map ?? '')) || text === '' || text.length > 400) return reply(res, 400, { error: 'invalid' })
      if (a.action === 'discuss') {
        await writeFile(SELECTION, JSON.stringify({ map: a.map, kind: 'open', text, time: Date.now() }))
        return reply(res, 200, { ok: true })
      }
      if (a.action !== 'done') return reply(res, 400, { error: 'unknown action' })
      const file = join(MAPS_DIR, `${a.map}.json`)
      const map = JSON.parse(await readFile(file, 'utf8'))
      const before = (map.open ?? []).length
      map.open = (map.open ?? []).filter(o => o !== text)
      if (map.open.length === before) return reply(res, 404, { error: 'not found' })
      map.recent = [{ date: today(), text: `Ticked off: ${text}` }, ...(map.recent ?? [])].slice(0, 6)
      await writeFile(file, JSON.stringify(map, null, 2) + '\n')
      return reply(res, 200, { ok: true })
    }

    // Batch jobs for a whole map: have gates proposed, or discuss the rejected ones.
    if (req.method === 'POST' && path === '/gates') {
      const a = await body(req)
      if (!ID.test(String(a.map ?? ''))) return reply(res, 400, { error: 'invalid' })
      await writeFile(SELECTION, JSON.stringify({ map: a.map, kind: a.kind === 'discuss' ? 'gates-discuss' : 'gates-propose', time: Date.now() }))
      return reply(res, 200, { ok: true })
    }

    // The human confirms a proposal or an assumption, or marks a point as trivial.
    if (req.method === 'POST' && path === '/point') {
      const a = await body(req)
      if (!ID.test(String(a.map ?? '')) || !ID.test(String(a.node ?? ''))) return reply(res, 400, { error: 'invalid' })
      const file = join(MAPS_DIR, `${a.map}.json`)
      const map = JSON.parse(await readFile(file, 'utf8'))
      const node = (map.nodes ?? []).find(n => n.id === a.node)
      const point = a.part ? (node?.parts ?? []).find(p => p.id === a.part) : node
      if (!point) return reply(res, 404, { error: 'point not found' })
      const i = Number(a.index)
      if (a.action === 'confirm' && a.field === 'checks' && point.checks?.[i]) { delete point.checks[i].proposed; delete point.checks[i].rejected }
      else if (a.action === 'reject' && a.field === 'checks' && point.checks?.[i]) point.checks[i].rejected = true
      else if (a.action === 'confirm' && a.field === 'notes' && point.notes?.[i]) point.notes[i].status = 'confirmed'
      else if (a.action === 'kind' && a.field === 'checks' && point.checks?.[i]) point.checks[i].kind = a.value === 'self' ? 'self' : 'judgment'
      else if (a.action === 'accept-topic') {
        // All open proposals of the big point and its parts count as confirmed; rejected ones stay.
        for (const p of [node, ...(node?.parts ?? [])]) for (const c of p?.checks ?? []) if (c.proposed && !c.rejected) delete c.proposed
      }
      else if (a.action === 'trivial') { if (a.value) point.trivial = true; else delete point.trivial }
      else return reply(res, 400, { error: 'unknown action' })
      await writeFile(file, JSON.stringify(map, null, 2) + '\n')
      return reply(res, 200, { ok: true })
    }

    // Where a big point was dragged to on the page.
    if (req.method === 'POST' && path === '/layout') {
      const l = await body(req)
      if (!ID.test(String(l.map ?? '')) || !ID.test(String(l.node ?? ''))) return reply(res, 400, { error: 'invalid' })
      const file = join(MAPS_DIR, `${l.map}.layout.json`)
      const layout = await readFile(file, 'utf8').then(JSON.parse, () => ({}))
      if (l.reset) delete layout[l.node]
      else layout[l.node] = { x: Math.round(Number(l.x)), y: Math.round(Number(l.y)) }
      await writeFile(file, JSON.stringify(layout, null, 2))
      return reply(res, 200, { ok: true })
    }

    reply(res, 404, { error: 'not found' })
  } catch (error) {
    reply(res, 500, { error: String(error?.message ?? error).slice(0, 200) })
  }
})

server.on('error', error => {
  // If a server already runs on the port (another session), there is nothing to do.
  console.error(error.code === 'EADDRINUSE' ? `Port ${PORT} is already in use, the map server is probably running.` : String(error))
  process.exit(error.code === 'EADDRINUSE' ? 0 : 1)
})
server.listen(PORT, '127.0.0.1', () => console.log(`Maps: http://localhost:${PORT}`))
