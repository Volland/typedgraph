// A dashboard is a drawing generated from a query and refreshed in place. Vaultdraw holds the same code;
// `test/fixtures/dashboard-result.json` is checked against the same drawing in both repositories.
import { randomUUID } from 'node:crypto';
import { writeDrawing, type DrawingPatch, type Element } from './drawing.mjs';

/** How a negated edge looks. */
const NEGATIVE = { strokeColor: '#d94848', strokeStyle: 'dashed' };

export type EdgeRef = { source: string; type: string; target: string; negative?: boolean }
type Shape = { id: string; isDeleted?: boolean; customData?: object }

export const refOf = (element: Shape): EdgeRef | undefined => {
  const data = element.customData as { vaultdraw?: { v?: number; edge?: EdgeRef } } | undefined
  const edge = data?.vaultdraw?.v === 1 ? data.vaultdraw.edge : undefined
  return edge && [edge.source, edge.type, edge.target].every(v => typeof v === 'string') ? edge : undefined
}

/** The relation as it is written: a negated one starts with a minus. */
export const label = (ref: EdgeRef) => (ref.negative ? '-' : '') + ref.type

export type Dashboard = { id: string; query: string; seen: string[] }

/** The query a drawing is generated from, if it is a dashboard. */
export function dashboardOf(elements: readonly Shape[]): Dashboard | undefined {
  for (const element of elements) {
    const found = !element.isDeleted && (element.customData as { vaultdraw?: { dashboard?: { query?: unknown; seen?: string[] } } } | undefined)?.vaultdraw?.dashboard
    if (found && typeof found.query === 'string') return { id: element.id, query: found.query, seen: found.seen ?? [] }
  }
}

export type Node = { id: string; title: string }
export type Relation = { source: string; type: string; target: string; negative?: boolean }
export type Result = { nodes: Node[]; edges: Relation[] }

export const LIMIT = 50

/** Every node and relationship anywhere in a `tg cypher --json` result. */
export function parseResult(json: { rows: unknown[] }): Result {
  const nodes = new Map<string, Node>(), edges = new Map<string, Relation>()
  const walk = (value: any) => {
    if (Array.isArray(value)) return value.forEach(walk)
    if (!value || typeof value !== 'object') return
    if (value._type === 'node') nodes.set(value.id, { id: value.id, title: String(value.properties?.title ?? value.id) })
    else if (value._type === 'relationship') {
      const edge = { source: value.source, type: value.type, target: value.target, ...(value.sign === -1 ? { negative: true } : {}) }
      edges.set(edgeKey(edge), edge)
    }
    else Object.values(value).forEach(walk)
  }
  walk(json.rows)
  return { nodes: [...nodes.values()], edges: [...edges.values()] }
}

// A negated edge is told apart by its minus, so keys written before signs were read still match.
const edgeKey = (edge: Relation) => JSON.stringify([edge.source, label(edge), edge.target])
/** A relation's key names its sign. */
const negatedKey = (key: string) => key.startsWith('[') && String(JSON.parse(key)[1]).startsWith('-')
const vaultdraw = (element: Element) => (element.customData as { vaultdraw?: any } | undefined)?.vaultdraw

/** A link naming a tg id in full, unless the id holds what a link cannot. */
const linkOf = (id: string) => /[[\]|\r\n]/.test(id) ? null : `[[${id}]]`

function nodeLabel(node: Node): string {
  const [file = '', ...symbol] = node.id.split('#')
  if (/\.[a-z]+$/i.test(file) && !/\.mdx?$/.test(file)) return symbol.join('.') || file.split('/').at(-1)!
  return node.title
}

export function wrap(text: string, width = 22): string {
  const lines: string[] = []
  for (const word of text.split(/\s+/)) {
    const last = lines.at(-1)
    if (last !== undefined && `${last} ${word}`.length <= width) lines[lines.length - 1] = `${last} ${word}`
    else lines.push(word)
  }
  return lines.join('\n')
}

const BOX = { width: 240, gapX: 180, gapY: 40 }
export const id = () => randomUUID().replace(/-/g, '').slice(0, 8)
export const random = () => Math.floor(Math.random() * 2 ** 31)

const base = (type: string, x: number, y: number, width: number, height: number, more: Partial<Element> = {}): Partial<Element> => ({
  type, x, y, width, height, angle: 0, strokeColor: '#1e1e1e', backgroundColor: 'transparent', fillStyle: 'solid', strokeWidth: 1.5,
  strokeStyle: 'solid', roughness: 1, opacity: 100, groupIds: [], frameId: null, roundness: null, seed: random(), version: 1,
  versionNonce: random(), isDeleted: false, boundElements: [], updated: Date.now(), link: null, locked: false, ...more,
})

export function words(text: string, x: number, y: number, size: number, more: Partial<Element> = {}): Partial<Element> {
  const lines = text.split('\n')
  const width = Math.ceil(Math.max(...lines.map(l => l.length)) * size * 0.55), height = Math.ceil(lines.length * size * 1.25)
  return base('text', x - width / 2, y - height / 2, width, height, {
    text, originalText: text, rawText: text, fontSize: size, fontFamily: 5, textAlign: 'center', verticalAlign: 'middle',
    containerId: null, lineHeight: 1.25, autoResize: true, ...more,
  })
}

/** Columns by the longest path from a source, so arrows read left to right; a cycle stops growing. */
function columns(nodes: Node[], edges: Relation[]): Node[][] {
  const depth = new Map(nodes.map(node => [node.id, 0]))
  for (let pass = 0; pass < Math.min(nodes.length, 8); pass++) {
    for (const { source, target } of edges) {
      const from = depth.get(source), to = depth.get(target)
      if (source !== target && from !== undefined && to !== undefined && to <= from && from < nodes.length) depth.set(target, from + 1)
    }
  }
  const out: Node[][] = []
  for (const node of nodes) (out[depth.get(node.id)!] ??= []).push(node)
  const filled = out.filter(Boolean)
  // Order each column by where its neighbours sit in the one beside it, sweeping there and back, to cross fewer arrows.
  const order = (i: number, beside: Node[]) => {
    const ids = beside.map(node => node.id)
    const weight = (node: Node) => {
      const at = edges.flatMap(e => e.target === node.id ? [ids.indexOf(e.source)] : e.source === node.id ? [ids.indexOf(e.target)] : []).filter(n => n >= 0)
      return at.length ? at.reduce((a, b) => a + b) / at.length : ids.length
    }
    filled[i] = filled[i]!.map(node => [weight(node), node] as const).sort((a, b) => a[0] - b[0]).map(([, node]) => node)
  }
  for (let sweep = 0; sweep < 3; sweep++) {
    for (let i = 1; i < filled.length; i++) order(i, filled[i - 1]!)
    for (let i = filled.length - 2; i >= 0; i--) order(i, filled[i + 1]!)
  }
  return filled
}

/**
 * What to change so a drawing shows `result`. Positions and hand-drawn additions stay; what vanished turns dashed;
 * what the user deleted stays deleted. An empty drawing gets its whole first layout this way.
 */
// @tg: implements:: [[openspec:tg-dashboard#Refresh keeps what the user did]]
export function refreshPatch(elements: readonly Element[], query: string, title: string, result: Result): DrawingPatch {
  if (result.nodes.length > LIMIT) throw new Error(`The query returns ${result.nodes.length} nodes; narrow it to ${LIMIT} or fewer.`)
  const state = dashboardOf(elements)
  if (!state && !result.nodes.length) throw new Error('The query returns nothing to draw.')
  const seen = new Set(state?.seen ?? [])
  const patch = new Map<string, Partial<Element>>()
  const put = (elementId: string, fields: Partial<Element>) => patch.set(elementId, { ...patch.get(elementId), ...fields })
  const live = elements.filter(element => !element.isDeleted)
  const boxes = new Map<string, Element>(), arrows = new Map<string, Element>()
  for (const element of live) {
    const data = vaultdraw(element)
    if (data?.node) boxes.set(data.node, element)
    else if (data?.shows) arrows.set(data.shows, element)
  }

  const present = new Set([...result.nodes.map(n => n.id), ...result.edges.map(edgeKey)])
  for (const [key, element] of [...boxes, ...arrows]) {
    const gone = !present.has(key), data = vaultdraw(element)
    if (gone === Boolean(data.gone)) continue
    const { gone: _gone, ...rest } = data
    put(element.id, {
      strokeStyle: gone || negatedKey(key) ? 'dashed' : 'solid', opacity: gone ? 45 : 100, version: Number(element.version ?? 1) + 1, versionNonce: random(),
      customData: { ...element.customData as object, vaultdraw: gone ? { ...rest, gone: true } : rest },
    })
  }

  const fresh = result.nodes.filter(node => !boxes.has(node.id) && !seen.has(node.id))
  const taken = live.filter(element => vaultdraw(element)?.node)
  const top = taken.length ? Math.max(...live.map(e => Number(e.y ?? 0) + Number(e.height ?? 0))) + 80 : 0
  const left = taken.length ? Math.min(...taken.map(e => Number(e.x))) : 0
  columns(fresh, result.edges).forEach((column, x) => {
    let y = top
    for (const node of column) {
      const text = wrap(nodeLabel(node))
      const height = Math.max(70, text.split('\n').length * 20 + 40)
      const at = left + x * (BOX.width + BOX.gapX)
      const boxId = id(), textId = id()
      const box = base('rectangle', at, y, BOX.width, height, {
        link: linkOf(node.id), roundness: { type: 3 }, boundElements: [{ type: 'text', id: textId }],
        customData: { vaultdraw: { v: 1, node: node.id } },
      })
      patch.set(boxId, box)
      patch.set(textId, words(text, at + BOX.width / 2, y + height / 2, 16, { containerId: boxId }))
      boxes.set(node.id, { id: boxId, ...box } as Element)
      y += height + BOX.gapY
    }
  })

  for (const edge of result.edges) {
    const key = edgeKey(edge)
    const from = boxes.get(edge.source), to = boxes.get(edge.target)
    if (!from || !to || from === to || arrows.has(key) || seen.has(key)) continue
    // An arrow the user promoted already shows this edge.
    if (live.some(e => { const ref = refOf(e); return ref && label(ref) === label(edge) && ref.source === from.link && ref.target === to.link })) continue
    const centre = (e: Element) => Number(e.x) + Number(e.width) / 2
    const [out, into] = centre(from) <= centre(to) ? [1, 0] : [0, 1]
    const x = Number(from.x) + Number(from.width) * out + (out ? 6 : -6)
    const y = Number(from.y) + Number(from.height) / 2
    const dx = Number(to.x) + Number(to.width) * into + (into ? 6 : -6) - x
    const dy = Number(to.y) + Number(to.height) / 2 - y
    const arrowId = id(), textId = id()
    patch.set(arrowId, base('arrow', x, y, Math.abs(dx), Math.abs(dy), {
      points: [[0, 0], [dx, dy]], lastCommittedPoint: null, startArrowhead: null, endArrowhead: 'arrow', elbowed: false, ...(edge.negative ? NEGATIVE : {}),
      startBinding: { elementId: from.id, mode: 'orbit', fixedPoint: [out, 0.5001] },
      endBinding: { elementId: to.id, mode: 'orbit', fixedPoint: [into, 0.5001] },
      boundElements: [{ type: 'text', id: textId }],
      customData: { vaultdraw: { v: 1, shows: key, ...(from.link && to.link ? { edge: { source: from.link, type: edge.type, target: to.link, ...(edge.negative ? { negative: true } : {}) } } : {}) } },
    }))
    patch.set(textId, words(label(edge), x + dx / 2, y + dy / 2, 13, { containerId: arrowId }))
    for (const box of [from, to]) {
      const bound = (patch.get(box.id)?.boundElements ?? box.boundElements ?? []) as object[]
      put(box.id, { boundElements: [...bound, { type: 'arrow', id: arrowId }] })
    }
  }

  const all = [...seen, ...result.nodes.map(n => n.id), ...result.edges.map(edgeKey)]
  const remembered = [...new Set(all)]
  if (!state) {
    patch.set(id(), words(title, left + 120, top - 50, 24, { locked: true, customData: { vaultdraw: { v: 1, dashboard: { query, seen: remembered } } } }))
  } else if (remembered.length !== seen.size) {
    const element = elements.find(e => e.id === state.id)!
    put(state.id, { customData: { ...element.customData as object, vaultdraw: { v: 1, dashboard: { query: state.query, seen: remembered } } } })
  }
  return { elements: [...patch].map(([elementId, fields]) => ({ id: elementId, fields })) }
}

/** The drawing text with a patch applied. */
export function apply(source: string, patch: DrawingPatch): string {
  return writeDrawing(source, patch).sort((a, b) => b.from - a.from || b.to - a.to)
    .reduce((out, edit) => out.slice(0, edit.from) + edit.text + out.slice(edit.to), source)
}
