import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { MapNode, PanelState, Part, ProjectMap, Selection } from '../types'

// "Map" panel: per project a net of big points with small sub-points. The data
// lives as one JSON file per project in a folder; a session only changes that
// file, the panel redraws from it.
// A point can be selected; "Ask here" puts a marker into the prompt field, and
// on submit the chat receives the context of that point.

const PANE = 'project-map'
const TITLE = 'Map'
const RELOAD_MS = 20_000

const EMPTY: PanelState = { maps: [], selection: null, active: null, error: null }
const state = atom({ plugin: 'project-map', key: 'state' } as const, EMPTY, { shape: 'state-1' })

// DRAW-START (plain TypeScript without JSX, so it can be loaded on its own in a test)

const STATES: Record<string, { name: string; color: string; fill: string }> = {
  good: { name: 'verified', color: '#1a7f4b', fill: '#e3f3ea' },
  running: { name: 'runs, unverified', color: '#6b7280', fill: '#f0f2f5' },
  partial: { name: 'half built', color: '#b7791f', fill: '#fbf0d9' },
  stuck: { name: 'stuck', color: '#c53030', fill: '#fbe3e3' },
  planned: { name: 'not built yet', color: '#a0a7b4', fill: '#ffffff' },
}
const stateOf = (s: string) => STATES[s] ?? STATES.running!

const WIDTH = 600
const X_LEFT = 215
const X_RIGHT = 385
const Y_TOP = 84
const ROW = 112
const RADIUS = 44
const ARM = 82

function esc(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

/** Breaks a name into at most two lines so it fits the circle. */
function lines(name: string): string[] {
  const words = name.split(/\s+/)
  if (words.length === 1 || name.length <= 10) return [name]
  const first: string[] = []
  while (words.length > 1 && (first.join(' ') + ' ' + words[0]).trim().length <= 10) first.push(words.shift()!)
  if (first.length === 0) first.push(words.shift()!)
  return [first.join(' '), words.join(' ')]
}

function place(i: number): { x: number; y: number } {
  return { x: i % 2 === 0 ? X_LEFT : X_RIGHT, y: Y_TOP + i * ROW }
}

/** The map as SVG. `selection` highlights the selected point. */
function draw(map: { nodes: any[]; links: string[][] }, selection: { node: string | null; part: string | null } | null): string {
  const n = map.nodes.length
  const height = Y_TOP + Math.max(0, n - 1) * ROW + 84 + 30
  const index = new Map<string, number>()
  map.nodes.forEach((k, i) => index.set(k.id, i))
  const out: string[] = []

  out.push(`<rect x="0.5" y="0.5" width="${WIDTH - 1}" height="${height - 1}" rx="12" fill="#ffffff" stroke="#e2e5ea"/>`)

  // Links between the big points, underneath everything else.
  for (const [a, b] of map.links) {
    const ia = index.get(a ?? '')
    const ib = index.get(b ?? '')
    if (ia === undefined || ib === undefined) continue
    const pa = place(ia)
    const pb = place(ib)
    const sameColumn = pa.x === pb.x
    if (sameColumn && Math.abs(ia - ib) > 2) {
      // Would run straight through a point of the same column: curve across the middle.
      const cx = pa.x === X_LEFT ? pa.x + 150 : pa.x - 150
      out.push(`<path d="M${pa.x},${pa.y} Q${cx},${(pa.y + pb.y) / 2} ${pb.x},${pb.y}" fill="none" stroke="#b4bbc6" stroke-width="2.5"/>`)
    } else {
      out.push(`<line x1="${pa.x}" y1="${pa.y}" x2="${pb.x}" y2="${pb.y}" stroke="#b4bbc6" stroke-width="2.5"/>`)
    }
  }

  // Small points: a fan to the outside, with the name next to it.
  map.nodes.forEach((k, i) => {
    const p = place(i)
    const left = p.x === X_LEFT
    const small: any[] = k.parts ?? []
    const gap = Math.min(24, 190 / Math.max(1, small.length))
    small.forEach((t, j) => {
      const tx = left ? p.x - ARM : p.x + ARM
      const ty = p.y + (j - (small.length - 1) / 2) * gap
      const s = stateOf(t.state)
      const chosen = selection?.node === k.id && selection?.part === t.id
      out.push(`<line x1="${p.x}" y1="${p.y}" x2="${tx}" y2="${ty}" stroke="#cfd4dc" stroke-width="1.5"/>`)
      if (chosen) out.push(`<circle cx="${tx}" cy="${ty}" r="11" fill="none" stroke="#2563eb" stroke-width="2"/>`)
      out.push(`<circle cx="${tx}" cy="${ty}" r="7" fill="${s.color}"><title>${esc(t.name)}: ${esc(s.name)}</title></circle>`)
      out.push(
        `<text x="${left ? tx - 13 : tx + 13}" y="${ty + 4}" text-anchor="${left ? 'end' : 'start'}" font-size="12" font-weight="${chosen ? 700 : 400}" fill="#1f2933">${esc(t.name)}</text>`,
      )
    })
  })

  // Big points on top.
  map.nodes.forEach((k, i) => {
    const p = place(i)
    const s = stateOf(k.state)
    const chosen = selection?.node === k.id
    if (chosen) out.push(`<circle cx="${p.x}" cy="${p.y}" r="${RADIUS + 6}" fill="none" stroke="#2563eb" stroke-width="2.5"/>`)
    out.push(
      `<circle cx="${p.x}" cy="${p.y}" r="${RADIUS}" fill="${s.fill}" stroke="${s.color}" stroke-width="3"${k.state === 'planned' ? ' stroke-dasharray="6 5"' : ''}><title>${esc(k.name)}: ${esc(s.name)}</title></circle>`,
    )
    const ls = lines(k.name)
    ls.forEach((line, j) => {
      const y = p.y + 5 + (j - (ls.length - 1) / 2) * 16
      const size = Math.max(...ls.map(l => l.length)) > 10 ? 12 : 13.5
      out.push(`<text x="${p.x}" y="${y}" text-anchor="middle" font-size="${size}" font-weight="700" fill="#1f2933">${esc(line)}</text>`)
    })
  })

  // Legend.
  const ly = height - 18
  let lx = 22
  for (const s of Object.values(STATES)) {
    out.push(`<circle cx="${lx}" cy="${ly - 4}" r="5" fill="${s.color}"/>`)
    out.push(`<text x="${lx + 9}" y="${ly}" font-size="11" fill="#6b7280">${esc(s.name)}</text>`)
    lx += 22 + s.name.length * 6.1
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${height}" viewBox="0 0 ${WIDTH} ${height}" font-family="-apple-system, 'Segoe UI', system-ui, sans-serif">${out.join('')}</svg>`
}

// DRAW-END

/** Finds the selected point together with its map and big point. */
function find(s: PanelState, sel: Selection | null): { map: ProjectMap; node: MapNode | null; part: Part | null } | null {
  if (!sel) return null
  const map = s.maps.find(m => m.id === sel.map)
  if (!map) return null
  const node = map.nodes.find(n => n.id === sel.node) ?? null
  const part = node?.parts?.find(p => p.id === sel.part) ?? null
  return { map, node, part }
}

/** The marker in the prompt field. On submit the panel recognises the point by it. */
function marker(map: ProjectMap, node: MapNode, part: Part | null): string {
  return `[Map ${map.project} › ${part ? `${node.name} › ${part.name}` : node.name}]`
}

function checkLines(p: Part): string[] {
  const word = { yes: 'met', no: 'not met', open: 'open' } as const
  return (p.checks ?? []).map(
    c => `- [${word[c.status] ?? 'open'}] ${c.text}${c.note ? ` (${c.note})` : ''}${c.proposed ? ' (proposed by the AI, not yet confirmed by the user)' : ''}`,
  )
}

/** What the chat needs to know about the selected point. The user does not see this. */
function contextText(map: ProjectMap, node: MapNode, part: Part | null, folder: string): string {
  const point = part ?? node
  const neighbours = map.links
    .filter(v => v[0] === node.id || v[1] === node.id)
    .map(v => {
      const name = map.nodes.find(n => n.id === (v[0] === node.id ? v[1] : v[0]))?.name
      const why = v[3] ?? v[2]
      return name ? (why ? `${name} (${why})` : name) : ''
    })
    .filter(Boolean)
  const siblings = (node.parts ?? []).filter(p => p.id !== part?.id).map(p => `${p.name} (${stateOf(p.state).name})`)
  const checks = checkLines(point)

  return [
    `The user selected the point "${point.name}" in their project map and wants to work on it. Their message refers to it.`,
    `Project: ${map.project}. ${map.purpose}`,
    `Project folder: ${map.folder}`,
    map.hint ? `About the project: ${map.hint}` : '',
    '',
    'Position in the system:',
    part ? `- "${part.name}" belongs to the big point "${node.name}": ${node.what}` : `- "${node.name}" is a big point of the map.`,
    neighbours.length ? `- "${node.name}" is linked to: ${neighbours.join('; ')}` : '',
    siblings.length ? `- ${part ? 'Next to it hang' : 'Hanging off it'}: ${siblings.join(', ')}.` : '',
    '',
    `What the point does: ${point.what}`,
    `State: ${stateOf(point.state).name}`,
    checks.length ? 'Done means:' : 'Done means: no checks defined yet.',
    ...checks,
    point.context ? `Where it lives and what to watch out for: ${point.context}` : '',
    part && node.context ? `About "${node.name}": ${node.context}` : '',
    '',
    `The map is the file ${folder}/${map.id}.json. After the work, update state, checks and one line under "recent" there, following the "map" skill. Texts in the map stay on concept level, one short sentence at most.`,
  ]
    .filter((line, i, all) => line !== '' || (i > 0 && all[i - 1] !== ''))
    .join('\n')
}

/** Last content read from the files, so that only real changes redraw. */
let lastRead = ''

async function load($: EngineInterface, folder: string): Promise<void> {
  try {
    const files = (await $.fs.list(folder)).filter(f => f.kind === 'file' && f.name.endsWith('.json') && !f.name.startsWith('.') && !f.name.endsWith('.layout.json')).sort((a, b) => a.name.localeCompare(b.name))
    const maps: ProjectMap[] = []
    const raw: string[] = []
    for (const f of files) {
      const text = await $.fs.read(`${folder}/${f.name}`)
      raw.push(f.name, text)
      const m = JSON.parse(text) as Omit<ProjectMap, 'id'>
      // Only real maps: without a name and points it is some other file.
      if (typeof m.project !== 'string' || m.project === '' || !Array.isArray(m.nodes)) continue
      maps.push({ ...m, id: f.name.replace(/\.json$/, ''), nodes: m.nodes ?? [], links: m.links ?? [], open: m.open ?? [], parked: m.parked ?? [], recent: m.recent ?? [] })
    }
    const next = raw.join('\n')
    if (next === lastRead) return
    lastRead = next
    await update($, state, s => {
      const selection = s.selection && maps.some(m => m.id === s.selection!.map) ? s.selection : maps[0] ? { map: maps[0].id, node: null, part: null } : null
      return { ...s, maps, selection, error: null }
    })
  } catch (error) {
    lastRead = ''
    await update($, state, s => ({ ...s, error: error instanceof Error ? error.message.slice(0, 200) : String(error) }))
  }
}

async function select($: EngineInterface, selection: Selection): Promise<void> {
  await update($, state, s => ({ ...s, selection }))
}

/** Puts the marker into the prompt field; whatever is already there stays behind it. */
async function askHere($: EngineInterface, selection: Selection): Promise<void> {
  const s = await read($, state)
  const target = find(s, selection)
  if (!target?.node) return
  await update($, state, old => ({ ...old, active: selection }))
  const field = await $.prompt.read()
  const rest = field.text.replace(/^\[Map [^\]]*\]\s*/, '')
  await $.prompt.fill({ text: `${marker(target.map, target.node, target.part)} ${rest}`, mode: 'replace' })
}

/** Whether this session's server process is currently alive. */
let isServerUp = false

/**
 * Starts the server of the map page unless this process already holds it. If
 * one is running already (another session), the new one exits immediately and
 * the next attempt comes with the clock.
 */
async function keepServer($: EngineInterface, root: string, node: string): Promise<void> {
  if (isServerUp) return
  isServerUp = true
  try {
    const server = $.process.spawn({ argv: [node, `${root}/server.mjs`] })
    for await (const chunk of server) void chunk
  } catch {
    // Without the server the panel stays usable, only the page is missing.
  } finally {
    isServerUp = false
  }
}

/** The point a separate chat is being requested for; the submit hook attaches its context. */
let chatTarget: Selection | null = null

/**
 * Asks Claude to propose a separate session for the point. A button press does
 * not count as a typed request for the app, so Claude shows a start card. Do
 * not await: the turn runs longer than the press.
 */
async function ownChat($: EngineInterface, selection: Selection): Promise<void> {
  const s = await read($, state)
  const target = find(s, selection)
  if (!target?.node) return
  chatTarget = selection
  const point = target.part ?? target.node
  void $.prompt
    .submit({
      asUser: true,
      text: `${marker(target.map, target.node, target.part)} Propose a separate session for this point (as a start card), in the project folder ${target.map.folder}, titled "${target.map.project} › ${point.name}".`,
    })
    .catch(() => {})
}

/**
 * Batch job for a whole map. `discuss`: the rejected checks are discussed in a
 * separate chat. Otherwise the gate pass runs in a separate chat. Both go out
 * as a request for a session, so that it runs next to this chat.
 */
async function gatesJob($: EngineInterface, mapId: string, discuss: boolean, folder: string): Promise<void> {
  const s = await read($, state)
  const map = s.maps.find(m => m.id === mapId)
  if (!map) return
  const file = `${folder}/${map.id}.json`
  if (!discuss) {
    void $.prompt
      .submit({
        asUser: true,
        text: `[Map ${map.project}] Propose a separate session (as a start card) titled "${map.project} › Gate pass", in the project folder ${map.folder}. It proposes checks for all points without a confirmed gate, following the "map" skill, section "Gate pass". Map: ${file}`,
      })
      .catch(() => {})
    return
  }
  const rows: string[] = []
  for (const n of map.nodes) {
    for (const p of [n, ...(n.parts ?? [])]) {
      for (const c of p.checks ?? []) if (c.rejected) rows.push(`- ${p === n ? n.name : `${n.name} › ${p.name}`}: ${c.text}`)
    }
  }
  if (rows.length === 0) return
  void $.prompt
    .submit({
      asUser: true,
      text: [`[Map ${map.project}] Propose a separate session (as a start card) titled "${map.project} › Discuss gates", in the project folder ${map.folder}. There we discuss the checks I rejected, following the "map" skill. Map: ${file}`, 'Rejected:', ...rows].join('\n'),
    })
    .catch(() => {})
}

/** Time of the last selection taken over from the page; 0 right after loading. */
let lastSelection = 0

/** If something was pressed on the map page, it arrives here: marker, own chat, or a batch job. */
async function readSelection($: EngineInterface, folder: string): Promise<void> {
  const text = await $.fs.read(`${folder}/.selection.json`).catch(() => '')
  if (text === '') return
  let w: { map?: string; node?: string; part?: string | null; kind?: string; text?: string; time?: number }
  try {
    w = JSON.parse(text)
  } catch {
    return
  }
  const time = Number(w.time ?? 0)
  const isBatch = w.kind === 'gates-propose' || w.kind === 'gates-discuss' || w.kind === 'open'
  if (!w.map || (!w.node && !isBatch) || time <= lastSelection) return
  const isFirst = lastSelection === 0
  lastSelection = time
  // Whatever was selected before loading belongs to an earlier session.
  if (isFirst && (await $.clock.now()) - time > 5000) return
  if (w.kind === 'open') {
    // An open end to discuss: a separate chat just for it, so the main chat stays free.
    const s = await read($, state)
    const map = s.maps.find(m => m.id === w.map)
    if (map && w.text) {
      void $.prompt
        .submit({
          asUser: true,
          text: `[Map ${map.project} › Open end] Propose a separate session (as a start card), in the project folder ${map.folder}, in which we discuss only this open end, following the "map" skill, section "Open ends". Map: ${folder}/${map.id}.json\nOpen end: ${w.text}`,
        })
        .catch(() => {})
    }
    return
  }
  if (isBatch) return gatesJob($, w.map, w.kind === 'gates-discuss', folder)
  if (!w.node) return
  const selection: Selection = { map: w.map, node: w.node, part: w.part ?? null }
  await update($, state, s => ({ ...s, selection }))
  if (w.kind === 'chat') await ownChat($, selection)
  else await askHere($, selection)
}

export const register: Register = (on, options) => {
  // The folder that holds server.mjs, index.html and the maps/ subfolder. Set it in the plugin settings.
  const root = String(options.folder ?? '').replace(/\/+$/, '')
  const folder = `${root}/maps`
  const node = String(options.node ?? '') || 'node'
  const page = 'http://localhost:4488'

  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'map-panel', description: 'Open the panel with the project maps' })
    void $.ui
      .open({ id: PANE, title: TITLE })
      .then(r => {
        if (!r.isPlaced) $.ui.toast(`Map does not open: ${r.reason}`)
      })
      .catch(() => {})
    if (root === '') return next(e)
    void load($, folder)
    $.clock.every(RELOAD_MS, () => void load($, folder))
    $.clock.every(1500, () => void readSelection($, folder).catch(() => {}))
    // The small server for the map page: start it right away and check every
    // 30 seconds whether it is still running. That way the page comes back by itself.
    void keepServer($, root, node)
    $.clock.every(30_000, () => void keepServer($, root, node))

    return next(e)
  })

  on('command.run', { command: 'map-panel' }, async $ => {
    const r = await $.ui.open({ id: PANE, title: TITLE })
    if (root !== '') await load($, folder)

    return { text: r.isPlaced ? 'Map opened.' : `Map does not open: ${r.reason}` }
  })

  // If the marker is in the submitted text, the chat receives the context of the point.
  on('prompt.submit', async ($, e, next) => {
    // An error here must never hold up a message: it then goes out without context.
    // If the panel itself sends the request for a separate chat, the point remembered for it applies.
    const fromPanel = e.origin?.kind === 'plugin'
    const remembered = fromPanel ? chatTarget : null
    if (fromPanel) chatTarget = null
    if (fromPanel && !remembered) return next(e)
    const extra = await read($, state)
      .then(s => {
        const target = find(s, remembered ?? s.active)
        return target?.node && e.text.includes(marker(target.map, target.node, target.part)) ? contextText(target.map, target.node, target.part, folder) : null
      })
      .catch(() => null)
    if (extra === null) return next(e)

    return next({ ...e, context: [...(e.context ?? []), extra] })
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const els = $.ui.resolve(e)
    const { Box, Text, Button, Link } = els
    const Svg = 'Svg' in els ? els.Svg : null
    const s = await read($, state)
    const open = find(s, s.selection)
    // The image should fill the width of the panel. The engine reports it in characters; roughly 7 pixels each.
    const columns = Number((e.props as { bodyColumns?: number } | undefined)?.bodyColumns ?? 0)
    const imageWidth = columns > 0 ? Math.round(Math.min(900, Math.max(340, columns * 7))) : 520

    if (root === '') {
      return (
        <Box flexDirection="column" rowGap={1}>
          <Text dimColor>No folder set. Enter the path of your project-maps folder in the settings of the plugin "project-map", then start a new session.</Text>
        </Box>
      )
    }

    if (!open) {
      return (
        <Box flexDirection="column" rowGap={1}>
          {s.error !== null ? <Text color="error">Maps not readable: {s.error}</Text> : <Text dimColor>No map yet in {folder}.</Text>}
          <Button key="reload" label="↻ reload" onPress={() => load($, folder)} />
        </Box>
      )
    }

    const { map, node, part } = open
    const point = part ?? node
    const isActive = (w: Selection) => s.active !== null && s.active.map === w.map && s.active.node === w.node && s.active.part === w.part

    return (
      <Box flexDirection="column" rowGap={1}>
        {s.maps.length > 1 && (
          <Box flexDirection="row" columnGap={1} flexWrap="wrap">
            {s.maps.map(m => (
              <Button key={`map-${m.id}`} label={m.project} variant={m.id === map.id ? 'primary' : 'secondary'} onPress={() => select($, { map: m.id, node: null, part: null })} />
            ))}
          </Box>
        )}
        <Box flexDirection="row" columnGap={1} alignItems="center">
          <Text weight="semibold">{map.project}</Text>
          <Text size="caption" dimColor>
            Updated {map.updated}
          </Text>
          <Box flexGrow={1} />
          <Link href={page} label="Open large" />
          <Button key="reload" label="↻" onPress={() => load($, folder)} />
        </Box>
        <Text dimColor>{map.purpose}</Text>
        {s.error !== null && <Text color="error">Maps not readable: {s.error}</Text>}

        {Svg && <Svg source={draw(map, s.selection)} alt={`Map ${map.project}: ${map.nodes.map(n => n.name).join(', ')}`} width={imageWidth} />}

        <Box flexDirection="row" columnGap={1} rowGap={1} flexWrap="wrap">
          {map.nodes.map(n => (
            <Button
              key={`node-${n.id}`}
              label={n.name}
              variant={node?.id === n.id ? 'primary' : 'secondary'}
              onPress={() => select($, { map: map.id, node: node?.id === n.id && !part ? null : n.id, part: null })}
            />
          ))}
        </Box>

        {node && point && (
          <Box flexDirection="column" rowGap={1} paddingX={1} borderStyle="round" borderColor={point.state === 'stuck' ? 'error' : point.state === 'partial' ? 'warning' : 'subtle'}>
            {(node.parts ?? []).length > 0 && (
              <Box flexDirection="row" columnGap={1} rowGap={1} flexWrap="wrap">
                {(node.parts ?? []).map(p => (
                  <Button
                    key={`part-${node.id}-${p.id}`}
                    label={p.name}
                    plain={part?.id === p.id ? undefined : true}
                    variant={part?.id === p.id ? 'primary' : undefined}
                    onPress={() => select($, { map: map.id, node: node.id, part: part?.id === p.id ? null : p.id })}
                  />
                ))}
              </Box>
            )}
            <Box flexDirection="row" columnGap={1} alignItems="center" flexWrap="wrap">
              <Text weight="semibold">{part ? `${node.name} › ${part.name}` : node.name}</Text>
              <Text size="caption" dimColor>
                {stateOf(point.state).name}
              </Text>
            </Box>
            <Text>{point.what}</Text>
            {(point.checks ?? []).length > 0 && (
              <Box flexDirection="column">
                <Text size="caption" dimColor>
                  Done means
                </Text>
                {(point.checks ?? []).map(c => (
                  <Text>
                    <Text color={c.status === 'yes' ? 'success' : c.status === 'no' ? 'error' : 'subtle'}>{c.status === 'yes' ? '✓' : c.status === 'no' ? '✗' : '○'}</Text> {c.text}
                    {c.note ? <Text dimColor> {c.note}</Text> : ''}
                    {c.proposed ? <Text dimColor> (proposed)</Text> : ''}
                  </Text>
                ))}
              </Box>
            )}
            <Box flexDirection="row" columnGap={1} alignItems="center">
              <Button key={`chat-${node.id}-${part?.id ?? ''}`} label="Own chat" variant="primary" onPress={() => ownChat($, { map: map.id, node: node.id, part: part?.id ?? null })} />
              <Button key={`here-${node.id}-${part?.id ?? ''}`} label="Ask here" onPress={() => askHere($, { map: map.id, node: node.id, part: part?.id ?? null })} />
              {isActive({ map: map.id, node: node.id, part: part?.id ?? null }) && (
                <Text size="caption" dimColor>
                  Marker is in the prompt field
                </Text>
              )}
            </Box>
          </Box>
        )}

        {map.open.length > 0 && (
          <Box flexDirection="column">
            <Text size="caption" dimColor>
              Open ends
            </Text>
            {map.open.map(o => (
              <Text>• {o}</Text>
            ))}
          </Box>
        )}
        {map.recent.length > 0 && (
          <Box flexDirection="column">
            <Text size="caption" dimColor>
              Recent
            </Text>
            {map.recent.slice(0, 3).map(r => (
              <Text dimColor>
                {r.date} {r.text}
              </Text>
            ))}
          </Box>
        )}
      </Box>
    )
  })
}
