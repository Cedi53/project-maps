export type State = 'good' | 'running' | 'partial' | 'stuck' | 'planned'

/** One check under "Done means". */
export type Check = {
  text: string
  status: 'yes' | 'no' | 'open'
  note?: string
  /** Proposed by the AI, not yet confirmed by the human. */
  proposed?: boolean
  /** The human rejected the proposal; rejected ones are discussed together. */
  rejected?: boolean
  /** `self`: the AI verifies it without the human. `judgment` or empty: needs the human's judgment. */
  kind?: 'self' | 'judgment'
  /** A concrete example, expandable on the page. */
  example?: string
}

/** A small point that hangs off a big one. */
export type Part = {
  id: string
  name: string
  what: string
  state: State
  checks?: Check[]
  /** AI only: where this lives in the code and what to watch out for. Never shown. */
  context?: string
}

/** A big point of the map. */
export type MapNode = Part & { parts?: Part[] }

export type ProjectMap = {
  /** File name without extension. */
  id: string
  project: string
  folder: string
  purpose: string
  updated: string
  /** AI only. */
  hint?: string
  nodes: MapNode[]
  /** Each link is [from, to, short, why]. */
  links: string[][]
  open: string[]
  parked: string[]
  recent: { date: string; text: string }[]
}

/** A selected point: map, big point, and the small one if chosen. */
export type Selection = { map: string; node: string | null; part: string | null }

export type PanelState = {
  maps: ProjectMap[]
  /** What is currently expanded in the panel. */
  selection: Selection | null
  /** What the chat is currently working on. */
  active: Selection | null
  error: string | null
}

declare module 'claude-code' {
  interface PluginState {
    'project-map': { state: Shaped<PanelState> }
  }
}
