# Project maps

A way of working with Claude Code in which the overview of a project lives on a map instead of in your head.

You design a system as a net of points. Big points are the topics, small points hang off them, and lines between topics say why they belong together. Every point states what it does and what "done" means for it. Claude keeps the map current while you talk and build, and each chat works on exactly one point, with the context of that point handed to it.

## Why a map and not a tree

The map is a tree at heart: project → topic → point → sub-part. On top of that it has links between topics, each with a reason. Those links are what a tree cannot show, and they are where agents later learn what one part delivers to another.

## Why this helps with delegation

The smaller a point and the clearer its checks, the less it needs your attention and the strongest model. A small point with a gate of self-verifiable checks and a line of context can be handed to a sub-agent on a cheaper model, while the main chat stays the coordinator. The map tells you which points are ready for that: the ones with a gate and no open question touching them.

What exists today and what is still a concept:

| | Status |
|---|---|
| Map file, page, panel, marker and context, own chat per point, gates | built |
| Delegating single points to sub-agents by hand | works with the skill, little experience yet |
| Coordinator → topic coordinators → workers, running in parallel | concept only, see `maps/agent-system.json` |

## What is in here

| Path | What it is |
|---|---|
| `maps/<project>.json` | The map of one project. This is the only file that gets edited. |
| `maps/<project>.layout.json` | Where you dragged points on the page. Written by the server. |
| `server.mjs`, `index.html` | The page with the net, at http://localhost:4488. Plain Node, no dependencies, no build step. |
| `panel/` | The "Map" panel for Claude Code (plugin `project-map`). |
| `skill/SKILL.md` | The rules Claude follows: brain dump, keeping the map, gates, own chats, delegation. |
| `.claude-plugin/marketplace.json` | Lets you install the panel from this folder. |

Two maps are included: `workflow.json` describes this system itself and serves as the template, `agent-system.json` is the delegation concept.

## Setup

You need Node.js 18 or newer and Claude Code.

**1. The page.** Works on its own, without the panel:

```sh
git clone <this repo> project-maps
cd project-maps
node server.mjs        # then open http://localhost:4488
```

The server only listens on localhost. The panel expects port 4488 and the `maps/` folder next to `server.mjs`.

**2. The skill.** Link it into your Claude Code skills:

```sh
ln -s "$(pwd)/skill" ~/.claude/skills/map
```

From then on `/map` starts the flow in any session, and Claude picks the skill up by itself when a message starts with a `[Map …]` marker.

**3. The panel** (optional). It needs a Claude Code version that supports plugins with panels.

```sh
claude plugin marketplace add "$(pwd)"
claude plugin install project-map@project-maps
```

In the plugin settings, set **project-maps folder** to the absolute path of this folder. If the page does not come up by itself, set **Node.js binary** to an absolute path such as `/opt/homebrew/bin/node`. New sessions then open the panel, start the server and offer the command `/map-panel`.

Without the panel everything else still works. You then tell Claude which point you mean instead of clicking it, and the buttons "Own chat", "Ask here", "Discuss" and "Have gates proposed" on the page have no effect.

## Using it

1. Open a session in Claude Code and type `/map`. For a new project, say "brain dump" and dictate everything you have in your head. Claude sorts it and creates `maps/<project>.json`.
2. Open the page. Drag the big points where you want them.
3. Click a point. **Ask here** puts a marker like `[Map Shop › Checkout › Payment]` into the prompt field; write your instruction behind it. **Own chat** has Claude propose a separate session just for that point.
4. Before building on a point, Claude proposes its gate: a few checks it can verify itself and at most one that needs your judgment. After building, it goes through them and shows you only the one that is yours.
5. Questions that have to be settled before building collect under **Open ends**. Discuss each in its own chat, or tick it off.

## A map file

```json
{
  "project": "Shop",
  "folder": "/path/to/shop",
  "purpose": "One sentence on what the project is for.",
  "updated": "2026-12-10",
  "hint": "AI only: how to deploy, rules, pitfalls.",
  "nodes": [
    {
      "id": "checkout",
      "name": "Checkout",
      "what": "Takes the cart and turns it into a paid order.",
      "state": "partial",
      "parts": [
        {
          "id": "payment",
          "name": "Payment",
          "what": "Charges the customer and records the result.",
          "state": "running",
          "context": "AI only: where this lives in the code.",
          "checks": [
            { "text": "A test payment ends as a paid order.", "kind": "self", "status": "open" },
            { "text": "The error message for a declined card reads friendly.", "kind": "judgment", "status": "open", "proposed": true }
          ]
        }
      ]
    },
    { "id": "catalog", "name": "Catalog", "what": "Shows what can be bought.", "state": "good", "trivial": true }
  ],
  "links": [["catalog", "checkout", "fills cart", "Items chosen in the catalog are what checkout charges for."]],
  "open": ["Do guests check out without an account?"],
  "parked": [],
  "recent": [{ "date": "2026-12-10", "text": "Map created." }]
}
```

States: `good` (verified), `running` (runs, never verified), `partial`, `stuck`, `planned`. File names are lowercase letters, digits and hyphens. The full rules are in `skill/SKILL.md`, the types in `panel/types/index.d.ts`.

## Changing things

- A map: edit the JSON file; the page redraws within a few seconds.
- The page: edit `index.html` and reload.
- The panel: edit `panel/`, check it with `claude plugin validate panel`, then update the marketplace so new sessions get the change.

## Good to know

- Map files can hold internal details in `hint` and `context` (paths, deployment notes). Keep the maps of your real projects out of a public repo, for example by adding them to `.gitignore`.
- There is no background service. A map is only as current as the last session that edited it.
- With several sessions open, every panel picks up the same click from the page.
