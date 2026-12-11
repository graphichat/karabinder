// Static key data: names, glyphs, icons, the MacBook layout, media actions and presets.
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
export const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

// ---------- Icons (24px line art) ----------
const SPEAKER = 'M4 10v4h3l4 3.5v-11L7 10z'
const PATHS = {
  sunSmall: 'M12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM12 5.5v1.2M12 17.3v1.2M5.5 12h1.2M17.3 12h1.2M7.4 7.4l.8.8M15.8 15.8l.8.8M7.4 16.6l.8-.8M15.8 8.2l.8-.8',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.5 1.5M17.2 17.2l1.5 1.5M5.3 18.7l1.5-1.5M17.2 6.8l1.5-1.5',
  mission: 'M3 5.5h8v6H3zM13 5.5h8v6h-8zM6 13.5h12v5H6z',
  grid: 'M5 5h3v3H5zM10.5 5h3v3h-3zM16 5h3v3h-3zM5 10.5h3v3H5zM10.5 10.5h3v3h-3zM16 10.5h3v3h-3zM5 16h3v3H5zM10.5 16h3v3h-3zM16 16h3v3h-3z',
  search: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM15.5 15.5 20 20',
  mic: 'M12 3.5a2.5 2.5 0 0 0-2.5 2.5v5a2.5 2.5 0 0 0 5 0V6A2.5 2.5 0 0 0 12 3.5zM6.5 10.5a5.5 5.5 0 0 0 11 0M12 16v4',
  moon: 'M19 14.5A7.5 7.5 0 0 1 9.5 5a7.5 7.5 0 1 0 9.5 9.5z',
  rew: 'M11 7v10l-7-5zM20 7v10l-7-5z',
  play: 'M4 7v10l7-5zM15 7v10M19 7v10',
  ff: 'M4 7v10l7-5zM13 7v10l7-5z',
  mute: SPEAKER + 'M15.5 9.5l5 5M20.5 9.5l-5 5',
  volDown: SPEAKER + 'M15 10a3 3 0 0 1 0 4',
  volUp: SPEAKER + 'M15 10a3 3 0 0 1 0 4M17.5 7.5a6.5 6.5 0 0 1 0 9',
  desktop: 'M3 5h18v11H3zM8 20h8M12 16v4',
  globe: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z',
  kbdDown: 'M4 16h16M12 10v2.5M8.5 11.5l.8.8M15.5 11.5l-.8.8',
  kbdUp: 'M4 16h16M12 6.5V11M7 8.5l1.5 1.5M17 8.5 15.5 10M5 12.5h1.5M17.5 12.5H19',
  keyboard: 'M3 7h18v10H3zM6.5 10h1M10 10h1M13.5 10h1M17 10h.5M7 14h10',
  terminal: 'M4 5h16v14H4zM7.5 9.5 10 12l-2.5 2.5M12 15h4',
  back: 'M14.5 6 8.5 12l6 6',
  trash: 'M5 7h14M10 11v6M14 11v6M6.5 7l1 12h9l1-12M9.5 7V4.5h5V7',
  grid: 'M4.5 4.5h6v6h-6zM13.5 4.5h6v6h-6zM4.5 13.5h6v6h-6zM13.5 13.5h6v6h-6z',
  plus: 'M12 5.5v13M5.5 12h13',
  sidebar: 'M4 5h16v14H4zM14 5v14M16.5 9h1.5M16.5 12h1.5',
  cursor: 'M6 4l12 7-5.5 1.5L10 18z',
  layers: 'M12 4 3 8.5l9 4.5 9-4.5zM3 12.5l9 4.5 9-4.5M3 16.5l9 4.5 9-4.5',
}
export const icon = (name) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${PATHS[name]}"/></svg>`

// ---------- Names and glyphs ----------
const NAMES = {
  grave_accent_and_tilde: 'Backtick', delete_or_backspace: 'Delete', delete_forward: 'Forward Delete', return_or_enter: 'Return',
  spacebar: 'Space', fn: 'fn (Globe)', hyphen: 'Minus', equal_sign: 'Equals', caps_lock: 'Caps Lock', escape: 'Escape',
}
export const GLYPHS = {
  command: '⌘', option: '⌥', control: '⌃', shift: '⇧',
  left_command: '⌘', right_command: '⌘', left_option: '⌥', right_option: '⌥', left_control: '⌃', right_control: '⌃', left_shift: '⇧', right_shift: '⇧',
  caps_lock: '⇪', return_or_enter: '↩', delete_or_backspace: '⌫', delete_forward: '⌦', tab: '⇥', escape: 'esc', spacebar: '␣', fn: 'fn',
  left_arrow: '←', right_arrow: '→', up_arrow: '↑', down_arrow: '↓', page_up: '⇞', page_down: '⇟', home: '↖', end: '↘',
  grave_accent_and_tilde: '`', hyphen: '-', equal_sign: '=', open_bracket: '[', close_bracket: ']', backslash: '\\',
  semicolon: ';', quote: "'", comma: ',', period: '.', slash: '/',
}
const title = (s) => s.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
const fKey = (code) => /^f\d+$/.test(code)
export const keyName = (code) => NAMES[code] ?? (code.length === 1 ? code.toUpperCase() : fKey(code) ? code.toUpperCase() : title(code))
export const glyph = (code) => GLYPHS[code] ?? (code.length === 1 ? code.toUpperCase() : fKey(code) ? code.toUpperCase() : keyName(code))
export const MODS = [['fn', 'fn', 'fn'], ['control', '⌃', 'Control'], ['option', '⌥', 'Option'], ['shift', '⇧', 'Shift'], ['command', '⌘', 'Command']]
export const sortMods = (mods) => MODS.map((m) => m[0]).filter((m) => mods.includes(m))
export const combo = (mods, code) => sortMods(mods).map((m) => GLYPHS[m]).join('') + glyph(code)
export const isModifierKey = (code) => /^((left|right)_(command|option|control|shift)|fn)$/.test(code)
export const modName = (code) => code.replace(/^(left|right)_/, '')
export const modKey = (m) => (m === 'fn' ? 'fn' : 'left_' + m) // modifier name -> the key that sends it
// With fn held, macOS turns some keys into others before the page sees them (fn ⌫ arrives as ⌦).
// Karabiner sees the real keys, so a binding records them.
export const FN_KEYS = { delete_forward: 'delete_or_backspace', home: 'left_arrow', end: 'right_arrow', page_up: 'up_arrow', page_down: 'down_arrow' }

// Browser KeyboardEvent.code -> Karabiner key_code
const CODES = {
  Backquote: 'grave_accent_and_tilde', Minus: 'hyphen', Equal: 'equal_sign', Backspace: 'delete_or_backspace', Delete: 'delete_forward', Tab: 'tab',
  BracketLeft: 'open_bracket', BracketRight: 'close_bracket', Backslash: 'backslash', CapsLock: 'caps_lock', Semicolon: 'semicolon',
  Quote: 'quote', Enter: 'return_or_enter', ShiftLeft: 'left_shift', ShiftRight: 'right_shift', Comma: 'comma', Period: 'period',
  Slash: 'slash', ControlLeft: 'left_control', ControlRight: 'right_control', AltLeft: 'left_option', AltRight: 'right_option',
  MetaLeft: 'left_command', MetaRight: 'right_command', Space: 'spacebar', ArrowLeft: 'left_arrow', ArrowRight: 'right_arrow',
  ArrowUp: 'up_arrow', ArrowDown: 'down_arrow', Fn: 'fn', Escape: 'escape', PageUp: 'page_up', PageDown: 'page_down', Home: 'home', End: 'end',
}
export const toKeyCode = (c) => CODES[c] ?? (/^Key[A-Z]$/.test(c) ? c.slice(3).toLowerCase() : /^Digit\d$/.test(c) ? c.slice(5) : /^F\d{1,2}$/.test(c) ? c.toLowerCase() : null)

// ---------- Media and system actions ----------
export const MEDIA = [
  ['Brightness Down', 'sunSmall', { consumer_key_code: 'display_brightness_decrement' }],
  ['Brightness Up', 'sun', { consumer_key_code: 'display_brightness_increment' }],
  ['Mission Control', 'mission', { apple_vendor_keyboard_key_code: 'mission_control' }],
  ['Launchpad', 'grid', { apple_vendor_keyboard_key_code: 'launchpad' }],
  ['Spotlight', 'search', { apple_vendor_keyboard_key_code: 'spotlight' }],
  ['Show Desktop', 'desktop', { apple_vendor_keyboard_key_code: 'expose_desktop' }],
  ['Previous', 'rew', { consumer_key_code: 'rewind' }],
  ['Play / Pause', 'play', { consumer_key_code: 'play_or_pause' }],
  ['Next', 'ff', { consumer_key_code: 'fast_forward' }],
  ['Mute', 'mute', { consumer_key_code: 'mute' }],
  ['Volume Down', 'volDown', { consumer_key_code: 'volume_decrement' }],
  ['Volume Up', 'volUp', { consumer_key_code: 'volume_increment' }],
  ['Keyboard Light Down', 'kbdDown', { apple_vendor_top_case_key_code: 'illumination_down' }],
  ['Keyboard Light Up', 'kbdUp', { apple_vendor_top_case_key_code: 'illumination_up' }],
  ['Input Source', 'globe', { apple_vendor_keyboard_key_code: 'language' }],
].map(([label, icon, to]) => ({ label, icon, to }))
export const PRESETS = [
  ['Screenshot', ['command', 'shift'], '4'], ['Full screenshot', ['command', 'shift'], '3'], ['Lock Screen', ['control', 'command'], 'q'],
  ['Spotlight', ['command'], 'spacebar'], ['Emoji', ['control', 'command'], 'spacebar'], ['Switch app', ['command'], 'tab'],
  ['Forward Delete', [], 'delete_forward'], ['Delete word', ['option'], 'delete_or_backspace'], ['Delete line', ['command'], 'delete_or_backspace'],
  ['Forward delete word', ['option'], 'delete_forward'], ['Copy', ['command'], 'c'], ['Paste', ['command'], 'v'], ['Undo', ['command'], 'z'], ['Force Quit', ['option', 'command'], 'escape'],
]

// ---------- MacBook layout, 15 units wide ----------
const k = (code, w, legend) => ({ code, w, ...legend })
const pair = (top, bot) => ({ pair: [top, bot] })
const FN_ICONS = ['sunSmall', 'sun', 'mission', 'search', 'mic', 'moon', 'rew', 'play', 'ff', 'mute', 'volDown', 'volUp']
export const LAYOUT = [
  [k('escape', 1.5, { bl: 'esc', short: true }), ...FN_ICONS.map((ic, i) => k('f' + (i + 1), 1.05, { tcIcon: ic, bc: 'F' + (i + 1), short: true })), { touchid: true, w: 0.9 }],
  [k('grave_accent_and_tilde', 1, pair('~', '`')), ...'1234567890'.split('').map((d, i) => k(d, 1, pair('!@#$%^&*()'[i], d))),
    k('hyphen', 1, pair('_', '–')), k('equal_sign', 1, pair('+', '=')), k('delete_or_backspace', 2, { br: 'delete' })],
  [k('tab', 1.5, { tl: '⇥', bl: 'tab' }), ...'qwertyuiop'.split('').map((c) => k(c, 1, { c: c.toUpperCase() })),
    k('open_bracket', 1, pair('{', '[')), k('close_bracket', 1, pair('}', ']')), k('backslash', 1.5, pair('|', '\\'))],
  [k('caps_lock', 1.75, { tl: '⇪', bl: 'caps lock' }), ...'asdfghjkl'.split('').map((c) => k(c, 1, { c: c.toUpperCase() })),
    k('semicolon', 1, pair(':', ';')), k('quote', 1, pair('"', "'")), k('return_or_enter', 2.25, { tr: '↩', br: 'return' })],
  [k('left_shift', 2.25, { tl: '⇧', bl: 'shift' }), ...'zxcvbnm'.split('').map((c) => k(c, 1, { c: c.toUpperCase() })),
    k('comma', 1, pair('<', ',')), k('period', 1, pair('>', '.')), k('slash', 1, pair('?', '/')), k('right_shift', 2.75, { tr: '⇧', br: 'shift' })],
  [k('fn', 1, { tr: 'fn', blIcon: 'globe' }), k('left_control', 1, { tr: '⌃', bl: 'control' }), k('left_option', 1, { tr: '⌥', bl: 'option' }),
    k('left_command', 1.25, { tr: '⌘', bl: 'command' }), k('spacebar', 5.5, {}), k('right_command', 1.25, { tl: '⌘', br: 'command' }),
    k('right_option', 1, { tl: '⌥', br: 'option' }), { arrows: true }],
]
