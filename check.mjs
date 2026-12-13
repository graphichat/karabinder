// Self-check for model.js: node check.mjs [path/to/karabiner.json]
// Builds mappings on a copy of a profile, checks them, and lints the generated rules with Karabiner's CLI.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import * as model from './model.js'

const file = process.argv[2] || path.join(os.homedir(), '.config/karabiner/karabiner.json')
const cfg = JSON.parse(fs.readFileSync(file, 'utf8'))
const real = cfg.profiles.filter((p) => !['Karabinder (paused)', 'Keymap Studio (paused)'].includes(p.name))
const profile = structuredClone(real.find((p) => p.selected) ?? real.find((p) => p.complex_modifications?.rules?.length) ?? real[0])
profile.complex_modifications ??= { rules: [] }
model.use(profile, null)
profile.complex_modifications.rules = model.rules().filter((r) => !r.description?.startsWith(model.TAG)) // start without Studio mappings
profile.simple_modifications = []
const otherRules = structuredClone(model.rules())

model.set({ keys: ['a', 'k'], mods: [] }, { kind: 'keys', to: 'c', toMods: ['command'] }) // joins an existing "a" layer if there is one
model.set({ keys: ['z', 'x'], mods: [] }, { kind: 'keys', to: 'delete_or_backspace', toMods: [] }) // new layer
model.set({ keys: ['j'], mods: ['control'] }, { kind: 'app', app: "Bob's App" })
model.set({ keys: ['f5'], mods: [] }, { kind: 'media', media: 'Play / Pause' })

const ids = model.entries().map((e) => e.id).sort()
for (const id of ['a+k', 'z+x', 'j', 'f5']) assert(ids.includes(id), `missing ${id}`)
assert.deepEqual(model.rules().slice(3), otherRules, 'existing rules must be untouched')

const layers = model.layers()
assert.equal(layers.get('z').get('x').action.to, 'delete_or_backspace')
assert.equal(layers.get('a').get('k').action.to, 'c')
const aVar = model.rules().find((r) => r.description === `${model.TAG}A + K → ⌘C`).manipulators[0].conditions[0].name
console.log('A + K uses layer variable:', aVar)
assert.equal(model.entries().find((e) => e.id === 'j').action.app, "Bob's App", 'quotes survive')

// Re-setting a binding replaces it instead of adding a second rule.
model.set({ keys: ['z', 'x'], mods: [] }, { kind: 'keys', to: 'escape', toMods: [] })
assert.equal(model.entries().filter((e) => e.id === 'z+x').length, 1)
model.remove('z+x'); model.remove('a+k'); model.remove('j'); model.remove('f5')
assert.deepEqual(model.rules(), otherRules, 'removing restores the original rules')

// Tap vs hold: Caps Lock taps Esc and holds ⌃ (lazy modifier); Tab taps Tab and holding opens an app.
model.set({ keys: ['caps_lock'], mods: [] }, { kind: 'keys', to: 'escape', toMods: [] }, { kind: 'keys', to: 'left_control', toMods: [] })
model.set({ keys: ['tab'], mods: [] }, { kind: 'keys', to: 'tab', toMods: [] }, { kind: 'app', app: 'Safari' })
const caps = model.entries().find((e) => e.id === 'caps_lock'), tab = model.entries().find((e) => e.id === 'tab')
assert.equal(caps.action.to, 'escape'); assert.equal(caps.hold.to, 'left_control')
assert.equal(tab.hold.app, 'Safari')
assert.equal(model.rules()[0].manipulators[0].to_if_held_down[0].shell_command, "open -a 'Safari'")
assert.equal(model.rules()[1].manipulators[0].to[0].lazy, true)
model.set({ keys: ['caps_lock'], mods: [] }, { kind: 'keys', to: 'escape', toMods: [] }) // dropping hold goes back to a plain remap
assert.equal(model.entries().find((e) => e.id === 'caps_lock').hold, undefined)
model.set({ keys: ['caps_lock'], mods: [] }, { kind: 'keys', to: 'escape', toMods: [] }, { kind: 'keys', to: 'left_control', toMods: [] })

// Per-app: F5 does something else in Safari; it goes first (Karabiner takes the first match) and only shows in Safari's scope.
model.set({ keys: ['f5'], mods: [] }, { kind: 'media', media: 'Play / Pause' })
model.use(profile, null, { name: 'Safari', id: 'com.apple.Safari' })
model.set({ keys: ['f5'], mods: [] }, { kind: 'keys', to: 'r', toMods: ['command'] })
model.set({ keys: ['z', 'x'], mods: [] }, { kind: 'keys', to: 'w', toMods: ['command'] })
assert.deepEqual(model.entries().map((e) => e.id).sort(), ['f5', 'z+x'])
assert.equal(model.rules()[0].manipulators[0].conditions.at(-1).bundle_identifiers[0], '^com\\.apple\\.Safari$')
assert.deepEqual(model.appsInUse(), [{ name: 'Safari', id: 'com.apple.Safari' }])
model.use(profile, null)
assert.equal(model.entries().find((e) => e.id === 'f5').action.media, 'Play / Pause', 'all-apps F5 untouched')
assert(!model.entries().some((e) => e.id === 'z+x'))
model.set({ keys: ['q'], mods: ['control'] }, { kind: 'app', app: 'Notes' })
assert(model.rules().findIndex((r) => r.description.endsWith('Notes')) > model.rules().findIndex((r) => r.description.includes('in Safari')), 'all-apps rules go after per-app ones')

model.set({ keys: ['z', 'x'], mods: [] }, { kind: 'keys', to: 'delete_or_backspace', toMods: [] })
model.set({ keys: ['j'], mods: ['control'] }, { kind: 'app', app: 'Safari' })

// Text snippet actions (native key_code sequence with modifiers/special keys and paste mode round-trip cleanly)
model.set({ keys: ['f3'], mods: [] }, { kind: 'text', text: "Hello, it's a \"long\" sentence!", mode: 'paste' })
model.set({ keys: ['f4'], mods: [] }, { kind: 'text', text: 'Hi {tab}{cmd+a}{opt+tab}{ctrl+shift+left}{enter}Done{esc}', mode: 'type' })
const f3 = model.entries().find((e) => e.id === 'f3'), f4 = model.entries().find((e) => e.id === 'f4')
assert.equal(f3.action.kind, 'text'); assert.equal(f3.action.mode, 'paste'); assert.equal(f3.action.text, "Hello, it's a \"long\" sentence!")
assert.equal(f4.action.kind, 'text'); assert.equal(f4.action.mode, 'type'); assert.equal(f4.action.text, 'Hi {tab}{cmd+a}{opt+tab}{ctrl+shift+left}\nDone{esc}')
const f4Rule = model.rules().find((r) => r.description.startsWith(`${model.TAG}F4 →`))
assert(f4Rule.manipulators[0].to.some((e) => e.key_code === 'tab' && !e.modifiers))
assert(f4Rule.manipulators[0].to.some((e) => e.key_code === 'a' && e.modifiers?.[0] === 'left_command'))
assert(f4Rule.manipulators[0].to.some((e) => e.key_code === 'tab' && e.modifiers?.[0] === 'left_option'))
assert(f4Rule.manipulators[0].to.some((e) => e.key_code === 'left_arrow' && e.modifiers?.includes('left_control') && e.modifiers?.includes('left_shift')))

const tmp = path.join(os.tmpdir(), 'karabinder-lint.json')
fs.writeFileSync(tmp, JSON.stringify({ title: 'Karabinder check', rules: model.rules().filter((r) => r.description.startsWith(model.TAG)) }, null, 2))
console.log(execFileSync('/Applications/Karabiner-Elements.app/Contents/Helpers/karabiner_cli', ['--lint-complex-modifications', tmp], { encoding: 'utf8' }).trim())
console.log('ok')
