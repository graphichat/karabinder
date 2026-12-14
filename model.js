// Reads and writes one Karabiner profile's mappings. Pure data, no DOM.
//
// A binding is what you type: { keys: [code] | [layerKey, code], mods: [] }.
//   One key (optionally with modifiers held) or two keys pressed together (a layer combo).
// An action is what it does: { kind: 'keys', to, toMods } | { kind: 'app', app } | { kind: 'media', media } | { kind: 'shell', shell } | { kind: 'raw' }.
import { MEDIA, same, sortMods, combo, glyph, modKey } from './keys.js'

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

// ---------- Karabiner event <-> action ----------
export function parseTo(t) {
  if (!t) return { kind: 'raw' }
  const media = MEDIA.find((m) => same(m.to, t))
  if (media) return { kind: 'media', media: media.label }
  const app = t.shell_command?.match(/^open -a '(.*)'$/)
  if (app) return { kind: 'app', app: app[1].replace(/'\\''/g, "'") }
  if (t.shell_command) return { kind: 'shell', shell: t.shell_command }
  if (t.key_code && Object.keys(t).every((k) => k === 'key_code' || k === 'modifiers' || k === 'lazy')) {
    const toMods = [].concat(t.modifiers ?? []).filter((m) => m !== 'any').map((m) => m.replace(/^(left|right)_/, ''))
    return { kind: 'keys', to: t.key_code, toMods: [...new Set(toMods)] }
  }
  return { kind: 'raw', label: String(Object.values(t)[0] ?? '') }
}
function toEvent(a) {
  if (a.kind === 'app') return { shell_command: `open -a '${a.app.replace(/'/g, "'\\''")}'` }
  if (a.kind === 'shell') return { shell_command: a.shell }
  if (a.kind === 'media') return MEDIA.find((x) => x.label === a.media).to
  return { key_code: a.to, ...(a.toMods?.length ? { modifiers: sortMods(a.toMods).map(modKey) } : {}) }
}
export const actionText = (a) => ({ keys: a.to && combo(a.toMods ?? [], a.to), app: a.app, media: a.media, shell: a.shell, raw: a.label || 'Custom' })[a.kind] ?? ''

// ---------- Studio mappings in the current scope ----------
export function entries() {
  const out = (app ? [] : simpleList(false)).filter((s) => s.from?.key_code).map((s) => ({ binding: { keys: [s.from.key_code], mods: [] }, action: parseTo(s.to?.[0]), simple: true }))
  for (const r of rules()) {
    if (!isStudio(r) || !inScope(r) || !r.manipulators?.length) continue
    const s = r.manipulators.find((m) => m.from?.simultaneous)
    if (s) out.push({ binding: { keys: simKeys(s), mods: [] }, action: parseTo(firstEvent(s.to)) })
    else {
      const m = r.manipulators[0], binding = { keys: [m.from.key_code], mods: m.from.modifiers?.mandatory ?? [] }
      if (m.to_if_alone) out.push({ binding, action: parseTo(m.to_if_alone[0]), hold: parseTo(firstEvent(m.to_if_held_down ?? m.to)) })
      else out.push({ binding, action: parseTo(firstEvent(m.to)) })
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
  const ev = toEvent(action)
  const [L, K] = binding.keys
  // A plain key → key (or media) mapping used to go in simple_modifications; it's a complex rule now, so it
  // can be counted (simple ones can't run a command). Any held modifiers pass through, as they did there.
  const plain = !hold && !K && !binding.mods.length && (action.kind === 'media' || (action.kind === 'keys' && !action.toMods?.length))
  const conds = scopeConds()
  let manipulators
  if (hold && !K) {
    const h = toEvent(hold)
    manipulators = [{ type: 'basic', from: { key_code: L, modifiers: { optional: ['any'] } }, to_if_alone: [ev],
      ...(isModifier(h) ? { to: [{ ...h, lazy: true }] } : { to_if_held_down: [h] }), ...(conds.length ? { conditions: conds } : {}) }]
    return void add(`${bindingLabel(binding)} → tap ${actionText(action)} · hold ${actionText(hold)}`, manipulators)
  }
  if (!K) {
    const modifiers = binding.mods.length ? { mandatory: sortMods(binding.mods) } : plain ? { optional: ['any'] } : null
    manipulators = [{ type: 'basic', from: { key_code: L, ...(modifiers ? { modifiers } : {}) }, to: [ev], ...(conds.length ? { conditions: conds } : {}) }]
  } else {
    // Pressing L and K together turns the layer on; while L stays held, K (and any other key in the layer) does its job.
    const v = layerVariable(L) ?? `karabinder-${L}`
    manipulators = [
      { type: 'basic', conditions: [{ type: 'variable_if', name: v, value: 1 }, ...conds], from: { key_code: K, modifiers: { optional: ['any'] } }, to: [ev] },
      { type: 'basic', ...(conds.length ? { conditions: conds } : {}), from: { simultaneous: [{ key_code: L }, { key_code: K }], simultaneous_options: simOptions(v) },
        parameters: { 'basic.simultaneous_threshold_milliseconds': SIM_MS }, to: [{ set_variable: { name: v, value: 1 } }, ev] },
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
