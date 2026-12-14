// Karabinder: a visual editor for Karabiner-Elements. No dependencies.
// Run: node server.mjs   (KARABINER_JSON=/path/to/copy.json to work on a copy)
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import crypto from 'node:crypto'
import { execFileSync } from 'node:child_process'

const PORT = Number(process.env.PORT || 4815)
const CONFIG = process.env.KARABINER_JSON || path.join(os.homedir(), '.config/karabiner/karabiner.json')
const BACKUPS = path.join(path.dirname(CONFIG), 'karabinder-backups')
const KEEP_BACKUPS = 20
// The app was called Keymap Studio; move its backups (and a pause marker, if any) to the new folder.
const OLD_BACKUPS = path.join(path.dirname(CONFIG), 'keymap-studio-backups')
if (fs.existsSync(OLD_BACKUPS) && !fs.existsSync(BACKUPS)) fs.renameSync(OLD_BACKUPS, BACKUPS)
const KEYS = '/Applications/Karabiner-Elements.app/Contents/Resources/simple_modifications.json'
const DEVICES = '/Library/Application Support/org.pqrs/tmp/karabiner_grabber_devices.json'
// Random per run: a page on another site can't guess it, so it can't write shell_command rules.
const TOKEN = crypto.randomBytes(16).toString('hex')
const HERE = path.dirname(new URL(import.meta.url).pathname)

const APP_DIRS = ['/Applications', '/System/Applications', '/System/Applications/Utilities', path.join(os.homedir(), 'Applications')]
const ICONS = path.join(os.tmpdir(), 'karabinder-icons')
const JS = 'text/javascript; charset=utf-8'
const STATIC = { '/style.css': 'text/css; charset=utf-8', '/app.js': JS, '/keys.js': JS, '/model.js': JS }

function apps() {
  const out = new Map()
  for (const dir of APP_DIRS) {
    let names = []
    try { names = fs.readdirSync(dir) } catch {}
    for (const n of names) if (n.endsWith('.app') && !n.startsWith('.') &&!out.has(n.slice(0, -4))) out.set(n.slice(0, -4), path.join(dir, n))
  }
  return out
}

// App icon as PNG, converted once with the system's plutil + sips and cached.
function appIcon(name) {
  const app = apps().get(name)
  if (!app) return null
  const png = path.join(ICONS, Buffer.from(name).toString('hex') + '.png')
  if (fs.existsSync(png)) return fs.readFileSync(png)
  try {
    let icon = execFileSync('plutil', ['-extract', 'CFBundleIconFile', 'raw', path.join(app, 'Contents/Info.plist')], { encoding: 'utf8' }).trim()
    if (!icon.endsWith('.icns')) icon += '.icns'
    fs.mkdirSync(ICONS, { recursive: true })
    execFileSync('sips', ['-s', 'format', 'png', '-Z', '64', path.join(app, 'Contents/Resources', icon), '--out', png], { stdio: 'ignore' })
    return fs.readFileSync(png)
  } catch { return null }
}

const readJson = (f, fallback) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')) } catch { return fallback } }

function keyCodes() {
  const out = new Set()
  for (const k of readJson(KEYS, [])) for (const d of k.data || []) if (d.key_code) out.add(d.key_code)
  return [...out]
}

function devices() {
  return readJson(DEVICES, [])
    .filter(d => d.device_identifiers?.is_keyboard && !d.device_identifiers.is_virtual_device)
    .map(d => ({ name: [d.manufacturer, d.product].filter(Boolean).join(' '), identifiers: d.device_identifiers, is_built_in_keyboard: !!d.is_built_in_keyboard }))
}

// Back up the current file, then swap in the new one atomically so Karabiner never reads half a file.
function writeConfig(cfg, raw) {
  fs.mkdirSync(BACKUPS, { recursive: true, mode: 0o700 })
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  fs.writeFileSync(path.join(BACKUPS, `karabiner-${stamp}.json`), raw, { mode: 0o600 })
  // Keep the newest KEEP_BACKUPS; the timestamped names sort oldest first.
  const old = fs.readdirSync(BACKUPS).filter(f => /^karabiner-.*\.json$/.test(f)).sort().slice(0, -KEEP_BACKUPS)
  for (const f of old) fs.rmSync(path.join(BACKUPS, f), { force: true })
  const tmp = `${CONFIG}.karabinder.tmp`
  fs.writeFileSync(tmp, JSON.stringify(cfg, null, 4), { mode: 0o600 })
  fs.renameSync(tmp, CONFIG)
}

// ---------- Usage counting ----------
// Every Karabinder rule also runs `echo karabinder:<id> >> <log>` when it fires; /api/usage totals the log.
// The editor never sees these events: they are stripped on read and added again on save, so rules saved
// before counting existed get counted on their next save. Plain key → key mappings in simple_modifications
// can't run a command, so they aren't counted until they're saved again (as complex rules).
// ponytail: the log only grows, one short line per mapped keypress; trim it if it ever gets big.
const USAGE = path.join(path.dirname(CONFIG), 'karabinder-usage.log')
const LOG_RE = /^echo karabinder:([a-z0-9_+]+) >> /
const isLog = (e) => LOG_RE.test(e?.shell_command ?? '')
const quote = (s) => `'${s.replace(/'/g, `'\\''`)}'`
const isStudio = (r) => r.description?.startsWith('Karabinder: ')
function ruleId(r) {
  const s = r.manipulators?.find(m => m.from?.simultaneous)
  return s ? s.from.simultaneous.map(k => k.key_code).join('+') : r.manipulators?.[0]?.from?.key_code
}
// on = false strips the log events; on = true strips then adds one per manipulator, in the event that fires:
// to_if_alone (a tap) and to_if_held_down, or to. A lazy modifier's `to` fires on every press, so it isn't logged.
function withUsage(rules, on) {
  for (const r of rules ?? []) {
    if (!isStudio(r)) continue
    const id = ruleId(r), log = { shell_command: `echo karabinder:${id} >> ${quote(USAGE)}` }
    for (const m of r.manipulators ?? []) {
      for (const k of ['to', 'to_if_alone', 'to_if_held_down']) if (m[k]) m[k] = m[k].filter(e => !isLog(e))
      if (!on || !/^[a-z0-9_+]+$/.test(id ?? '')) continue
      if (m.to_if_alone) { m.to_if_alone.push(log); m.to_if_held_down?.push(log) }
      else if (m.to && !m.to.some(e => e.lazy)) m.to.push(log)
    }
  }
  return rules
}
function usage() {
  const out = {}
  let text = ''
  try { text = fs.readFileSync(USAGE, 'utf8') } catch {}
  for (const line of text.split('\n')) { const id = line.match(/^karabinder:([a-z0-9_+]+)$/)?.[1]; if (id) out[id] = (out[id] ?? 0) + 1 }
  return out
}

// Replace only the named profile's simple_modifications, devices and complex rules; keep everything else.
function save(update) {
  const raw = fs.readFileSync(CONFIG, 'utf8')
  const cfg = JSON.parse(raw)
  const profile = cfg.profiles.find(p => p.name === update.profile)
  if (!profile) throw new Error(`No profile named ${update.profile}`)
  if (!Array.isArray(update.simple_modifications) || !Array.isArray(update.devices) || !Array.isArray(update.rules)) throw new Error('Bad payload')
  profile.simple_modifications = update.simple_modifications
  profile.devices = update.devices
  profile.complex_modifications = { ...(profile.complex_modifications || {}), rules: withUsage(update.rules, true) }
  writeConfig(cfg, raw)
}

// A new, empty profile: the same keyboard type and settings as the active one, no mappings, not selected.
function addProfile(name) {
  name = String(name ?? '').trim()
  const raw = fs.readFileSync(CONFIG, 'utf8')
  const cfg = JSON.parse(raw)
  if (!name || name === PAUSED) throw new Error('Give the profile a name')
  if (cfg.profiles.some(p => p.name === name)) throw new Error(`There is already a profile called ${name}`)
  const p = structuredClone(cfg.profiles.find(p => p.selected) ?? cfg.profiles[0])
  Object.assign(p, { name, selected: false, simple_modifications: [], complex_modifications: { ...(p.complex_modifications || {}), rules: [] } })
  for (const d of p.devices ?? []) d.simple_modifications = []
  cfg.profiles.push(p)
  writeConfig(cfg, raw)
}

// ---------- Pausing Karabiner while configuring ----------
// Karabiner can't be switched off from outside, so we select an empty copy of the current profile
// (same keyboard type and settings, no mappings) and switch back afterwards.
const CLI = '/Applications/Karabiner-Elements.app/Contents/Helpers/karabiner_cli'
const PAUSED = 'Karabinder (paused)', OLD_PAUSED = 'Keymap Studio (paused)'
const PAUSED_FROM = path.join(BACKUPS, 'paused-from.txt') // survives a crash; read at startup
const cli = (...args) => process.env.KARABINDER_DRY_CLI ? console.log('[dry] karabiner_cli', ...args) : execFileSync(CLI, args, { stdio: 'ignore' })

function pause(on) {
  if (!on) {
    if (!fs.existsSync(PAUSED_FROM)) return
    cli('--select-profile', fs.readFileSync(PAUSED_FROM, 'utf8'))
    fs.unlinkSync(PAUSED_FROM)
    return
  }
  const raw = fs.readFileSync(CONFIG, 'utf8')
  const cfg = JSON.parse(raw)
  cfg.profiles = cfg.profiles.filter(p => p.name !== OLD_PAUSED) // left over from the app's earlier name
  const current = cfg.profiles.find(p => p.selected) ?? cfg.profiles[0]
  if (current.name === PAUSED) return
  const empty = structuredClone(current)
  Object.assign(empty, { name: PAUSED, selected: false, simple_modifications: [], complex_modifications: { ...(empty.complex_modifications || {}), rules: [] } })
  for (const d of empty.devices ?? []) d.simple_modifications = []
  const i = cfg.profiles.findIndex(p => p.name === PAUSED)
  if (i >= 0) cfg.profiles[i] = empty; else cfg.profiles.push(empty)
  writeConfig(cfg, raw)
  fs.writeFileSync(PAUSED_FROM, current.name, { mode: 0o600 })
  cli('--select-profile', PAUSED)
}
const stop = () => { try { pause(false) } catch {} process.exit(0) }
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, stop)
// Started by the menu bar app: its pipe closes when the app ends in any way, even a crash or kill.
if (process.env.KARABINDER_APP) process.stdin.on('end', stop).resume()

const readBody = (req) => new Promise((resolve, reject) => {
  let body = ''
  req.on('data', c => { body += c; if (body.length > 5e6) req.destroy() })
  req.on('end', () => { try { resolve(JSON.parse(body || '{}')) } catch (e) { reject(e) } })
})

const send = (res, code, body, type = 'application/json') => {
  res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store' })
  res.end(type === 'application/json' ? JSON.stringify(body) : body)
}

http.createServer((req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`)
  const host = req.headers.host
  if (host !== `127.0.0.1:${PORT}` && host !== `localhost:${PORT}`) return send(res, 403, { error: 'Bad host' })

  if (url.pathname === '/') {
    const html = fs.readFileSync(path.join(HERE, 'index.html'), 'utf8').replace('__TOKEN__', TOKEN)
    return send(res, 200, html, 'text/html; charset=utf-8')
  }
  if (STATIC[url.pathname]) return send(res, 200, fs.readFileSync(path.join(HERE, url.pathname)), STATIC[url.pathname])
  if (!url.pathname.startsWith('/api/')) return send(res, 404, { error: 'Not found' })
  // <img> can't send headers, so icons carry the token in the query instead.
  if ((req.headers['x-token'] || url.searchParams.get('t')) !== TOKEN) return send(res, 403, { error: 'Bad token' })

  if (req.method === 'GET' && url.pathname === '/api/state') {
    // First run: Karabiner missing, never opened (it writes karabiner.json on first launch), or a broken file.
    if (!process.env.KARABINER_JSON && !fs.existsSync(CLI)) return send(res, 409, { error: 'Karabiner-Elements isn’t installed. Install it, open it once, then reopen Karabinder.', link: { label: 'Download Karabiner-Elements', url: 'https://karabiner-elements.pqrs.org/' } })
    if (!fs.existsSync(CONFIG)) return send(res, 409, { error: `There’s no ${CONFIG} yet. Open Karabiner-Elements once so it creates it, then reopen Karabinder.` })
    if (!readJson(CONFIG, null)?.profiles) return send(res, 409, { error: `${CONFIG} isn’t a valid Karabiner config. Fix it or restore a backup from ${BACKUPS}.` })
    const pausedFrom = fs.existsSync(PAUSED_FROM) ? fs.readFileSync(PAUSED_FROM, 'utf8') : null
    const config = readJson(CONFIG, null)
    for (const p of config.profiles) withUsage(p.complex_modifications?.rules, false)
    return send(res, 200, { configPath: CONFIG, config, pausedFrom, keyCodes: keyCodes(), devices: devices(), apps: [...apps().keys()].sort((a, b) => a.localeCompare(b)) })
  }
  if (req.method === 'GET' && url.pathname === '/api/bundle') { // per-app mappings match the app's bundle id
    const app = apps().get(url.searchParams.get('name') || '')
    try { return send(res, 200, { id: execFileSync('plutil', ['-extract', 'CFBundleIdentifier', 'raw', path.join(app, 'Contents/Info.plist')], { encoding: 'utf8' }).trim() }) }
    catch { return send(res, 404, { error: 'No bundle id' }) }
  }
  if (req.method === 'GET' && url.pathname === '/api/icon') {
    const png = appIcon(url.searchParams.get('name') || '')
    if (!png) return send(res, 404, { error: 'No icon' })
    res.writeHead(200, { 'content-type': 'image/png', 'cache-control': 'max-age=86400' })
    return res.end(png)
  }
  if (req.method === 'GET' && url.pathname === '/api/usage') return send(res, 200, usage())
  if (req.method === 'PUT' && url.pathname === '/api/state') {
    return void readBody(req).then(b => { save(b); send(res, 200, { ok: true }) }).catch(e => send(res, 400, { error: e.message }))
  }
  if (req.method === 'POST' && url.pathname === '/api/profile') {
    return void readBody(req).then(b => { addProfile(b.name); send(res, 200, { ok: true }) }).catch(e => send(res, 400, { error: e.message }))
  }
  if (req.method === 'POST' && url.pathname === '/api/pause') {
    return void readBody(req).then(b => { pause(!!b.paused); send(res, 200, { ok: true }) }).catch(e => send(res, 500, { error: e.message }))
  }
  send(res, 404, { error: 'Not found' })
}).on('error', (e) => {
  if (e.code !== 'EADDRINUSE') throw e
  console.log(`Karabinder is already running: open http://127.0.0.1:${PORT}`)
  process.exit(0)
}).listen(PORT, '127.0.0.1', () => {
  // Only the copy that owns the port does this, so a second launch can't un-pause a running Configure session.
  try { pause(false) } catch (e) { console.error('Could not resume Karabiner:', e.message) } // left paused by a crash
  console.log(`Karabinder: http://127.0.0.1:${PORT}  (editing ${CONFIG})`)
})
