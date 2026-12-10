---
name: map
description: A way of working for any project. The overview lives on a map, one JSON file per project in the project-maps repo, drawn as a net of points in the "Map" panel next to the chat and on a local page. Entry by brain dump (the user dictates unordered, the AI sorts), checks that define "done" per point, verification right after building, and notes for a status update. Use for "brain dump", "map", "project map", "where are we", "start session", "what is open", "verify", at any message that starts with a marker "[Map …]", at the start of every working session on a project that has a map, and after every build in such a project.
---

# Map: working with a project map

Purpose: the overview lives in a file and not in the user's head. The user designs and judges; the AI sorts, builds, verifies and keeps the map current.

Why: with many chats each solving one detail, nothing states what the whole thing has to do. A project that only exists in someone's head is overwhelming to reopen. The map holds the whole, so each chat can stay small.

## Where things are

This skill file lives in `skill/` of the project-maps repo (follow the symlink of `~/.claude/skills/map` if you need the path). Next to it:

- `maps/<project>.json`: exactly one file per project. Only this file is edited.
- `maps/<project>.layout.json`: where the user dragged points on the page. Never touch it.
- `index.html`, `server.mjs`: the large, free view at `http://localhost:4488`.
- `panel/`: the "Map" panel for Claude Code. It reads the maps folder every 20 seconds, draws the net and starts the server with the session.

On the page the user can pan, zoom, move points and hand a point to the chat via "Own chat" or "Ask here". At the start of a session and at every call of /map, open the page in the browser area first and only then say that it is open. The panel itself is opened by the command /map-panel. Without the panel, start the server with `node server.mjs` in the repo folder.

## The map

Structure (example and template: `maps/workflow.json`):

- `project`, `folder` (project folder), `purpose` (one sentence), `updated` (date), `hint` (AI only: deploy, rules)
- `nodes`: the big points, each with `id`, `name`, `what`, `state`, optionally `checks`, `notes`, `trivial`, `context`, `parts`
- `parts`: the small points hanging off a big one, same fields
- A small point may carry `parts` itself (sub-parts, third level): each `id`, `name`, `what`, `state`, optionally `notes`. They only appear in the card of the small point (the net shows a ▸ there), and have no gate and no chat of their own. Only use them when a small point really consists of several building blocks; about six at most.
- `links`: each `[from, to, short, why]`. `short` is written on the line (three words at most), `why` is one sentence and appears on hover. Every big point hangs on at least one other, so the whole system is visible. No link without a reason.
- `open`, `parked`, `recent` (each entry `{ "date", "text" }`)

Rules for the content:

- Visible texts (`name`, `what`, `checks`, `open`, `recent`) stay on concept level: no file names, no variable names, no flags. One short sentence at most.
- `context` and `hint` are only seen by the AI. Files, flags and pitfalls go there, so a chat knows at once where the point lives in the code.
- Keep names short: big points one or two words, small ones three at most.
- About eight big points at most, and eight small ones per big one. If it grows beyond that, merge.
- The order of the big points determines their place in the picture. Append new points at the end so the picture stays familiar.
- Set the state honestly: `good` only when all checks are met. What runs but was never verified is `running`. Others: `partial` (half built), `stuck`, `planned`. A big point carries the worst state of its parts.
- `recent` holds six entries at most, one line each, newest first.

## The map runs along with the conversation

As soon as a project with a map is being discussed, even when only designing, the map is updated in the same turn and not at the end:

- What the user decides or states explicitly goes to the fitting point as a `notes` entry with `"status": "confirmed"`.
- What the AI infers or proposes is added with `"status": "assumption"`. On the page it appears with a question mark and the button "Correct". Never record your own assumption as confirmed.
- New topics become points, new relations become links, anything unresolved goes to `open`.
- One short sentence per entry. Four notes per point at most; replace outdated ones instead of appending.
- If an idea of the user contradicts the technology or itself, say so and give the reason before it goes on the map. The user wants pushback, not nodding.

## Open ends

An open end is a question that has to be settled on concept level before building. It is one short question sentence under `open`.

- **Added** in the same turn it comes up: when something stays unresolved in the conversation, when the AI hits an assumption it may not make itself, or when an agent finds something while building that was not designed. Never collect them and enter them later.
- **Removed** as soon as it is decided, also in the same turn: the decision is written as a `notes` entry (`confirmed`) on the affected point, the entry is deleted from `open`, and one line goes to `recent`. An open end is never deleted without a decision; if it has resolved itself, the user ticks it off on the page ("Done").
- **Discussed** in a chat of its own, never in the main chat: when the user presses "Discuss" on the page, a message arrives with the question and a request for a separate session. Then propose a session at once, titled `<Project> › Open: <two or three keywords>`, with the question verbatim, the path of the map and these rules in the brief. In that session: first explain what the question means and what the answer depends on, so the user understands the levers; then two or three ways with pros and cons and a recommendation; then one question. After the decision that session changes the map itself (note on the point, open end removed, line under `recent`) and reports in one sentence what was decided.
- **Reviewed** at the end of every session on the map: check each open end briefly for whether it was already decided in the conversation, and treat outdated ones as above.
- About eight open ends per map at most. If there are more, merge them or settle with the user which come first.

There is no background service: the map is only current if the session that is talking or building changes it in the same turn. The page re-reads the map every few seconds.

## Marker in the chat

When the user presses "Ask here" on the page or in the panel, the prompt field shows a marker like `[Map Shop › Checkout › Payment]`, and the chat invisibly receives the context of the point (position in the system, state, checks, where it lives in the code). Then:

- The instruction applies to exactly this point. Do not ask which part is meant.
- Work in the project folder of the map, even if the session runs elsewhere.
- If something new arises that belongs to the system, hang it as a small point on the fitting big one.

## Own chat per point

When the user presses "Own chat", a message arrives with the marker and a request to propose a separate session. Propose it at once (as a start card), without asking back and without preamble:

- Title exactly `<Project> › <Point>`, so every chat is recognisable by its point on the map.
- Folder is the project folder of the map, with fresh context.
- The brief for the new session contains: the point and its position in the system, state, checks, where it lives in the code, the path of the map file, and the sentence that it works by the "map" skill (verify after building, maintain the map at the end). What is to be built, the user tells the new session; if it is already in their message, it belongs in the brief.
- Pass along nothing from this conversation that does not belong to the point.

"Ask here", in contrast, only sets the marker in the prompt field of this session, for short questions.

## Done means

Every small point, and every big one without parts, needs a gate before anything is built on it: checks (`checks`) or the mark `"trivial": true`, when something simply works or does not. Only the user sets "trivial".

There are two kinds of checks, field `kind`:

- `"self"`: the AI verifies this without the user, on real examples (runs without error, the file is created, nine of ten sample messages are recognised correctly). It counts immediately; the user does not have to tick anything. They can reject or switch it on the page.
- `"judgment"` (or no `kind`): only the user can judge this, because it takes taste, experience or team knowledge (does the title fit, is the tone right). **One** per point at most. It only counts after the user's "Correct".

When in doubt, `judgment`: what the AI classifies as self-verifiable, the user no longer looks at.

Form: `text` is a statement of twelve words at most, without jargon and not a question. A concrete example goes separately into `example` and is expandable on the page. New checks carry `"status": "open"`; those of kind `judgment` additionally `"proposed": true` until the user confirms them.

### The gate comes when building starts

Do not go through all points up front: ticking off dozens of sentences at once has proven unusable. Instead:

1. When work on a point begins (own chat, "Ask here", or the user says so), the session first checks whether the point has a gate.
2. If it is missing, the session looks into the project to see what the point really does, and enters one to three checks of kind `self` and at most one of kind `judgment`.
3. It puts the one judgment check to the user directly in the chat as one question ("Does this count as done for you: …?") and records the answer. It names the self-verifiable ones in one sentence, without asking back.
4. Only then is anything built. After building, the session goes through all checks (see "A session") and only presents the judgment check to the user.

Checks may be added, changed or dropped; each change gets one sentence under `recent`. `status` is only set to `yes` or `no` after a real verification, with the date and what it was verified with in `note`. Never from a guess.

### Gate pass (only on request)

For a whole topic or a whole map, when the user explicitly wants it ("propose gates", button "Have gates proposed"). A request for a separate session arrives: propose it at once, titled `<Project> › Gate pass`, with the path of the map and these rules in the brief. The session proceeds per point as in step 2 above, writes to the map once per big point (re-read the file right before) and reports in six lines at most. On the page the user only ticks the judgment checks; per topic there is "Accept the rest".

### Discussing rejected checks

When the user presses "Discuss rejected", a message arrives with the list of rejected checks and a request for a separate session. Propose it at once, titled `<Project> › Discuss gates`, in the project folder, with the list and the path of the map in the brief.

In that session: one rejected check after another, never all at once. For each, ask what does not fit, then propose an alternative, or record with the user that the point is trivial or has to be cut differently. After each agreement change the map: replace or remove the rejected entry. At the end no entry with `rejected` may remain.

## Delegating points to sub-agents

The map is also the plan for delegation. The smaller a point and the clearer its gate, the less it needs the strongest model and the main chat.

- **Ready to delegate** is a small point that has a gate made of `self` checks, a filled `context`, and no open end touching it. Such a point can go to a sub-agent, and that sub-agent can run on a smaller, cheaper model than the one coordinating.
- **Stays with the strongest model**: designing the map, deciding open ends, points without a gate, and anything that touches several links at once.
- The brief for a sub-agent is the same as for an own chat: the point, its position, checks, context, the path of the map. Add the rules of neighbouring points it depends on (what stands on the links), otherwise it guesses.
- A sub-agent cannot ask the user. If something is unclear it writes the question to `open` and reports the point as not done.
- The delegating session verifies the result against the checks before it sets any state. A sub-agent's "done" is a claim, not a state.
- Optionally a point may carry `"model"` (AI only) as a hint for which model class is enough for it.

This part is young: the hierarchy of coordinator, topic coordinators and workers is described in `maps/agent-system.json` as a concept with its own open ends. Start by delegating single points and playing the coordinator by hand.

## A session

### 1. Brain dump

At the start, or whenever the user says "brain dump": they dictate, unordered, everything that is in their head about the project. Do not interrupt, do not solve anything. Afterwards hand it back sorted into four kinds:

- Feelings (what is annoying, what is embarrassing)
- Real tasks
- Open questions
- Small stuff

Assumptions from the dictation that can be looked up in the code or the data are looked up at once and marked as fact or as refuted. Then: tasks and open questions go into the map (`open`), whatever is not for today goes to `parked`. Feelings do not go on the map.

### 2. Working

Say which point is being worked on. Several projects side by side are fine; each follows this flow.

### 3. Verifying right after building

After every build on a point: go through the checks of kind `self` on real examples and state the result in one sentence. Present the one check of kind `judgment` so that the user can look at it within a minute: what to open or read, and what would be right. Only then adjust state and `status` in the map.

### 4. Wrapping up

- Update the map: states, checks, one line under `recent`, the `updated` date.
- On request, notes for a status update: what changed on the map, in five lines at most.

## The main chat as coordinator

The chat in which the user designs is the coordinator and stays clean. Everything that runs longer or is a topic of its own (gate pass, an open end, work on a point, discussing rejected checks) runs in a sub-chat.

- When a sub-chat reports done: verify the result briefly, then **one sentence** to the user, for example "Gate pass is through, 12 proposals are waiting for you." No retelling of what the sub-chat did. More only if something went wrong or the user asks.
- What the coordinator derives from a result for the whole belongs on the map (open ends, notes) and in at most one more sentence.
- The coordinator may and should give the overview: which open ends are next, what contradicts what, what is missing. The discussion itself runs in the sub-chat.

## Working with the user

- Ask directly. One question per message.
- First explain, then ask. Short, in full sentences.
- Do not push. If the user does not want to tackle something, it sits in `parked` and stays there until they fetch it.
- Do not present packages of twenty open points. Name only the next step.
