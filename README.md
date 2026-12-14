# Karabinder

**A visual keymap editor for [Karabiner-Elements](https://karabiner-elements.pqrs.org).** Click a key on a
Mac keyboard, choose what it does, save. No JSON.

![Karabinder: a Mac keyboard with your layers drawn on it](screenshots/layer.png)

Karabiner-Elements is the most powerful keyboard customiser on the Mac, and it's configured by writing
JSON rules. Karabinder gives it the kind of editor Keychron and Logitech ship for their keyboards:

- **Combos and layers:** press two keys together (A + F → Delete). A combo joins the layer its first key
  already has, so it sits beside your hand-written rules.
- **Shortcuts, apps, media keys and shell commands** as the thing a key does.
- **Tap vs hold:** Caps Lock taps Esc and holds Control.
- **Per-app mappings:** a mapping that only works in Safari, VS Code or any app you pick.
- **Per-keyboard mappings**, and profiles (create a new one from the Profile menu).
- **See every layer:** hold a key with a dot and the keyboard shows what each key does in that layer, yours
  in blue, your existing Karabiner rules in purple.

It runs as a menu bar app. Your existing rules are never touched: Karabinder only edits the rules it wrote
(their descriptions start with `Karabinder:`), and every save keeps a backup first.

![Making a mapping: the binding in teal, what it does in orange](screenshots/configure.png)

## Install

You need macOS 13 or later, [Karabiner-Elements](https://karabiner-elements.pqrs.org),
and [Node.js](https://nodejs.org) 18 or later. Open Karabiner-Elements once before Karabinder, so it creates
its settings file.

**Download:** get `Karabinder-<version>.zip` from
[Releases](https://github.com/graphichat/karabinder/releases), unzip it and move `Karabinder.app` to
Applications. The app isn't notarised by Apple, so the first time you open it macOS refuses: open
**System Settings › Privacy & Security**, scroll down and click **Open Anyway**.

**Or build it yourself** (needs Xcode's command line tools, `xcode-select --install`):

```bash
git clone https://github.com/graphichat/karabinder.git ~/karabinder
~/karabinder/menubar/build.sh
open -a Karabinder
```

`build.sh` builds `Karabinder.app` into `/Applications` with everything it needs inside, so you can delete
the cloned folder afterwards. Turn on **Open at Login** from the keyboard icon in the menu bar.

Prefer a browser? `node server.mjs` in the folder, then open http://127.0.0.1:4815.

## Update

Download the new release and replace the app, or `git pull` in the cloned folder and run `menubar/build.sh`
again. Your mappings live in Karabiner's own settings, so they carry over. The version is in Finder's
**Get Info** for the app.

## Uninstall

1. Quit Karabinder from its menu bar icon (it switches Karabiner back to your profile if you were mid-edit).
2. Turn off **Open at Login** first if it's on, then move `/Applications/Karabinder.app` to the Trash.
3. Optional: delete `~/.config/karabiner/karabinder-backups/`. Your mappings stay in Karabiner as rules whose
   names start with `Karabinder:`; remove them in Karabiner-Elements › Complex Modifications if you don't
   want them. If a profile called "Karabinder (paused)" is left in Karabiner, delete it there.

## How it works

1. **Configure** pauses Karabiner, so your keys reach the editor unchanged.
2. **Binding:** press what you'll type: one key, a modifier + key, or two keys together. Then **Set mapping**.
3. **Mapping:** press what it should do, or **More actions** for an app, a media key or a command.
   **Save** keeps it and goes back to Binding for the next one; **Cancel** drops just this one.
4. **Done** writes every mapping you made and switches Karabiner back on. **Discard all** throws the
   session away.

## Are your shortcuts paying off?

- **Usage counts:** the Mappings sheet shows how often each mapping fired (`12×`), so you can drop the
  ones you never use. Each Karabinder rule also runs a tiny `echo` into
  `~/.config/karabiner/karabinder-usage.log` when it fires, which is one short process per mapped keypress.
  Rules start counting the next time you press Done. A mapping showing `–` is an older plain remap that
  can't run a command; open it and Save to start counting it.
- **Practice:** in Test, press **Practice**. It shows what a mapping does (say ⌘C), you press the keys you
  mapped to it, and it times you. Miss twice and it shows the keys. The Mappings sheet then shows your
  average for the first five tries next to your last five (`1.40s → 0.62s`). It practises key mappings
  only: the page can't see an app open or a command run, and window shortcuts like ⌘W are left out.

Pausing selects a profile called "Karabinder (paused)", an empty copy of yours, and switches back when
you're done. If the app ever quits while paused, it switches back the next time it starts; or pick your
profile from Karabiner's menu bar icon.

- Backups: `~/.config/karabiner/karabinder-backups/`, one per save; the newest 20 are kept.
- Try it on a copy first: `KARABINER_JSON=/path/to/copy.json node server.mjs`.
- The server only listens on `127.0.0.1` and needs a secret it makes fresh at each start, so a web page you
  visit can't use it to add shell-command rules.
- The drawing is a MacBook keyboard. Other keyboards work (key codes are the same), keys a MacBook lacks
  just have no cap to click; press them instead.

## Development

No dependencies and no build step: `server.mjs` owns `karabiner.json` and the Karabiner CLI; `model.js` turns
bindings and actions into Karabiner rules and back (pure data); `app.js` is the UI; `menubar/` is the Swift app.

- `node check.mjs` checks the mapping logic and runs Karabiner's own linter on the rules it writes.
- Never develop against your live config: `KARABINDER_DRY_CLI=1 KARABINER_JSON=<copy> PORT=4816 node server.mjs`
  (the dry flag logs Karabiner CLI calls instead of running them). The same environment on
  `/Applications/Karabinder.app/Contents/MacOS/Karabinder` runs the real window on a copy.
- Before reinstalling, check `~/.config/karabiner/karabinder-backups/paused-from.txt` is absent; if it
  exists you're in Configure and `build.sh` would quit the app mid-edit.
- **Releasing:** bump `version` in `package.json`, run `node check.mjs` and `menubar/build.sh`, then
  `ditto -c -k --keepParent /Applications/Karabinder.app Karabinder-<version>.zip` and attach the zip to a
  GitHub release tagged `v<version>`.

Karabinder is an independent project, not affiliated with Karabiner-Elements or pqrs.org.

MIT licence.
