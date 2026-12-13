// Karabinder front end. Two modes:
//   Configure: Karabiner is paused. The keyboard's frame turns teal (Binding: what you type),
//              then orange (Mapping: what it does).
//   Test: Karabiner is on; hold a key to see its layer drawn on the keyboard.
import { esc, same, icon, keyName, glyph, GLYPHS, sortMods, combo, isModifierKey, modName, toKeyCode, MEDIA, PRESETS, LAYOUT } from './keys.js'
import * as model from './model.js'

const TOKEN = document.querySelector('meta[name=token]').content
const PAUSED_PROFILES = ['Karabinder (paused)', 'Keymap Studio (paused)'], NEW_PROFILE = '__new_profile__'
const $ = (id) => document.getElementById(id)
const TABS = [['keys', 'Keys', 'keyboard'], ['app', 'App', 'grid'], ['media', 'Media', 'play'], ['text', 'Text', 'text'], ['shell', 'Command', 'terminal']]
const COMMANDS = [
  ['Open Downloads', 'open ~/Downloads'],
  ['Sleep display', 'pmset displaysleepnow'],
  ['Toggle dark mode', `osascript -e 'tell app "System Events" to tell appearance preferences to set dark mode to not dark mode'`],
]

let state, profile, dirty = false
let mode = 'test', stage = 'binding', paused = null, drawerOpen = false
let draft = blankDraft()
let appFilter = '', focusSearch = false, focusText = false, focusShell = false
let textMods = new Set()
let undoState = null // the profile as it was before the last change, for Undo
let sheetOpen = false, paneTab = null // Mapping's bottom sheet: raised or lowered, and which tab its pane shows
let appScope = null, pickedApps = [] // the app being edited ({ name, id }, null = all apps); apps added this session
const IN_APP = document.documentElement.classList.contains('in-app') // set in index.html from ?app=1
const held = new Set() // keys down right now, from the real keyboard or the mouse
let pointerKey = null, cap = null

// A single key can do one thing when tapped and another when held: draft.action is the slot being
// chosen (Tap or Hold) and draft.alt the other one. dual = a Hold is part of this mapping.
function blankDraft() { return { keys: [], action: { kind: 'keys', to: null, toMods: [] }, tab: 'keys', editing: null, dual: false, slot: 'tap', alt: null } }
const tabOf = (a) => (a.kind === 'raw' ? 'keys' : a.kind)
const fromEntry = (e) => ({ action: { ...e.action }, alt: e.hold ? { ...e.hold } : null, dual: !!e.hold, slot: 'tap', tab: tabOf(e.action), editing: e.id })

const api = (method, path, body) => fetch(path, { method, headers: { 'x-token': TOKEN, 'content-type': 'application/json' }, body: body && JSON.stringify(body) })
  .then(async (r) => { const j = await r.json(); if (!r.ok) throw Object.assign(new Error(j.error), { link: j.link }); return j })
const appIcon = (name) => `<img class="app-icon" loading="lazy" src="/api/icon?t=${TOKEN}&name=${encodeURIComponent(name)}" alt="" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'app-icon',textContent:this.dataset.l}))" data-l="${esc(name[0] ?? '?')}">`

// ---------- Scope (all keyboards, or one) ----------
function deviceOptions() {
  const list = [], seen = new Set()
  for (const d of state.devices) {
    list.push({ name: d.name, ids: { ...d.identifiers, ...(d.is_built_in_keyboard ? { is_built_in_keyboard: true } : {}) } })
    seen.add(JSON.stringify(d.identifiers))
  }
  for (const d of profile.devices || []) {
    if (!d.identifiers?.is_keyboard || seen.has(JSON.stringify(d.identifiers))) continue
    const conn = state.devices.find((c) => c.identifiers.vendor_id === d.identifiers.vendor_id && c.identifiers.product_id === d.identifiers.product_id)
    list.push({ name: conn ? conn.name : `Keyboard ${d.identifiers.vendor_id ?? '?'}:${d.identifiers.product_id ?? '?'} (not connected)`, ids: d.identifiers })
  }
  return list
}
const scope = () => ($('scope').value === 'all' ? null : deviceOptions()[Number($('scope').value)]?.ids ?? null)

// ---------- Bindings and actions ----------
// Raw pressed keys -> binding. Modifiers + one key = shortcut-style trigger; two plain keys = a combo.
function toBinding(keys) {
  const plain = keys.filter((k) => !isModifierKey(k)), mods = keys.filter(isModifierKey).map(modName)
  if (!plain.length) return keys.length ? { keys: [keys[0]], mods: [] } : null
  return { keys: plain.slice(0, 2), mods: plain.length === 1 ? [...new Set(mods)] : [] }
}
const bindingKeys = (b) => [...sortMods(b.mods).map((m) => 'left_' + m), ...b.keys]
function actionFromKeys(keys) {
  const plain = keys.filter((k) => !isModifierKey(k)), mods = keys.filter(isModifierKey)
  if (!plain.length) return { kind: 'keys', to: mods[0] ?? null, toMods: [] }
  return { kind: 'keys', to: plain[plain.length - 1], toMods: [...new Set(mods.map(modName))] }
}
const complete = (a) => !!({ keys: a.to, app: a.app, media: a.media, text: a.text, shell: a.shell })[a.kind]

function view(a) {
  switch (a?.kind) {
    case 'keys': { const t = combo(a.toMods ?? [], a.to); return { text: `sends ${t}`, short: a.toMods?.length ? t : keyName(a.to), glyph: a.toMods?.length ? icon('keyboard') : `<span>${esc(glyph(a.to))}</span>`, cap: esc(t) } }
    case 'app': return { text: `opens ${a.app}`, short: a.app, glyph: appIcon(a.app), cap: appIcon(a.app) }
    case 'media': { const m = MEDIA.find((x) => x.label === a.media); return { text: m.label, short: m.label, glyph: icon(m.icon), cap: icon(m.icon) } }
    case 'text': { const p = a.text.length > 26 ? a.text.slice(0, 26) + '…' : a.text; return { text: `types "${p}"`, short: `"${p}"`, glyph: icon('text'), cap: 'Aa' } }
    case 'shell': return { text: 'runs a command', short: COMMANDS.find((c) => c[1] === a.shell)?.[0] ?? a.shell, glyph: icon('terminal'), cap: '›_' }
    default: return { text: 'custom', short: a?.label || 'Custom', glyph: icon('cursor'), cap: '•' }
  }
}
const kc = (g, size = '') => `<span class="kc ${size}">${esc(g)}</span>`
const bindingChips = (b, size = 'sm') => b.keys.length === 2
  ? `${kc(glyph(b.keys[0]), size)}<span class="plus">+</span>${kc(glyph(b.keys[1]), size)}`
  : [...sortMods(b.mods).map((m) => GLYPHS[m]), glyph(b.keys[0])].map((g) => kc(g, size)).join('')

// ---------- Keyboard ----------
function context() {
  const layers = model.layers(), entries = model.entries()
  const layerKey = [...held].reverse().find((c) => !isModifierKey(c) && layers.has(c)) ?? null
  const current = mode === 'configure' ? currentFor(toBinding(draft.keys), layers, entries) : null
  return { entries, layers, layerKey, current, heldMods: sortMods([...held].filter(isModifierKey).map(modName)) }
}
// What a binding does today, yours or from a Karabiner rule, so Mapping can show what you'd replace.
function currentFor(b, layers, entries) {
  if (!b) return null
  const hit = b.keys.length === 2 && layers.get(b.keys[0])?.get(b.keys[1])
  if (hit) return { action: hit.action, rule: hit.studio ? null : hit.rule }
  const e = entries.find((x) => x.id === model.bindingId(b))
  return e ? { action: e.action, hold: e.hold, rule: null } : null
}
function look(code, c) {
  const cls = held.has(code) ? ['down'] : [], out = { cls, ov: null, badge: null, theirs: false, title: '' }
  if (mode === 'configure') {
    if (stage === 'binding') {
      // Show what's already mapped while you pick: press A and A's layer appears, so you can choose a free key.
      const i = draft.keys.indexOf(code)
      if (i >= 0) { cls.push('bind'); if (draft.keys.length > 1) out.badge = i + 1; return out }
      const first = draft.keys.find((k) => !isModifierKey(k)), mods = sortMods(draft.keys.filter(isModifierKey).map(modName))
      const hit = first ? c.layers.get(first)?.get(code)
        : mods.length ? c.entries.find((x) => x.binding.keys.length === 1 && x.binding.keys[0] === code && same(sortMods(x.binding.mods), mods)) : null
      if (hit) { cls.push('hit'); out.ov = view(hit.action).cap; out.theirs = hit.studio === false; out.title = view(hit.action).short + (hit.rule && !hit.studio ? ` · ${hit.rule}` : '') }
      else if (!draft.keys.length) {
        if (c.entries.some((x) => x.binding.keys.length === 1 && x.binding.keys[0] === code && !x.binding.mods.length)) cls.push('mapped')
        if (c.layers.has(code)) cls.push('layer')
      }
    } else {
      const a = draft.action
      if (draft.keys.includes(code)) cls.push('bind') // the binding stays lit while you choose what it does
      if (a.kind === 'keys' && (a.to === code || (code.startsWith('left_') && isModifierKey(code) && a.toMods.includes(modName(code))))) cls.push('target')
      else if (!complete(a) && c.current?.action.kind === 'keys' && c.current.action.to === code) cls.push('current')
    }
    return out
  }
  if (c.layerKey) {
    const hit = c.layers.get(c.layerKey).get(code)
    if (code === c.layerKey) cls.push('held')
    else if (hit) { cls.push('hit'); out.ov = view(hit.action).cap; out.theirs = !hit.studio; out.title = `${view(hit.action).short}${hit.studio ? '' : ` · ${hit.rule}`}` }
    else cls.push('dim')
    return out
  }
  if (c.heldMods.length) {
    const e = c.entries.find((x) => x.binding.keys.length === 1 && x.binding.keys[0] === code && same(sortMods(x.binding.mods), c.heldMods))
    if (e) { cls.push('hit'); out.ov = view(e.action).cap }
    return out
  }
  const single = c.entries.find((x) => x.binding.keys.length === 1 && x.binding.keys[0] === code && !x.binding.mods.length)
  if (single) { cls.push('mapped'); out.title = view(single.action).short }
  if (c.layers.has(code)) cls.push('layer')
  return out
}
function keyHTML(key, c, extraStyle = '') {
  if (key.touchid) return `<button class="key short touchid" style="--w:${key.w};--h:.62" disabled aria-label="Touch ID"></button>`
  const parts = []
  if (key.c) parts.push(`<span class="c">${esc(key.c)}</span>`)
  if (key.pair) parts.push(`<span class="pair"><span>${esc(key.pair[0])}</span><span>${esc(key.pair[1])}</span></span>`)
  for (const p of ['tl', 'tr', 'bl', 'br', 'bc']) if (key[p]) parts.push(`<span class="${p} ${key[p].length === 1 ? 'sym' : ''}">${esc(key[p])}</span>`)
  if (key.tcIcon) parts.push(`<span class="tc">${icon(key.tcIcon)}</span>`)
  if (key.blIcon) parts.push(`<span class="bl">${icon(key.blIcon)}</span>`)
  const L = look(key.code, c)
  const cls = ['key', key.short && 'short', ...L.cls].filter(Boolean).join(' ')
  const label = keyName(key.code) + (L.title ? ` → ${L.title}` : '')
  return `<button class="${cls}" style="${extraStyle}--w:${key.w}${key.short ? ';--h:.62' : ''}" data-code="${key.code}" aria-label="${esc(label)}"${L.title ? ` title="${esc(label)}"` : ''}>`
    + `<span class="legend">${parts.join('')}</span>${L.ov ? `<span class="ov ${L.theirs ? 'theirs' : ''}">${L.ov}</span>` : ''}${L.badge ? `<span class="badge">${L.badge}</span>` : ''}</button>`
}
function renderKeyboard() {
  const c = context()
  const arrow = (code, g, area) => keyHTML({ code, w: 1, c: g }, c, `grid-area:${area};`)
  $('kb').innerHTML = LAYOUT.map((row) => `<div class="row">${row.map((key) => key.arrows
    ? `<div class="arrows">${arrow('left_arrow', '◀', '2/1')}${arrow('up_arrow', '▲', '1/2')}${arrow('down_arrow', '▼', '2/2')}${arrow('right_arrow', '▶', '2/3')}</div>`
    : keyHTML(key, c)).join('')}</div>`).join('')

  // Frame: invisible in Test; the coloured stage band in Configure.
  $('frame').className = `frame ${mode === 'configure' ? stage : ''}`
  // The stage name on the band; the mapping itself is spelled out under the keyboard (renderRecipe).
  $('frame-label').textContent = mode !== 'configure' ? '' : stage === 'binding' ? 'Binding' : draft.dual ? `Mapping · ${draft.slot === 'tap' ? 'Tap' : 'Hold'}` : 'Mapping'
  renderRecipe()

  const hint = $('stage-hint')
  if (mode === 'configure') {
    const b = toBinding(draft.keys), p = stage === 'mapping' && pair()
    hint.textContent = stage === 'binding'
      ? (draft.keys.length ? 'Keys in use show what they do now. Click more keys, or Set mapping' : 'Press the keys you’ll type: one key, or two together like A + F')
      : p && !hasChoice() && draft.slot === 'hold' ? 'Press what holding it should do, or Save to keep only the tap'
      : p ? `Save to make ${model.bindingLabel(b)} → ${view(p.tap).short}${p.hold ? ` · hold ${view(p.hold).short}` : ''}`
      : draft.slot === 'hold' ? 'Press what holding it should do. A modifier like ⌃ stays held, so ⌃-shortcuts work'
      : draft.dual ? 'Press what a tap should do. Leave it empty to keep the key’s own tap'
      : draft.editing ? 'Press a new mapping, or More actions for apps, media and commands. Save with none to remove it'
      : `Press what ${model.bindingLabel(b)} should do, or More actions for apps, media and commands`
    if (paused === false) hint.textContent = 'Couldn’t pause Karabiner. Click keys instead of pressing them'
  } else {
    const n = c.layerKey && c.layers.get(c.layerKey).size
    hint.textContent = c.layerKey ? `${keyName(c.layerKey)} layer · ${n} ${n === 1 ? 'key' : 'keys'} · press ${keyName(c.layerKey)} together with one of them`
      : 'Hold a key with a dot, on your keyboard or with the mouse, to see its layer'
    renderLayerList(c)
  }
  renderActions()
}

// Colour key: each swatch is a tiny keycap drawn the way that state looks on the keyboard.
const KEY_TEST = [['dot', 'Has a layer'], ['yours', 'Your mappings'], ['theirs', 'Karabiner rules']]
const KEY_BINDING = [['bind', 'Keys you press'], ...KEY_TEST]
const KEY_MAPPING = [['bind', 'Keys you press'], ['target', 'What it does'], ['current', 'Mapped now']]
function renderStage() {
  const items = mode !== 'configure' ? KEY_TEST : stage === 'binding' ? KEY_BINDING : KEY_MAPPING
  $('colour-key').innerHTML = items.map(([k, t]) => `<span><i class="sk ${k}"></i>${t}</span>`).join('')
}

// One row of buttons under the keyboard. Configure makes one mapping, then Save or Cancel ends it:
//   Test:    [Mappings n]  Configure
//   Binding: Clear  Set mapping                 | Cancel
//   Mapping: ‹  + (until something is chosen) or Clear mapping | Cancel  Save
// + raises the sheet with Keys / App / Media / Command.
const modOnly = (a) => a.kind === 'keys' && !a.to && a.toMods?.length
// Has the slot being set (Tap, or Hold) got something chosen? Then + steps aside for Clear mapping.
const hasChoice = () => modOnly(draft.action) || complete(draft.action)
const solid = (a) => { if (!a || !modOnly(a)) return a; const [m, ...rest] = sortMods(a.toMods); return { kind: 'keys', to: 'left_' + m, toMods: rest } }
const canHold = (b) => b && b.keys.length === 1 && !b.mods.length
// What would be saved: { tap, hold }. A Tap left empty keeps the key's own job (hold Space for ⌃, tap types a space).
function pair() {
  const b = toBinding(draft.keys)
  if (!b) return null
  let tap = solid(draft.slot === 'tap' ? draft.action : draft.alt), hold = solid(draft.slot === 'hold' ? draft.action : draft.alt)
  if (!draft.dual || !canHold(b) || !hold || !complete(hold)) hold = null
  if (hold && !(tap && complete(tap))) tap = { kind: 'keys', to: b.keys[0], toMods: [] }
  return tap && complete(tap) ? { tap, hold } : null
}
function switchSlot(s) {
  if (s !== draft.slot) {
    ;[draft.action, draft.alt] = [draft.alt ?? blankDraft().action, solid(draft.action)]
    draft.slot = s; draft.tab = tabOf(draft.action)
  }
  if (s === 'hold') draft.dual = true
  render()
}
function dropHold() {
  if (draft.slot === 'hold') draft.action = draft.alt ?? blankDraft().action
  Object.assign(draft, { alt: null, dual: false, slot: 'tap', tab: tabOf(draft.action) })
  render()
}
function renderActions() {
  const n = model.entries().length
  const list = (label) => `<button class="btn" data-drawer title="Your mappings: click one to edit it" aria-label="Your mappings (${n})">${icon('sidebar')}${label}${n ? `<span class="count">${n}</span>` : ''}</button>`
  const div = '<span class="divider"></span>'
  const cancel = `${div}<button class="btn quiet" data-cancel title="Discard this mapping and switch Karabiner back on">Cancel</button>`
  let html
  if (mode !== 'configure') html = `${list('Mappings')}<button class="btn btn-bind" data-configure title="Add or edit a mapping. Karabiner pauses while you do">Configure</button>`
  else if (stage === 'binding') {
    html = `<button class="btn quiet" data-clear ${draft.keys.length ? '' : 'disabled'}>Clear</button>
      <button class="btn btn-primary" data-next ${toBinding(draft.keys) ? '' : 'disabled'} title="Choose what these keys do">Set mapping</button>${cancel}`
  } else {
    // Save is ready once there's something to save, or when an existing mapping was cleared (Save removes it).
    const p = pair(), removing = !p && draft.editing && !hasChoice() && !draft.dual
    const has = hasChoice() || (p && draft.dual)
    html = `<button class="btn icon-btn" data-back title="Back: choose different keys" aria-label="Back">${icon('back')}</button>
      ${has ? `<button class="btn btn-target" data-tab="${draft.tab}" title="Edit what it does">${icon(TABS.find((t) => t[0] === draft.tab)?.[2] ?? 'plus')}Edit</button><button class="btn quiet" data-unmap title="Clear what it does and choose again">Clear mapping</button>`
        : `<button class="btn btn-target" data-tab="${draft.tab}" title="Open an app, media keys, type text, run a command, or common shortcuts">${icon('plus')}More actions</button>`}${cancel}
      <button class="btn btn-target" data-save ${p || removing ? '' : 'disabled'} title="${removing ? 'Remove this mapping' : 'Save this mapping and switch Karabiner back on'}">Save</button>`
  }
  // Rebuild only on change: replacing a button between mouse-down and mouse-up cancels the click.
  if (html !== renderActions.last) { renderActions.last = html; $('stage-actions').innerHTML = html }
}

// Configure: the mapping being made, spelled out above the keyboard: keys you press → what it does.
function renderRecipe() {
  const el = $('recipe')
  if (mode !== 'configure') { el.innerHTML = ''; return }
  const b = toBinding(draft.keys)
  const keys = b ? bindingChips(b, 'bind')
    : draft.keys.length ? draft.keys.map((k) => kc(glyph(k), 'bind')).join('')
    : '<span class="kc empty bind">?</span>'
  const chip = (a, cls, editable = false) => {
    a = solid(a)
    if (!a || !complete(a)) return '<span class="kc empty target">?</span>'
    const editAttr = editable ? ` data-tab="${tabOf(a)}" role="button" tabindex="0" title="Click to edit"` : ''
    if (a.kind === 'keys') {
      const inner = [...sortMods(a.toMods ?? []).map((m) => GLYPHS[m]), glyph(a.to)].map((g) => kc(g, cls)).join('')
      return editable ? `<span class="recipe-edit" ${editAttr}>${inner}</span>` : inner
    }
    const v = view(a); return `<span class="pill ${cls}${editable ? ' recipe-edit' : ''}"${editAttr}>${a.kind === 'app' ? appIcon(a.app) : v.glyph}${esc(v.short)}</span>`
  }
  let what
  if (stage === 'mapping' && canHold(b)) {
    // Two clickable slots: Tap and Hold. The selected one is what the next key press or choice sets.
    const tap = draft.slot === 'tap' ? draft.action : draft.alt, hold = draft.slot === 'hold' ? draft.action : draft.alt
    const done = (a) => a && complete(solid(a))
    const slot = (s, inner, tip) => `<span class="slot ${draft.slot === s ? 'on' : ''}" data-slot="${s}" role="button" tabindex="0" title="${tip}"><span class="tag">${s === 'tap' ? 'Tap' : 'Hold'}</span>${inner}</span>`
    what = slot('tap', done(tap) ? chip(tap, 'target') : draft.dual ? kc(glyph(b.keys[0]), 'current') : chip(null), 'What a tap does')
      + slot('hold', done(hold) ? chip(hold, 'target') + '<button class="x" data-nohold title="No hold action" aria-label="Remove hold">×</button>'
        : `<span class="kc empty target">${draft.slot === 'hold' ? '?' : '+'}</span>`, 'What holding it does, e.g. hold Caps Lock for ⌃')
  } else {
    const c = context(), now = !complete(solid(draft.action)) && c.current
    what = now ? chip(c.current.action, 'current') + (c.current.hold ? `<span class="dot">·</span><span class="tag">hold</span>${chip(c.current.hold, 'current')}` : '') + '<span class="tag">mapped now</span>'
      : chip(draft.action, 'target', true)
  }
  const html = `<span class="side">${keys}</span><span class="arrow">→</span><span class="side">${what}</span>`
  if (html !== renderRecipe.last) { renderRecipe.last = html; el.innerHTML = html } // see renderActions
}

// Test: while a layer key is held, spell out the layer in keyboard order, since symbols alone are hard to read.
const KEY_ORDER = LAYOUT.flatMap((row) => row.flatMap((k) => k.arrows ? ['up_arrow', 'left_arrow', 'down_arrow', 'right_arrow'] : [k.code]))
function renderLayerList(c) {
  if (mode !== 'test') return
  if (!c.layerKey) { $('panel').innerHTML = ''; return }
  const rows = [...c.layers.get(c.layerKey)].sort(([a], [b]) => KEY_ORDER.indexOf(a) - KEY_ORDER.indexOf(b))
  $('panel').innerHTML = `<div class="layer-list">${rows.map(([code, hit]) =>
    `<div class="layer-row" title="${esc(hit.studio ? 'Your mapping' : hit.rule)}">${kc(glyph(code), 'sm')}<span class="arrow">→</span>
      <span class="what"><i class="sw ${hit.studio ? '' : 'theirs'}"></i>${esc(view(hit.action).short)}</span></div>`).join('')}</div>`
}

// ---------- Panel under the keyboard ----------
const TEXT_MODS = [['ctrl', '⌃', 'Ctrl'], ['opt', '⌥', 'Opt'], ['shift', '⇧', 'Shift'], ['cmd', '⌘', 'Cmd']]
const TEXT_KEYS = [
  ['tab', '⇥ Tab'], ['enter', '↩ Return'], ['esc', '⎋ Esc'], ['space', '␣ Space'],
  ['backspace', '⌫'], ['delete', '⌦'], ['left', '←'], ['up', '↑'], ['down', '↓'], ['right', '→'],
]
const CODE_TO_TOKEN = {
  return_or_enter: 'enter', delete_or_backspace: 'backspace', delete_forward: 'delete',
  escape: 'esc', spacebar: 'space', up_arrow: 'up', down_arrow: 'down', left_arrow: 'left', right_arrow: 'right',
  hyphen: '-', equal_sign: '=', open_bracket: '[', close_bracket: ']', backslash: '\\',
  semicolon: ';', quote: "'", comma: ',', period: '.', slash: '/', grave_accent_and_tilde: '`',
}
function insertTextToken(keyLabel, mods = [...textMods]) {
  const ta = $('text-snippet')
  const val = ta ? ta.value : (draft.action.kind === 'text' ? draft.action.text ?? '' : '')
  const start = ta ? ta.selectionStart : val.length
  const end = ta ? ta.selectionEnd : start
  const ordered = ['ctrl', 'opt', 'shift', 'cmd'].filter((m) => mods.includes(m))
  const token = `{${ordered.length ? ordered.join('+') + '+' : ''}${keyLabel}}`
  const next = val.slice(0, start) + token + val.slice(end)
  draft.action = { kind: 'text', text: next, mode: draft.action.kind === 'text' ? (draft.action.mode ?? 'type') : 'type' }
  textMods.clear()
  renderPanel()
  const el = $('text-snippet')
  if (el) { const pos = start + token.length; el.focus(); el.setSelectionRange(pos, pos) }
  renderRecipe(); renderActions()
}

function renderPanel() {
  if (mode === 'test') return renderLayerList(context())
  const status = paused === true ? '<span class="status"><i></i>Karabiner paused</span>'
    : paused === false ? '<span class="status warn"><i></i>Couldn’t pause Karabiner. Click keys instead of pressing them</span>'
    : '<span class="status"><i></i>Pausing Karabiner…</span>'

  if (stage === 'binding') { $('panel').innerHTML = ''; return } // Binding's buttons sit under the keyboard

  const a = draft.action
  const pressed = (on) => `aria-pressed="${!!on}"`

  let pane = ''
  if (draft.tab === 'keys') {
    pane = `<p class="pane-label">Common shortcuts</p>
      <div class="chips">${PRESETS.map(([label, mods, key], i) =>
        `<button class="chip" data-preset="${i}" ${pressed(a.kind === 'keys' && a.to === key && same(sortMods(a.toMods), sortMods(mods)))}>${esc(label)} <kbd>${esc(combo(mods, key))}</kbd></button>`).join('')}</div>
      ${modOnly(a) ? `<p class="pane-hint" style="margin-top:14px"><button class="btn btn-primary" data-done>Use ${esc(sortMods(a.toMods).map((m) => GLYPHS[m]).join(''))} on its own</button></p>` : ''}`
  } else if (draft.tab === 'app') {
    const list = state.apps.filter((n) => n.toLowerCase().includes(appFilter.toLowerCase()))
    pane = `<input class="field search" id="app-search" type="search" placeholder="Search apps" value="${esc(appFilter)}" autocomplete="off">
      <div class="app-grid">${list.map((n) => `<button class="app-tile" data-app="${esc(n)}" ${pressed(a.app === n)}>${appIcon(n)}<span>${esc(n)}</span></button>`).join('') || '<p class="pane-hint">No apps match</p>'}</div>`
  } else if (draft.tab === 'media') {
    pane = `<div class="media-grid">${MEDIA.map((m) => `<button class="media-key" data-media="${esc(m.label)}" ${pressed(a.media === m.label)}>${icon(m.icon)}<span>${esc(m.label)}</span></button>`).join('')}</div>`
  } else if (draft.tab === 'text') {
    const tMode = a.kind === 'text' ? (a.mode ?? 'type') : 'type'
    pane = `<div class="text-toolbar">
        <div class="text-mod-bar" role="group" aria-label="Modifiers for next key">
          ${TEXT_MODS.map(([id, g, lbl]) => `<button class="chip mod-chip" type="button" data-text-mod="${id}" ${pressed(textMods.has(id))} title="Toggle ${lbl} for the next key you click or press">${g} ${lbl}</button>`).join('')}
        </div>
        <div class="text-key-bar" role="group" aria-label="Insert special key">
          ${TEXT_KEYS.map(([id, lbl]) => `<button class="chip key-chip" type="button" data-insert-key="${id}">${esc(lbl)}</button>`).join('')}
        </div>
      </div>
      <textarea class="field text-area" id="text-snippet" rows="3" placeholder="Type text, toggle ⌘/⌥/⌃/⇧ and press a key, or write {cmd+v}, {opt+tab}, {enter}...">${esc(a.kind === 'text' ? a.text ?? '' : '')}</textarea>
      <div class="text-controls">
        <div class="text-modes" role="group" aria-label="Insert method">
          <button class="chip" type="button" data-text-mode="type" ${pressed(tMode === 'type')} title="Emits a native Karabiner key_code sequence for every character and chord">Mimic keypresses</button>
          <button class="chip" type="button" data-text-mode="paste" ${pressed(tMode === 'paste')} title="Copies to clipboard and pastes with ⌘V (supports emojis/non-ASCII)">Paste (instant)</button>
        </div>
        <button class="btn btn-primary" type="button" data-add-text>Done</button>
      </div>`
  } else {
    pane = `<div class="chips">${COMMANDS.map(([label, cmd], i) => `<button class="chip" data-command="${i}" ${pressed(a.shell === cmd)}>${esc(label)}</button>`).join('')}</div>
      <div class="command"><input class="field mono" id="shell" placeholder="Any shell command, e.g. open -a Notes" spellcheck="false" value="${esc(a.kind === 'shell' ? a.shell ?? '' : '')}">
      <button class="btn btn-primary" data-add-shell>Add</button></div>`
  }

  // Mapping lives in a bottom sheet of one fixed height. Its frame stays in place between renders, so
  // the tab pill slides and the sheet raises and lowers smoothly; only the pane's contents change.
  const panel = $('panel')
  if (!panel.querySelector('.sheet-head')) {
    panel.innerHTML = `<button class="sheet-grab" data-sheet aria-label="Raise or lower the options"></button>
      <div class="sheet-head"><span class="sheet-status"></span>
        <div class="segmented" role="group" aria-label="What it does">${TABS.map(([v, t, ic]) => `<button data-tab="${v}">${icon(ic)}${t}</button>`).join('')}</div>
        <div class="head-end"></div></div>
      <div class="sheet-body"><div class="pane"></div></div>`
    paneTab = null
  }
  panel.querySelector('.sheet-status').innerHTML = status
  panel.querySelector('.head-end').innerHTML = '<button class="btn" data-sheet>Close</button>'
  const seg = panel.querySelector('.segmented')
  seg.style.setProperty('--i', TABS.findIndex(([v]) => v === draft.tab))
  for (const b of seg.children) b.setAttribute('aria-pressed', b.dataset.tab === draft.tab)
  let paneEl = panel.querySelector('.pane')
  if (paneTab !== draft.tab) { // a new tab fades in; other updates just refresh the contents
    const fresh = document.createElement('div')
    fresh.className = paneTab ? 'pane swap' : 'pane'
    paneEl.replaceWith(fresh); paneEl = fresh; paneTab = draft.tab
  }
  paneEl.innerHTML = pane
  const search = $('app-search')
  if (search && focusSearch) { search.focus(); search.setSelectionRange(99, 99); focusSearch = false }
  const ta = $('text-snippet')
  if (ta && focusText) { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); focusText = false }
  const sh = $('shell')
  if (sh && focusShell) { sh.focus(); sh.setSelectionRange(sh.value.length, sh.value.length); focusShell = false }
}

// ---------- Side panel ----------
function renderDrawer() {
  const list = model.entries()
  $('list').innerHTML = list.length ? list.map((e) => {
    const v = view(e.action), h = e.hold && view(e.hold)
    return `<div class="row-map ${draft.editing === e.id ? 'current' : ''}" role="button" tabindex="0" data-edit="${e.id}" title="Edit">
      <span class="from">${bindingChips(e.binding)}</span><span class="arrow">→</span>
      <span class="to"><span class="glyph">${v.glyph}</span><span>${esc(v.short)}</span>${h ? `<span class="hold" title="When held">hold</span><span class="glyph">${h.glyph}</span><span>${esc(h.short)}</span>` : ''}</span>
      <button class="remove" data-remove="${e.id}" title="Remove" aria-label="Remove ${esc(model.bindingLabel(e.binding))}">−</button></div>`
  }).join('') : `<div class="list-empty">No mappings yet.<br>Turn on <b>Configure</b> to add one.</div>`
  $('drawer').querySelector('.drawer-head strong').textContent = appScope ? `Mappings in ${appScope.name}` : 'Mappings for all apps'
  const others = model.rules().map((r, i) => ({ r, i })).filter(({ r }) => !r.description?.startsWith(model.TAG))
  $('adv-summary').textContent = `Advanced rules (${others.length})`
  $('others').innerHTML = others.map(({ r, i }) => `<li class="adv-item"><button type="button" class="adv-btn" data-edit-json="${i}"><span>${esc(r.description || 'Untitled rule')}</span><span class="adv-edit">Edit JSON</span></button></li>`).join('') || '<li>None</li>'
}

let jsonEditIndex = null
const JSON_TEMPLATE = {
  description: 'Custom rule',
  manipulators: [
    {
      type: 'basic',
      from: { key_code: 'f3' },
      to: [{ shell_command: "printf '%s' 'Hello!' | pbcopy && osascript -e 'tell application \"System Events\" to keystroke \"v\" using command down'" }],
    },
  ],
}
function openJsonModal(index = null) {
  jsonEditIndex = index
  const rule = index === null ? JSON_TEMPLATE : model.rules()[index]
  if (!rule) return
  $('json-title').textContent = index === null ? 'New JSON rule' : `Edit: ${rule.description || 'Untitled rule'}`
  $('json-editor').value = JSON.stringify(rule, null, 2)
  $('json-error').hidden = true
  $('json-delete').hidden = index === null
  $('json-modal').hidden = false
  $('json-editor').focus()
}
function closeJsonModal() {
  $('json-modal').hidden = true
  jsonEditIndex = null
}
// ---------- App row (toolbar, top right): All apps, each app with its own mappings, + to add one ----------
function renderAppBar() {
  const apps = [...new Map([...model.appsInUse(), ...pickedApps].map((a) => [a.name, a])).values()]
  const on = (a) => (appScope?.name ?? null) === (a?.name ?? null)
  $('app-bar').innerHTML = `<button class="app-chip ${on(null) ? 'on' : ''}" data-scope-app="" title="All apps" aria-label="All apps" aria-pressed="${on(null)}">${icon('grid')}</button>
    ${apps.map((a) => `<button class="app-chip ${on(a) ? 'on' : ''}" data-scope-app="${esc(a.name)}" title="Only in ${esc(a.name)}" aria-pressed="${on(a)}">${appIcon(a.name)}</button>`).join('')}
    <button class="app-chip add" data-add-app title="Add mappings for one app" aria-label="Add an app">${icon('plus')}</button>`
  if (appScope && !apps.some(on)) pickedApps.push(appScope)
}
function renderAppPop() {
  const f = $('pop-search').value.toLowerCase()
  $('pop-grid').innerHTML = state.apps.filter((n) => n.toLowerCase().includes(f)).map((n) =>
    `<button class="app-tile" data-pick-app="${esc(n)}">${appIcon(n)}<span>${esc(n)}</span></button>`).join('') || '<p class="pane-hint">No apps match</p>'
}
function setAppPop(open) {
  $('app-pop').hidden = !open
  if (open) { $('pop-search').value = ''; renderAppPop(); $('pop-search').focus() }
}
async function scopeTo(a) {
  appScope = a
  draft = blankDraft(); stage = 'binding'; cap = null; held.clear()
  render()
  toast(a ? `Mappings for ${a.name} only. They win over All apps there` : 'Mappings for all apps')
}
async function pickApp(name) {
  setAppPop(false)
  try {
    const { id } = await api('GET', `/api/bundle?name=${encodeURIComponent(name)}`)
    if (!pickedApps.some((a) => a.name === name)) pickedApps.push({ name, id })
    scopeTo({ name, id })
  } catch { toast(`Couldn’t read ${name}’s app id`) }
}

function setDrawer(open) {
  drawerOpen = open
  $('drawer').classList.toggle('open', open)
  $('scrim').classList.toggle('open', open)
}

function render() {
  model.use(profile, scope(), appScope)
  renderAppBar()
  const sheet = mode === 'configure' && stage === 'mapping'
  if (!sheet) sheetOpen = false // the sheet only rises from More (or a tab)
  $('panel').className = !sheet ? 'panel' : sheetOpen ? 'panel sheet open' : 'panel sheet-hidden'
  document.body.dataset.mode = sheet ? 'mapping' : mode
  $('profile').disabled = mode === 'configure'
  $('profile').parentElement.title = mode === 'configure' ? 'Save or Cancel first to switch profiles' : 'The Karabiner profile you are editing'
  renderKeyboard(); renderStage(); renderPanel(); renderDrawer()
  postToolbarControls()
}
// The app window drags by the toolbar's empty space; it needs to know where the controls are.
function postToolbarControls() {
  if (!IN_APP || !window.webkit?.messageHandlers?.toolbar) return
  const rects = [...document.querySelectorAll('.toolbar button:not([hidden]), .toolbar label')].map((el) => {
    const r = el.getBoundingClientRect(); return [r.x, r.y, r.width, r.height]
  })
  window.webkit.messageHandlers.toolbar.postMessage(rects)
}
window.addEventListener('resize', postToolbarControls)

// ---------- Configure flow ----------
function resetDraft() { draft = blankDraft(); stage = 'binding'; cap = null; appFilter = ''; textMods.clear(); render() }
function goMapping() {
  const b = toBinding(draft.keys)
  if (!b) return
  draft.keys = bindingKeys(b)
  const existing = model.entries().find((e) => e.id === model.bindingId(b))
  if (existing && !draft.editing) Object.assign(draft, fromEntry(existing))
  stage = 'mapping'
  textMods.clear()
  if (existing && draft.tab !== 'keys') {
    sheetOpen = true
    focusSearch = draft.tab === 'app'
    focusText = draft.tab === 'text'
    focusShell = draft.tab === 'shell'
  }
  render()
}
// Something was chosen: show it and wait for Save. With Hold on, choosing the Tap moves on to the Hold.
function chosen() {
  sheetOpen = false
  if (draft.dual && draft.slot === 'tap' && complete(solid(draft.action)) && !(draft.alt && complete(solid(draft.alt)))) return switchSlot('hold')
  render()
}
function clearMapping() {
  const { action, tab, dual, slot, alt } = blankDraft()
  Object.assign(draft, { action, tab, dual, slot, alt })
  textMods.clear()
  render()
}
async function startEdit(id) {
  setDrawer(false)
  if (mode !== 'configure') await setMode('configure')
  const e = model.entries().find((x) => x.id === id)
  if (!e) return
  draft = { ...blankDraft(), keys: bindingKeys(e.binding), ...fromEntry(e) }
  stage = 'mapping'
  textMods.clear()
  sheetOpen = draft.tab !== 'keys'
  focusSearch = draft.tab === 'app'
  focusText = draft.tab === 'text'
  focusShell = draft.tab === 'shell'
  render()
}
function captureDown(code) {
  if (code !== 'caps_lock') held.add(code) // caps lock sends no key-up while it is locked
  cap ??= []
  if (!cap.includes(code)) cap.push(code)
  if (stage === 'binding') draft.keys = [...cap]
  else { draft.tab = 'keys'; draft.action = { ...actionFromKeys(cap) } }
  if (held.size) render(); else finishCapture()
}
function finishCapture() {
  const keys = cap
  cap = null
  if (!keys?.length) return render()
  if (stage === 'binding') { draft.keys = keys; goMapping() } else { draft.action = actionFromKeys(keys); chosen() }
}

// Save (and closing the window) keeps the mapping, or removes an existing one that was cleared;
// Cancel ({ discard }) throws away everything changed since Configure started. Either way Karabiner comes back on.
async function setMode(next, { discard = false } = {}) {
  if (next === mode) return
  held.clear(); cap = null
  if (next === 'configure') {
    mode = 'configure'; paused = null; draft = blankDraft(); stage = 'binding'; undoState = null
    render()
    try { await api('POST', '/api/pause', { paused: true }); paused = true } catch { paused = false }
    render()
  } else {
    const b = toBinding(draft.keys)
    const p = !discard && stage === 'mapping' && pair()
    let done = ''
    if (p) {
      if (draft.editing && draft.editing !== model.bindingId(b)) model.remove(draft.editing)
      model.set(b, p.tap, p.hold); dirty = true
      done = `${model.bindingLabel(b)} → ${view(p.tap).short}${p.hold ? ` · hold ${view(p.hold).short}` : ''} saved. `
    } else if (!discard && stage === 'mapping' && draft.editing && !hasChoice() && !draft.dual) {
      model.remove(draft.editing); dirty = true
      done = `${model.bindingLabel(b)} mapping removed. `
    }
    if (discard) { const s = $('scope').value; pickProfile(profile.name); $('scope').value = s }
    else if (dirty) await save()
    try { await api('POST', '/api/pause', { paused: false }) } catch (e) { toast('Couldn’t resume Karabiner: ' + e.message) }
    mode = 'test'; paused = null; draft = blankDraft(); stage = 'binding'; undoState = null
    render()
    toast(discard ? 'Changes discarded. Karabiner is on.' : `${done || 'Saved. '}Karabiner is on. Try your keys.`)
  }
}

// ---------- Load and save ----------
function pickProfile(name) {
  profile = structuredClone(state.config.profiles.find((p) => p.name === name))
  $('scope').innerHTML = '<option value="all">All keyboards</option>' + deviceOptions().map((d, i) => `<option value="${i}">${esc(d.name)}</option>`).join('')
  dirty = false; undoState = null; draft = blankDraft(); stage = 'binding'
  render()
}
async function load(keep) {
  state = await api('GET', '/api/state')
  const names = state.config.profiles.map((p) => p.name).filter((n) => !PAUSED_PROFILES.includes(n))
  const pick = keep ?? state.pausedFrom ?? state.config.profiles.find((p) => p.selected && !PAUSED_PROFILES.includes(p.name))?.name ?? names[0]
  $('profile').innerHTML = names.map((n) => `<option ${n === pick ? 'selected' : ''}>${esc(n)}</option>`).join('')
    + `<option disabled>──────────</option><option value="${NEW_PROFILE}">New profile…</option>`
  pickProfile(pick)
}
async function save(quiet = false) {
  if (!dirty) return
  try {
    const keepScope = $('scope').value, keepUndo = undoState // reloading must not lose the Undo just offered
    await api('PUT', '/api/state', { profile: profile.name, simple_modifications: profile.simple_modifications ?? [], devices: profile.devices ?? [], rules: model.rules() })
    await load(profile.name)
    $('scope').value = keepScope; undoState = keepUndo
    render()
    if (!quiet) toast('Saved')
  } catch (e) { toast('Couldn’t save: ' + e.message) }
}
function toast(text, withUndo = false) {
  const t = $('toast')
  t.innerHTML = esc(text) + (withUndo ? '<button class="toast-undo" data-undo>Undo <kbd>⌘Z</kbd></button>' : '')
  t.classList.add('show')
  clearTimeout(toast.timer); toast.timer = setTimeout(() => t.classList.remove('show'), withUndo ? 5000 : 2400)
}

// ---------- Undo (the last change since the last save) ----------
function snapshot() { undoState = { profile: structuredClone(profile), dirty } }
function undo() {
  if (!undoState) return
  ;({ profile, dirty } = undoState)
  undoState = null
  draft = blankDraft(); stage = 'binding'; cap = null; held.clear()
  render()
  toast('Undone')
  if (mode !== 'configure' && dirty) void save(true)
}

// ---------- Events ----------
document.addEventListener('click', (e) => {
  const t = e.target.closest('button, [data-edit], [data-slot], [data-tab]')
  if (!t) return
  const d = t.dataset
  if ('undo' in d) return undo()
  if ('scopeApp' in d) { const a = d.scopeApp ? [...model.appsInUse(), ...pickedApps].find((x) => x.name === d.scopeApp) : null; return void scopeTo(a) }
  if ('addApp' in d) return setAppPop($('app-pop').hidden)
  if (d.pickApp) return void pickApp(d.pickApp)
  if (d.remove) {
    e.stopPropagation(); snapshot(); model.remove(d.remove); dirty = true; toast('Mapping removed', true)
    if (draft.editing === d.remove) resetDraft(); else render()
    if (mode !== 'configure') void save(true) // outside Configure there's no Done, so it takes effect now
    return
  }
  if (d.edit) return void startEdit(d.edit)
  if (d.code && mode === 'configure') {
    const code = d.code
    if (stage === 'binding') {
      cap = null
      if (draft.keys.includes(code)) draft.keys = draft.keys.filter((k) => k !== code)
      else {
        draft.keys = [...draft.keys, code]
        const plain = draft.keys.filter((k) => !isModifierKey(k))
        if (plain.length > 2) draft.keys = draft.keys.filter((k) => k !== plain[1])
      }
      return render()
    }
    const a = draft.action.kind === 'keys' ? draft.action : { kind: 'keys', to: null, toMods: [] }
    draft.tab = 'keys'
    if (isModifierKey(code)) { const m = modName(code); draft.action = { ...a, toMods: a.toMods.includes(m) ? a.toMods.filter((x) => x !== m) : [...a.toMods, m] }; return render() }
    draft.action = { kind: 'keys', to: code, toMods: a.toMods }
    return chosen()
  }
  if ('configure' in d) return void setMode(mode === 'configure' ? 'test' : 'configure')
  if ('save' in d) return void setMode('test')
  if ('cancel' in d) return void setMode('test', { discard: true })
  if ('drawer' in d) return setDrawer(!drawerOpen)
  if ('next' in d) return goMapping()
  if ('unmap' in d) return clearMapping()
  if ('back' in d) { clearMapping(); stage = 'binding'; return render() }
  if (d.slot) return switchSlot(d.slot)
  if ('nohold' in d) return dropHold()
  if ('clear' in d) return resetDraft()
  if ('done' in d) { const [m, ...rest] = sortMods(draft.action.toMods); draft.action = { kind: 'keys', to: 'left_' + m, toMods: rest }; return chosen() }
  if ('sheet' in d) { sheetOpen = !sheetOpen; return render() }
  if (d.tab) {
    if (d.tab !== draft.tab) { draft.tab = d.tab; draft.action = d.tab === 'keys' ? blankDraft().action : { kind: d.tab }; textMods.clear() }
    sheetOpen = true; focusSearch = d.tab === 'app'; focusText = d.tab === 'text'; focusShell = d.tab === 'shell'
    return render()
  }
  if (d.preset) { const [, mods, key] = PRESETS[d.preset]; draft.action = { kind: 'keys', to: key, toMods: mods }; return chosen() }
  if (d.app) { draft.action = { kind: 'app', app: d.app }; return chosen() }
  if (d.media) { draft.action = { kind: 'media', media: d.media }; return chosen() }
  if (d.command) { draft.action = { kind: 'shell', shell: COMMANDS[d.command][1] }; return chosen() }
  if ('addShell' in d) { const s = $('shell').value.trim(); if (!s) return toast('Type a command first'); draft.action = { kind: 'shell', shell: s }; return chosen() }
  if (d.textMod) {
    const ta = $('text-snippet')
    const start = ta?.selectionStart ?? 0, end = ta?.selectionEnd ?? 0
    if (ta) draft.action = { kind: 'text', text: ta.value, mode: draft.action.kind === 'text' ? (draft.action.mode ?? 'type') : 'type' }
    if (textMods.has(d.textMod)) textMods.delete(d.textMod); else textMods.add(d.textMod)
    renderPanel()
    const el = $('text-snippet')
    if (el) { el.focus(); el.setSelectionRange(start, end) }
    return
  }
  if (d.insertKey) return insertTextToken(d.insertKey)
  if (d.textMode) {
    const ta = $('text-snippet')
    const start = ta?.selectionStart ?? 0, end = ta?.selectionEnd ?? 0
    const cur = ta?.value ?? (draft.action.kind === 'text' ? draft.action.text ?? '' : '')
    draft.action = { kind: 'text', text: cur, mode: d.textMode }
    renderPanel(); renderRecipe(); renderActions()
    const el = $('text-snippet')
    if (el) { el.focus(); el.setSelectionRange(start, end) }
    return
  }
  if ('addText' in d) {
    const txt = $('text-snippet')?.value ?? ''
    if (!txt) return toast('Type a sentence or snippet first')
    const tMode = draft.action.kind === 'text' ? (draft.action.mode ?? 'type') : 'type'
    draft.action = { kind: 'text', text: txt, mode: tMode }
    return chosen()
  }
  if ('newJson' in d) return openJsonModal(null)
  if ('editJson' in d) return openJsonModal(Number(d.editJson))
  if ('jsonClose' in d) return closeJsonModal()
  if ('jsonDelete' in d) {
    if (jsonEditIndex === null) return closeJsonModal()
    snapshot(); model.rules().splice(jsonEditIndex, 1); dirty = true
    closeJsonModal(); render(); toast('Rule deleted', true)
    if (mode !== 'configure') void save(true)
    return
  }
})
document.addEventListener('dblclick', (e) => {
  const k = e.target.closest('.key[data-code]')
  if (!k || mode !== 'configure' || stage !== 'binding') return
  if (!draft.keys.includes(k.dataset.code)) draft.keys = [k.dataset.code]
  goMapping()
})
document.addEventListener('input', (e) => {
  if (e.target.id === 'app-search') { appFilter = e.target.value; focusSearch = true; renderPanel() }
  if (e.target.id === 'pop-search') renderAppPop()
  if (e.target.id === 'text-snippet') {
    draft.action = { kind: 'text', text: e.target.value, mode: draft.action.kind === 'text' ? (draft.action.mode ?? 'type') : 'type' }
    renderRecipe(); renderActions()
  }
  if (e.target.id === 'shell') {
    draft.action = { kind: 'shell', shell: e.target.value }
    renderRecipe(); renderActions()
  }
})
document.addEventListener('keydown', (e) => {
  if (e.target.id === 'text-snippet') {
    if (e.key === 'Tab' && !e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault(); e.stopPropagation()
      const mods = e.shiftKey ? [...new Set([...textMods, 'shift'])] : [...textMods]
      return insertTextToken('tab', mods)
    }
    if (textMods.size > 0) {
      const code = toKeyCode(e.code)
      if (code && !isModifierKey(code)) {
        e.preventDefault(); e.stopPropagation()
        const mods = [...new Set([
          ...textMods,
          ...(e.ctrlKey ? ['ctrl'] : []),
          ...(e.altKey ? ['opt'] : []),
          ...(e.shiftKey ? ['shift'] : []),
          ...(e.metaKey ? ['cmd'] : []),
        ])]
        return insertTextToken(CODE_TO_TOKEN[code] ?? code, mods)
      }
    }
  }
  if (e.target.id === 'shell' && e.key === 'Enter') { e.preventDefault(); $('shell').nextElementSibling.click() }
  if (e.target.id === 'pop-search' && e.key === 'Escape') setAppPop(false)
  if (e.target.id === 'pop-search' && e.key === 'Enter') $('pop-grid').querySelector('[data-pick-app]')?.click()
  if (!$('json-modal').hidden && e.key === 'Escape') { e.preventDefault(); closeJsonModal() }
}, true)
document.addEventListener('pointerdown', (e) => {
  if (!$('app-pop').hidden && !e.target.closest('#app-pop, [data-add-app]')) setAppPop(false)
  if (e.target === $('json-modal')) closeJsonModal()
})
$('json-form').onsubmit = (e) => {
  e.preventDefault()
  let parsed
  try {
    parsed = JSON.parse($('json-editor').value)
  } catch (err) {
    $('json-error').textContent = 'Invalid JSON: ' + err.message
    $('json-error').hidden = false
    return
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || !Array.isArray(parsed.manipulators)) {
    $('json-error').textContent = 'Rule must be a JSON object with a "manipulators" array.'
    $('json-error').hidden = false
    return
  }
  snapshot()
  if (jsonEditIndex === null) model.rules().push(parsed)
  else model.rules()[jsonEditIndex] = parsed
  dirty = true
  closeJsonModal()
  render()
  toast('JSON rule saved', true)
  if (mode !== 'configure') void save(true)
}

// Mouse (Test): press and hold a key to see its layer.
document.addEventListener('pointerdown', (e) => {
  const k = e.target.closest('.key[data-code]')
  if (!k || mode !== 'test') return
  pointerKey = k.dataset.code; held.add(pointerKey); renderKeyboard()
})
document.addEventListener('pointerup', () => { if (pointerKey) { held.delete(pointerKey); pointerKey = null; renderKeyboard() } })

document.addEventListener('keydown', (e) => {
  const code = toKeyCode(e.code), inField = e.target.closest?.('input, textarea, select')
  if (e.metaKey && !e.shiftKey && e.code === 'KeyZ' && undoState && !inField) { e.preventDefault(); e.stopPropagation(); return undo() }
  if (mode === 'configure') {
    if (inField) return
    e.preventDefault(); e.stopPropagation()
    if (code && !e.repeat) captureDown(code)
    return
  }
  if (e.key === 'Escape' && drawerOpen) return setDrawer(false)
  if (e.metaKey && e.key === 's') { e.preventDefault(); return void save() }
  if (inField || !code || e.repeat || code === 'caps_lock') return
  held.add(code); renderKeyboard()
}, true)
document.addEventListener('keyup', (e) => {
  const code = toKeyCode(e.code)
  if (mode === 'configure' && !e.target.closest?.('input, textarea, select')) e.preventDefault()
  if (!code || code === 'caps_lock') return
  held.delete(code)
  // macOS browsers drop key-ups of keys released while ⌘ is down.
  if (modName(code) === 'command') for (const k of [...held]) if (!isModifierKey(k)) held.delete(k)
  if (mode === 'configure' && cap) { if (!held.size) finishCapture(); else renderKeyboard() } else renderKeyboard()
}, true)
// Leaving the window mid-press (⌘Tab) never delivers the key-up: drop that half-made capture.
window.addEventListener('blur', () => {
  if (cap) { if (stage === 'binding') draft.keys = []; else draft.action = blankDraft().action }
  held.clear(); cap = null
  if (state) render()
})

$('drawer-close').onclick = $('drawer-grab').onclick = $('scrim').onclick = () => setDrawer(false)
// Locked during Configure, and nothing is unsaved outside it. "New profile…" asks for a name instead.
$('profile').onchange = (e) => {
  if (e.target.value !== NEW_PROFILE) return pickProfile(e.target.value)
  e.target.value = profile.name
  $('profile-pop').hidden = false; $('profile-name').value = ''; $('profile-name').focus()
}
$('profile-pop').onsubmit = async (e) => {
  e.preventDefault()
  const name = $('profile-name').value.trim()
  try { await api('POST', '/api/profile', { name }) } catch (err) { return toast(err.message) }
  $('profile-pop').hidden = true
  await load(name)
  toast(`Profile ${name} created. Choose it in Karabiner’s menu bar icon to use it`)
}
document.addEventListener('click', (e) => { if ('profileCancel' in (e.target.dataset ?? {})) $('profile-pop').hidden = true })
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('profile-pop').hidden) $('profile-pop').hidden = true }, true)
$('scope').onchange = () => { draft = blankDraft(); stage = 'binding'; render() }
window.addEventListener('beforeunload', (e) => { if (dirty) e.preventDefault() })
window.addEventListener('pagehide', () => {
  if (mode === 'configure') fetch('/api/pause', { method: 'POST', keepalive: true, headers: { 'x-token': TOKEN, 'content-type': 'application/json' }, body: '{"paused":false}' })
})

// The menu bar's "Add or Edit Mappings…" opens straight into Configure.
window.ksConfigure = () => void setMode('configure')
// The app window calls this before it closes or quits: closing acts like Done.
window.ksFinish = async () => { if (mode === 'configure') await setMode('test') }
load().then(() => {
  if (location.hash !== '#configure') return
  history.replaceState(null, '', location.pathname + location.search)
  window.ksConfigure()
}).catch((e) => {
  // A first-run error can carry a download link; the app window opens it in the browser.
  const link = e.link ? `<p class="pane-hint"><a class="btn btn-primary" href="${esc(e.link.url)}" target="_blank" rel="noopener">${esc(e.link.label)}</a></p>` : ''
  document.querySelector('main').innerHTML = `<p class="pane-hint">Couldn’t load Karabiner’s settings: ${esc(e.message)}</p>${link}`
})
