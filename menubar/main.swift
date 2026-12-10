// Karabinder menu bar app: a keyboard icon in the menu bar that runs the local server
// and shows the editor in a native window. Build with ./menubar/build.sh
import AppKit
import ServiceManagement
import WebKit

let port = 4815
let appURL = URL(string: "http://127.0.0.1:\(port)/?app=1")!
let info = Bundle.main.infoDictionary ?? [:]
// The server ships inside the app (Contents/Resources/server), so the app works wherever it is.
let serverDir = Bundle.main.resourceURL?.appendingPathComponent("server").path ?? ""
let nodePath = info["KSNodePath"] as? String ?? ""

// The page's toolbar sits in the title bar. Its empty space drags the window (double-click zooms);
// the page reports where its controls are, so clicks on those still reach them.
final class DragWebView: WKWebView, WKScriptMessageHandler {
    var controls: [NSRect] = []
    let band: CGFloat = 52

    // A click on a background window acts straight away (like a toolbar), instead of only bringing it forward.
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }

    func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) {
        controls = (m.body as? [[Double]] ?? []).compactMap { $0.count == 4 ? NSRect(x: $0[0], y: $0[1], width: $0[2], height: $0[3]) : nil }
    }

    override func mouseDown(with e: NSEvent) {
        let p = convert(e.locationInWindow, from: nil)
        let top = isFlipped ? p.y : bounds.height - p.y
        if top < band && !controls.contains(where: { $0.contains(NSPoint(x: p.x, y: top)) }) {
            if e.clickCount == 2 { window?.performZoom(nil) } else { window?.performDrag(with: e) }
            return
        }
        super.mouseDown(with: e)
    }
}

// Keys the page doesn't use (holding a key in Test, for one) travel up to the window, and macOS beeps
// for any key nothing handled. This editor is all about pressing keys, so the window swallows them silently.
final class QuietWindow: NSWindow {
    override func noResponder(for s: Selector) {
        if s != #selector(NSResponder.keyDown(with:)) { super.noResponder(for: s) }
    }
}

final class AppDelegate: NSObject, NSApplicationDelegate, NSWindowDelegate, NSMenuDelegate, WKNavigationDelegate, WKUIDelegate {
    var statusItem: NSStatusItem!
    var window: NSWindow?
    var webView: WKWebView?
    var server: Process?
    let loginItem = NSMenuItem(title: "Open at Login", action: #selector(toggleLogin), keyEquivalent: "")

    func applicationDidFinishLaunching(_ note: Notification) {
        // `open -a "Karabinder" --args --open-at-login` turns the login item on without the menu.
        if CommandLine.arguments.contains("--open-at-login") {
            do { try SMAppService.mainApp.register() } catch { NSLog("Open at Login: \(error)") }
        }
        NSApp.mainMenu = mainMenu()
        statusItem = NSStatusBar.system.statusItem(withLength: NSStatusItem.squareLength)
        updateIcon()
        // The icon shows when Karabiner is paused for Configure; a file check is cheap enough to poll.
        Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { [weak self] _ in self?.updateIcon() }
        let menu = NSMenu()
        menu.delegate = self
        menu.addItem(withTitle: "Open Karabinder", action: #selector(openWindow), keyEquivalent: "o")
        menu.addItem(withTitle: "Add or Edit Mappings…", action: #selector(openConfigure), keyEquivalent: "")
        menu.addItem(.separator())
        profileItem.submenu = NSMenu()
        menu.addItem(profileItem)
        menu.addItem(.separator())
        menu.addItem(loginItem)
        menu.addItem(.separator())
        menu.addItem(withTitle: "Quit Karabinder", action: #selector(quit), keyEquivalent: "q")
        statusItem.menu = menu
        startServer()
        openWindow()
    }

    func menuWillOpen(_ menu: NSMenu) {
        loginItem.state = SMAppService.mainApp.status == .enabled ? .on : .off
        // Active Profile: which Karabiner profile is in use (the page's Profile popup is the one being edited).
        let sub = profileItem.submenu!
        sub.removeAllItems()
        if isPaused {
            sub.addItem(withTitle: "Paused while you configure", action: nil, keyEquivalent: "").isEnabled = false
            return
        }
        let current = cli(["--show-current-profile-name"]).trimmingCharacters(in: .whitespacesAndNewlines)
        for name in cli(["--list-profile-names"]).split(separator: "\n").map(String.init) where name != pausedProfile {
            let item = sub.addItem(withTitle: name, action: #selector(selectProfile(_:)), keyEquivalent: "")
            item.state = name == current ? .on : .off
        }
    }

    // ---------- Karabiner state ----------
    let profileItem = NSMenuItem(title: "Active Profile", action: nil, keyEquivalent: "")
    let pausedProfile = "Karabinder (paused)"
    let pausedFile = FileManager.default.homeDirectoryForCurrentUser
        .appendingPathComponent(".config/karabiner/karabinder-backups/paused-from.txt").path
    var isPaused: Bool { FileManager.default.fileExists(atPath: pausedFile) }
    var shownPaused: Bool?

    func updateIcon() {
        let paused = isPaused
        if paused == shownPaused { return }
        shownPaused = paused
        let name = paused ? "keyboard.badge.ellipsis" : "keyboard"
        statusItem.button?.image = NSImage(systemSymbolName: name, accessibilityDescription: "Karabinder")
            ?? NSImage(systemSymbolName: paused ? "pause.circle" : "keyboard", accessibilityDescription: "Karabinder")
        statusItem.button?.toolTip = paused ? "Karabinder: Karabiner is paused while you configure" : "Karabinder"
    }

    func cli(_ args: [String]) -> String {
        let p = Process(), out = Pipe()
        p.executableURL = URL(fileURLWithPath: "/Applications/Karabiner-Elements.app/Contents/Helpers/karabiner_cli")
        p.arguments = args
        p.standardOutput = out
        guard (try? p.run()) != nil else { return "" }
        let data = out.fileHandleForReading.readDataToEndOfFile()
        p.waitUntilExit()
        return String(decoding: data, as: UTF8.self)
    }

    @objc func selectProfile(_ item: NSMenuItem) { _ = cli(["--select-profile", item.title]) }

    // Opens the window straight into Configure.
    @objc func openConfigure() {
        if let wv = webView, wv.url != nil {
            openWindow()
            wv.evaluateJavaScript("window.ksConfigure && ksConfigure()")
        } else {
            wantsConfigure = true
            openWindow()
        }
    }
    var wantsConfigure = false

    // ---------- Server ----------
    func startServer() {
        let p = Process()
        if FileManager.default.isExecutableFile(atPath: nodePath) {
            p.executableURL = URL(fileURLWithPath: nodePath)
            p.arguments = ["server.mjs"]
        } else { // node moved since the build: let a login shell find it
            p.executableURL = URL(fileURLWithPath: "/bin/zsh")
            p.arguments = ["-lc", "exec node server.mjs"]
        }
        p.currentDirectoryURL = URL(fileURLWithPath: serverDir)
        p.environment = ProcessInfo.processInfo.environment.merging(["KARABINDER_APP": "1"]) { $1 }
        p.standardInput = Pipe() // the server quits when this closes, i.e. whenever the app ends
        // If a server is already running, this one prints a note and exits; the window uses the running one.
        try? p.run()
        server = p
    }

    // Wait until the server answers, then load the page.
    func loadWhenReady(attempt: Int = 0) {
        var req = URLRequest(url: appURL)
        req.timeoutInterval = 1
        URLSession.shared.dataTask(with: req) { _, response, _ in
            DispatchQueue.main.async {
                if (response as? HTTPURLResponse)?.statusCode == 200 {
                    let url = self.wantsConfigure ? URL(string: appURL.absoluteString + "#configure")! : appURL
                    self.wantsConfigure = false
                    self.webView?.load(URLRequest(url: url))
                }
                else if attempt < 40 { DispatchQueue.main.asyncAfter(deadline: .now() + 0.25) { self.loadWhenReady(attempt: attempt + 1) } }
                else { self.webView?.loadHTMLString("""
                    <div style='font:13px -apple-system;padding:40px;color:gray;text-align:center'>
                    <p>Karabinder’s server didn’t start. It needs Node.js 18 or later: install it, then reopen Karabinder.</p>
                    <p><a href='https://nodejs.org/' style='display:inline-block;padding:6px 14px;border-radius:7px;background:#0a84ff;color:#fff;text-decoration:none;font-weight:500'>Download Node.js</a></p>
                    </div>
                    """, baseURL: nil) }
            }
        }.resume()
    }

    // ---------- Window ----------
    @objc func openWindow() {
        if window == nil {
            let w = QuietWindow(contentRect: NSRect(x: 0, y: 0, width: 1180, height: 860),
                             styleMask: [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView], backing: .buffered, defer: false)
            w.title = "Karabinder"
            w.titlebarAppearsTransparent = true
            w.titleVisibility = .hidden
            w.toolbar = NSToolbar() // empty: only makes the title bar as tall as the page's toolbar (52pt)
            w.toolbarStyle = .unified
            w.minSize = NSSize(width: 860, height: 620)
            // Same colour as the page, so the title bar blends into it in light and dark mode.
            w.backgroundColor = NSColor(name: nil) { $0.bestMatch(from: [.darkAqua, .aqua]) == .darkAqua
                ? NSColor(srgbRed: 0.11, green: 0.11, blue: 0.118, alpha: 1) : NSColor(srgbRed: 0.96, green: 0.96, blue: 0.97, alpha: 1) }
            w.isReleasedWhenClosed = false
            w.delegate = self
            w.setFrameAutosaveName("KarabinderWindow")
            if !w.setFrameUsingName("KarabinderWindow") { w.center() }
            let config = WKWebViewConfiguration()
            let wv = DragWebView(frame: .zero, configuration: config)
            config.userContentController.add(wv, name: "toolbar")
            wv.navigationDelegate = self
            wv.uiDelegate = self
            wv.setValue(false, forKey: "drawsBackground")
            w.contentView = wv
            window = w
            webView = wv
            loadWhenReady()
        }
        // While the window is open the app is a normal app (Dock icon, ⌘Tab); closed, it's menu bar only.
        NSApp.setActivationPolicy(.regular)
        NSApp.activate(ignoringOtherApps: true)
        window?.makeKeyAndOrderFront(nil)
    }

    // Links to other sites (the download buttons) open in the default browser, not in this window.
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        if let url = action.request.url, ["http", "https"].contains(url.scheme ?? ""), !["127.0.0.1", "localhost"].contains(url.host ?? "") {
            NSWorkspace.shared.open(url)
            return decisionHandler(.cancel)
        }
        decisionHandler(.allow)
    }
    // target="_blank" links, in case WebKit asks for a new window instead.
    func webView(_ webView: WKWebView, createWebViewWith c: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = action.request.url { NSWorkspace.shared.open(url) }
        return nil
    }

    // Clicking the Dock icon with the window closed opens it again.
    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows: Bool) -> Bool {
        if !hasVisibleWindows { openWindow() }
        return true
    }

    // Closing the window (or quitting) acts like Done: the page saves and switches Karabiner back on
    // first, then the window really closes. If the page doesn't answer within 4 s, close anyway.
    var finished = false
    func finishThen(_ then: @escaping () -> Void) {
        guard let wv = webView, !finished else { return then() }
        var done = false
        let go = { if !done { done = true; self.finished = true; then() } }
        wv.callAsyncJavaScript("if (window.ksFinish) await window.ksFinish()", arguments: [:], in: nil, in: .page) { _ in go() }
        DispatchQueue.main.asyncAfter(deadline: .now() + 4, execute: go)
    }
    func windowShouldClose(_ sender: NSWindow) -> Bool {
        if finished { return true }
        finishThen { sender.close() }
        return false
    }
    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        if finished || webView == nil { return .terminateNow }
        finishThen { NSApp.reply(toApplicationShouldTerminate: true) }
        return .terminateLater
    }

    // Reload next time the window opens so the page asks the server for fresh state.
    func windowWillClose(_ note: Notification) {
        finished = false
        webView?.loadHTMLString("", baseURL: nil)
        webView?.configuration.userContentController.removeScriptMessageHandler(forName: "toolbar")
        window = nil
        webView = nil
        NSApp.setActivationPolicy(.accessory)
    }

    // ---------- Menu actions ----------
    @objc func toggleLogin() {
        do {
            if SMAppService.mainApp.status == .enabled { try SMAppService.mainApp.unregister() } else { try SMAppService.mainApp.register() }
        } catch {
            let a = NSAlert()
            a.messageText = "Couldn’t change Open at Login"
            a.informativeText = "\(error.localizedDescription)\n\nMove Karabinder to your Applications folder and try again."
            a.runModal()
        }
    }

    @objc func quit() { NSApp.terminate(nil) }

    func applicationWillTerminate(_ note: Notification) {
        server?.terminate() // the server switches Karabiner back on if Configure left it paused
        server?.waitUntilExit()
    }

    // App menu + Edit menu, so ⌘C / ⌘V / ⌘A work in text fields and ⌘W closes the window.
    func mainMenu() -> NSMenu {
        let main = NSMenu()
        let app = NSMenu()
        app.addItem(withTitle: "Close Window", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
        app.addItem(withTitle: "Quit Karabinder", action: #selector(quit), keyEquivalent: "q")
        main.addItem(withTitle: "Karabinder", action: nil, keyEquivalent: "").submenu = app
        let edit = NSMenu(title: "Edit")
        // No Undo item: ⌘Z goes to the page, which undoes the last mapping change.
        edit.addItem(withTitle: "Cut", action: #selector(NSText.cut(_:)), keyEquivalent: "x")
        edit.addItem(withTitle: "Copy", action: #selector(NSText.copy(_:)), keyEquivalent: "c")
        edit.addItem(withTitle: "Paste", action: #selector(NSText.paste(_:)), keyEquivalent: "v")
        edit.addItem(withTitle: "Select All", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")
        main.addItem(withTitle: "Edit", action: nil, keyEquivalent: "").submenu = edit
        return main
    }
}

let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.setActivationPolicy(.accessory) // menu bar only, no Dock icon
app.run()
