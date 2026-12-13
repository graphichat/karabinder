// Reads and writes one Karabiner profile's mappings. Pure data, no DOM.
//
// A binding is what you type: { keys: [code] | [layerKey, code], mods: [] }.
//   One key (optionally with modifiers held) or two keys pressed together (a layer combo).
// An action is what it does: { kind: 'keys', to, toMods } | { kind: 'app', app } | { kind: 'media', media } | { kind: 'text', text, mode } | { kind: 'shell', shell } | { kind: 'raw' }.
import { MEDIA, same, sortMods, combo, glyph } from './keys.js'

export const TAG = 'Karabinder: '
const OLD_TAG = 'Keymap Studio: ' // the app's earlier name; its rules are renamed on read and saved with the next change
// Same timing as the hand-written layer rules this tool sits beside.
const SIM_MS = 250
const simOptions = (v) => ({
  detect_key_down_uninterruptedly: true, key_down_order: 'strict', key_up_order: 'strict_inverse', key_up_when: 'any',
  to_after_key_up: [{ set_variable: { name: v, value: 0 } }],
})

// Scope: which keyboard (device identifiers, or null for all) and which app ({ name, id }, or null for all apps).
// A per-app mapping is a rule with a frontmost_application_if condition; its description ends "· in <App>".
let profile, scopeIds = null, app = null
export const use = (p, s, a = null) => {
  profile = p; scopeIds = s; app = a
  for (const r of rules()) if (r.description?.startsWith(OLD_TAG)) r.description = TAG + r.description.slice(OLD_TAG.length)
}
export const rules = () => ((profile.complex_modifications ??= {}).rules ??= [])

const deviceIf = (m) => m.conditions?.find((c) => c.type === 'device_if')?.identifiers?.[0] ?? null
const appIf = (m) => m.conditions?.find((c) => c.type === 'frontmost_application_if')?.bundle_identifiers?.[0] ?? null
const appPattern = (id) => '^' + id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$'
const scopeConds = () => [...(scopeIds ? [{ type: 'device_if', identifiers: [scopeIds] }] : []), ...(app ? [{ type: 'frontmost_application_if', bundle_identifiers: [appPattern(app.id)] }] : [])]
const isStudio = (r) => r.description?.startsWith(TAG)
const appMatches = (m) => appIf(m) === (app ? appPattern(app.id) : null)
const inScope = (r) => (r.manipulators ?? []).every((m) => same(deviceIf(m), scopeIds) && appMatches(m))
const appliesHere = (m) => { const d = deviceIf(m), a = appIf(m); return (!d || same(d, scopeIds)) && (!a || (app && a === appPattern(app.id))) }

// Apps that already have mappings, for the app row in the toolbar.
export function appsInUse() {
  const out = new Map()
  for (const r of rules()) {
    const id = isStudio(r) && appIf(r.manipulators?.[0] ?? {}), name = r.description?.match(/ · in (.+)$/)?.[1]
    if (id && name) out.set(name, { name, id: id.slice(1, -1).replace(/\\(.)/g, '$1') })
  }
  return [...out.values()]
}
const simKeys = (m) => m.from?.simultaneous?.map((k) => k.key_code)
const firstEvent = (to) => to?.find((e) => !e.set_variable)
const ruleId = (r) => { const s = r.manipulators.find((m) => m.from?.simultaneous); return s ? simKeys(s).join('+') : r.manipulators[0]?.from?.key_code }

export const bindingId = (b) => b.keys.join('+')
export const bindingLabel = (b) => (b.keys.length === 2 ? `${glyph(b.keys[0])} + ${glyph(b.keys[1])}` : combo(b.mods, b.keys[0]))

function simpleList(create) {
  if (!scopeIds) return (profile.simple_modifications ??= [])
  profile.devices ??= []
  let dev = profile.devices.find((d) => same(d.identifiers, scopeIds))
  if (!dev && create) profile.devices.push((dev = { identifiers: scopeIds, simple_modifications: [] }))
  return dev ? (dev.simple_modifications ??= []) : []
}

const shQ = (s) => `'${s.replace(/'/g, "'\\''")}'`
const shUnq = (s) => s.slice(1, -1).replace(/'\\''/g, "'")

// US-QWERTY char <-> Karabiner key_code for native per-keypress text typing (including {cmd+v}, {opt+tab}, etc.).
const CHAR_MAP = {
  ' ': ['spacebar', false], '\n': ['return_or_enter', false], '\t': ['tab', false],
  '`': ['grave_accent_and_tilde', false], '~': ['grave_accent_and_tilde', true],
  '!': ['1', true], '@': ['2', true], '#': ['3', true], '$': ['4', true], '%': ['5', true],
  '^': ['6', true], '&': ['7', true], '*': ['8', true], '(': ['9', true], ')': ['0', true],
  '-': ['hyphen', false], '_': ['hyphen', true], '=': ['equal_sign', false], '+': ['equal_sign', true],
  '[': ['open_bracket', false], '{': ['open_bracket', true], ']': ['close_bracket', false], '}': ['close_bracket', true],
  '\\': ['backslash', false], '|': ['backslash', true], ';': ['semicolon', false], ':': ['semicolon', true],
  "'": ['quote', false], '"': ['quote', true], ',': ['comma', false], '<': ['comma', true],
  '.': ['period', false], '>': ['period', true], '/': ['slash', false], '?': ['slash', true],
}
const KEY_TO_CHAR = Object.fromEntries(Object.entries(CHAR_MAP).map(([ch, [k, sh]]) => [`${k}:${sh ? 1 : 0}`, ch]))
const TOKEN_MODS = {
  cmd: 'command', command: 'command', '⌘': 'command',
  opt: 'option', option: 'option', alt: 'option', '⌥': 'option',
  ctrl: 'control', control: 'control', ctl: 'control', '⌃': 'control',
  shift: 'shift', sh: 'shift', '⇧': 'shift',
}
const MOD_SHORT = { control: 'ctrl', option: 'opt', shift: 'shift', command: 'cmd' }
const TOKEN_KEYS = {
  tab: 'tab', '⇥': 'tab',
  enter: 'return_or_enter', return: 'return_or_enter', ret: 'return_or_enter', '↩': 'return_or_enter',
  esc: 'escape', escape: 'escape', '⎋': 'escape',
  space: 'spacebar', spacebar: 'spacebar', '␣': 'spacebar',
  bs: 'delete_or_backspace', backspace: 'delete_or_backspace', '⌫': 'delete_or_backspace',
  del: 'delete_forward', delete: 'delete_forward', fwd_delete: 'delete_forward', '⌦': 'delete_forward',
  up: 'up_arrow', up_arrow: 'up_arrow', '↑': 'up_arrow',
  down: 'down_arrow', down_arrow: 'down_arrow', '↓': 'down_arrow',
  left: 'left_arrow', left_arrow: 'left_arrow', '←': 'left_arrow',
  right: 'right_arrow', right_arrow: 'right_arrow', '→': 'right_arrow',
  home: 'home', '↖': 'home', end: 'end', '↘': 'end',
  pageup: 'page_up', page_up: 'page_up', pgup: 'page_up', '⇞': 'page_up',
  pagedown: 'page_down', page_down: 'page_down', pgdn: 'page_down', '⇟': 'page_down',
  capslock: 'caps_lock', caps_lock: 'caps_lock', '⇪': 'caps_lock',
  fn: 'fn',
  minus: 'hyphen', hyphen: 'hyphen', equal: 'equal_sign', equal_sign: 'equal_sign',
  open_bracket: 'open_bracket', close_bracket: 'close_bracket', backslash: 'backslash',
  semicolon: 'semicolon', quote: 'quote', comma: 'comma', period: 'period', slash: 'slash',
  backtick: 'grave_accent_and_tilde', grave: 'grave_accent_and_tilde', grave_accent_and_tilde: 'grave_accent_and_tilde',
}
const SPECIAL_KEY_NAMES = {
  tab: 'tab', return_or_enter: 'enter', escape: 'esc', spacebar: 'space',
  delete_or_backspace: 'backspace', delete_forward: 'delete',
  up_arrow: 'up', down_arrow: 'down', left_arrow: 'left', right_arrow: 'right',
  home: 'home', end: 'end', page_up: 'page_up', page_down: 'page_down', caps_lock: 'caps_lock', fn: 'fn',
  hyphen: '-', equal_sign: '=', open_bracket: '[', close_bracket: ']', backslash: '\\',
  semicolon: ';', quote: "'", comma: ',', period: '.', slash: '/', grave_accent_and_tilde: '`',
}
function parseKeyToken(body) {
  const parts = body.split('+').map((p) => p.trim()).filter(Boolean)
  if (!parts.length) return null
  const mods = []
  for (let i = 0; i < parts.length - 1; i++) {
    const m = TOKEN_MODS[parts[i].toLowerCase()]
    if (!m) return null
    if (!mods.includes(m)) mods.push(m)
  }
  const raw = parts[parts.length - 1], low = raw.toLowerCase()
  let key_code = TOKEN_KEYS[low]
  if (!key_code && /^f([1-9]|1\d|20)$/.test(low)) key_code = low
  if (!key_code && raw.length === 1) {
    if (low >= 'a' && low <= 'z') key_code = low
    else if (raw >= '0' && raw <= '9') key_code = raw
    else if (CHAR_MAP[raw]) {
      const [kc, sh] = CHAR_MAP[raw]
      key_code = kc
      if (sh && !mods.includes('shift')) mods.push('shift')
    }
  }
  if (!key_code) return null
  return mods.length ? { key_code, modifiers: sortMods(mods).map((m) => 'left_' + m) } : { key_code }
}
function encodeTextEvents(text) {
  const out = []
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (ch === '{') {
      const close = text.indexOf('}', i + 1)
      if (close > i + 1 && close - i <= 40) {
        const tok = parseKeyToken(text.slice(i + 1, close))
        if (tok) { out.push(tok); i = close; continue }
      }
    }
    if (ch >= 'a' && ch <= 'z') out.push({ key_code: ch })
    else if (ch >= 'A' && ch <= 'Z') out.push({ key_code: ch.toLowerCase(), modifiers: ['left_shift'] })
    else if (ch >= '0' && ch <= '9') out.push({ key_code: ch })
    else if (CHAR_MAP[ch]) { const [key_code, sh] = CHAR_MAP[ch]; out.push(sh ? { key_code, modifiers: ['left_shift'] } : { key_code }) }
    else return null
  }
  return out
}
function decodeTextEvents(events) {
  let out = ''
  for (const e of events) {
    if (!e.key_code) return null
    const rawMods = [].concat(e.modifiers ?? [])
    const normMods = rawMods.map((m) => m.replace(/^(left|right)_/, ''))
    if (normMods.some((m) => !MOD_SHORT[m])) return null
    const mods = sortMods([...new Set(normMods)])
    const onlyShift = mods.length === 1 && mods[0] === 'shift'
    if (!mods.length || onlyShift) {
      if (/^[a-z]$/.test(e.key_code)) { out += onlyShift ? e.key_code.toUpperCase() : e.key_code; continue }
      if (/^\d$/.test(e.key_code) && !onlyShift) { out += e.key_code; continue }
      if (e.key_code === 'tab' && !onlyShift) { out += '{tab}'; continue }
      const ch = KEY_TO_CHAR[`${e.key_code}:${onlyShift ? 1 : 0}`]
      if (ch) { out += ch; continue }
    }
    const keyLabel = SPECIAL_KEY_NAMES[e.key_code] ?? (/^([a-z\d]|f([1-9]|1\d|20))$/.test(e.key_code) ? e.key_code : null)
    if (!keyLabel) return null
    const prefix = mods.map((m) => MOD_SHORT[m]).join('+')
    out += `{${prefix ? `${prefix}+${keyLabel}` : keyLabel}}`
  }
  return out
}

// ---------- Karabiner event <-> action ----------
export function parseTo(t) {
  if (!t) return { kind: 'raw' }
  const media = MEDIA.find((m) => same(m.to, t))
  if (media) return { kind: 'media', media: media.label }
  const app = t.shell_command?.match(/^open -a '(.*)'$/)
  if (app) return { kind: 'app', app: app[1].replace(/'\\''/g, "'") }
  const paste = t.shell_command?.match(/^printf '%s' ('(?:[^']|'\\'')*') \| pbcopy && osascript -e 'tell application "System Events" to keystroke "v" using command down'$/s)
  if (paste) return { kind: 'text', text: shUnq(paste[1]), mode: 'paste' }
  if (t.shell_command) return { kind: 'shell', shell: t.shell_command }
  if (t.key_code && Object.keys(t).every((k) => k === 'key_code' || k === 'modifiers' || k === 'lazy')) {
    const toMods = [].concat(t.modifiers ?? []).filter((m) => m !== 'any').map((m) => m.replace(/^(left|right)_/, ''))
    return { kind: 'keys', to: t.key_code, toMods: [...new Set(toMods)] }
  }
  return { kind: 'raw', label: String(Object.values(t)[0] ?? '') }
}
function parseEvents(to) {
  const evs = (to ?? []).filter((e) => !e.set_variable)
  if (evs.length > 1) {
    const text = decodeTextEvents(evs)
    if (text !== null) return { kind: 'text', text, mode: 'type' }
  }
  return parseTo(evs[0])
}
function toEvents(a) {
  if (a.kind === 'app') return [{ shell_command: `open -a ${shQ(a.app)}` }]
  if (a.kind === 'text') {
    if (a.mode === 'type') {
      const evs = encodeTextEvents(a.text)
      if (evs) return evs
    }
    return [{ shell_command: `printf '%s' ${shQ(a.text)} | pbcopy && osascript -e 'tell application "System Events" to keystroke "v" using command down'` }]
  }
  if (a.kind === 'shell') return [{ shell_command: a.shell }]
  if (a.kind === 'media') return [MEDIA.find((x) => x.label === a.media).to]
  return [{ key_code: a.to, ...(a.toMods?.length ? { modifiers: sortMods(a.toMods).map((x) => 'left_' + x) } : {}) }]
}
export const actionText = (a) => ({
  keys: a.to && combo(a.toMods ?? [], a.to),
  app: a.app,
  media: a.media,
  text: a.text ? `"${a.text.length > 28 ? a.text.slice(0, 28) + '…' : a.text}"` : '',
  shell: a.shell,
  raw: a.label || 'Custom',
})[a.kind] ?? ''

// ---------- Studio mappings in the current scope ----------
export function entries() {
  const out = (app ? [] : simpleList(false)).filter((s) => s.from?.key_code).map((s) => ({ binding: { keys: [s.from.key_code], mods: [] }, action: parseTo(s.to?.[0]) }))
  for (const r of rules()) {
    if (!isStudio(r) || !inScope(r) || !r.manipulators?.length) continue
    const s = r.manipulators.find((m) => m.from?.simultaneous)
    if (s) out.push({ binding: { keys: simKeys(s), mods: [] }, action: parseEvents(s.to) })
    else {
      const m = r.manipulators[0], binding = { keys: [m.from.key_code], mods: m.from.modifiers?.mandatory ?? [] }
      if (m.to_if_alone) out.push({ binding, action: parseEvents(m.to_if_alone), hold: parseEvents(m.to_if_held_down ?? m.to) })
      else out.push({ binding, action: parseEvents(m.to) })
    }
  }
  return out.map((e) => ({ ...e, id: bindingId(e.binding) }))
}

export function remove(id) {
  if (!id.includes('+') && !app) {
    const list = simpleList(false), i = list.findIndex((s) => s.from?.key_code === id)
    if (i >= 0) list.splice(i, 1)
  }
  const i = rules().findIndex((r) => isStudio(r) && inScope(r) && ruleId(r) === id)
  if (i >= 0) rules().splice(i, 1)
}

// The variable an existing rule uses for this layer key (e.g. "a-mode"), so new combos join that layer.
function layerVariable(L) {
  for (const r of rules()) for (const m of r.manipulators ?? []) {
    const sv = m.to?.find((e) => e.set_variable?.value === 1)?.set_variable
    if (sv && simKeys(m)?.[0] === L) return sv.name
  }
  return null
}

// hold (single keys only): tap does `action`, holding does `hold`. Holding a modifier (Caps Lock → ⌃)
// uses Karabiner's lazy modifier, so ⌃-clicks and ⌃-shortcuts work; anything else fires once held.
const isModifier = (ev) => /^(left_|right_)?(control|shift|option|command)$|^fn$/.test(ev.key_code ?? '')
export function set(binding, action, hold = null) {
  remove(bindingId(binding))
  const evs = toEvents(action)
  const [L, K] = binding.keys
  const plain = !app && !hold && !K && !binding.mods.length && (action.kind === 'media' || (action.kind === 'keys' && !action.toMods?.length))
  if (plain) return void simpleList(true).push({ from: { key_code: L }, to: evs })
  const conds = scopeConds()
  let manipulators
  if (hold && !K) {
    const hs = toEvents(hold)
    manipulators = [{ type: 'basic', from: { key_code: L, modifiers: { optional: ['any'] } }, to_if_alone: evs,
      ...(hs.length === 1 && isModifier(hs[0]) ? { to: [{ ...hs[0], lazy: true }] } : { to_if_held_down: hs }), ...(conds.length ? { conditions: conds } : {}) }]
    return void add(`${bindingLabel(binding)} → tap ${actionText(action)} · hold ${actionText(hold)}`, manipulators)
  }
  if (!K) {
    manipulators = [{ type: 'basic', from: { key_code: L, ...(binding.mods.length ? { modifiers: { mandatory: sortMods(binding.mods) } } : {}) }, to: evs, ...(conds.length ? { conditions: conds } : {}) }]
  } else {
    // Pressing L and K together turns the layer on; while L stays held, K (and any other key in the layer) does its job.
    const v = layerVariable(L) ?? `karabinder-${L}`
    manipulators = [
      { type: 'basic', conditions: [{ type: 'variable_if', name: v, value: 1 }, ...conds], from: { key_code: K, modifiers: { optional: ['any'] } }, to: evs },
      { type: 'basic', ...(conds.length ? { conditions: conds } : {}), from: { simultaneous: [{ key_code: L }, { key_code: K }], simultaneous_options: simOptions(v) },
        parameters: { 'basic.simultaneous_threshold_milliseconds': SIM_MS }, to: [{ set_variable: { name: v, value: 1 } }, ...evs] },
    ]
  }
  add(`${bindingLabel(binding)} → ${actionText(action)}`, manipulators)
}
// Karabiner uses the first rule that matches, so per-app mappings go first and all-app ones after them.
function add(text, manipulators) {
  const rule = { description: `${TAG}${text}${app ? ` · in ${app.name}` : ''}`, manipulators }
  const appRule = (r) => isStudio(r) && r.manipulators?.some(appIf)
  const at = app ? 0 : rules().findIndex((r) => !appRule(r))
  rules().splice(at < 0 ? rules().length : at, 0, rule)
}

// ---------- Every layer in the profile, for the Test view ----------
// Map layerKey -> Map(key -> { action, studio, rule }). Earlier rules win, as in Karabiner.
export function layers() {
  const all = rules().flatMap((r) => (r.manipulators ?? []).map((m) => ({ m, studio: isStudio(r), rule: r.description ?? '' })))
  const varKey = {}
  for (const { m } of all) {
    const sv = m.to?.find((e) => e.set_variable?.value === 1)?.set_variable, s = simKeys(m)
    if (sv && s?.length === 2) varKey[sv.name] ??= s[0]
  }
  const out = new Map()
  const add = (L, K, m, studio, rule) => {
    if (!L || !K) return
    if (!out.has(L)) out.set(L, new Map())
    const layer = out.get(L)
    if (!layer.has(K)) layer.set(K, { action: parseTo(firstEvent(m.to ?? m.to_if_alone ?? m.to_if_held_down)), studio, rule })
  }
  for (const { m, studio, rule } of all) {
    if (!appliesHere(m)) continue
    const s = simKeys(m)
    if (s?.length === 2) add(s[0], s[1], m, studio, rule)
    const vc = m.conditions?.find((c) => c.type === 'variable_if' && c.value === 1 && varKey[c.name])
    if (vc && m.from?.key_code) add(varKey[vc.name], m.from.key_code, m, studio, rule)
  }
  return out
}
