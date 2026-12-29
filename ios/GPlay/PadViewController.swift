import UIKit
import WebKit

/// Affiche la manette (la même page que dans un navigateur) et lui prête les moyens de l'iPhone.
final class PadViewController: UIViewController, WKScriptMessageHandler, WKNavigationDelegate {
    private let target: String?
    private var web: WKWebView!
    private let udp = UdpLink(), cable = CableLink(), haptics = Haptics()

    init(target: String?) { self.target = target; super.init(nibName: nil, bundle: nil) }
    required init?(coder: NSCoder) { fatalError("non utilisé") }

    override var prefersStatusBarHidden: Bool { true }
    override var prefersHomeIndicatorAutoHidden: Bool { true }
    // Les bords servent à jouer : le système attend un second geste
    override var preferredScreenEdgesDeferringSystemGestures: UIRectEdge { .all }
    override var supportedInterfaceOrientations: UIInterfaceOrientationMask { .landscape }

    override func viewDidLoad() {
        super.viewDidLoad()
        let back = UIColor(red: 13 / 255, green: 15 / 255, blue: 18 / 255, alpha: 1); view.backgroundColor = back
        let c = WKWebViewConfiguration()
        c.setURLSchemeHandler(PageHandler(), forURLScheme: PageHandler.scheme)
        c.userContentController.add(Weak(self), name: "gplay")
        c.userContentController.addUserScript(WKUserScript(source: "window.GPLAY_INFO=\(info())", injectionTime: .atDocumentStart, forMainFrameOnly: true))
        web = WKWebView(frame: view.bounds, configuration: c)
        web.autoresizingMask = [.flexibleWidth, .flexibleHeight]; web.isOpaque = false; web.backgroundColor = back; web.navigationDelegate = self; web.allowsLinkPreview = false
        web.scrollView.isScrollEnabled = false; web.scrollView.contentInsetAdjustmentBehavior = .never; web.scrollView.backgroundColor = back
        view.addSubview(web)
        udp.received = { [weak self] from, port, data in self?.event("udp", from, port, data) }
        cable.opened = { [weak self] in self?.event("usb-open") }
        cable.closed = { [weak self] in self?.event("usb-close") }
        cable.received = { [weak self] data in self?.event("usb-data", data) }
        let n = NotificationCenter.default
        for name in [UIDevice.batteryLevelDidChangeNotification, UIDevice.batteryStateDidChangeNotification] { n.addObserver(self, selector: #selector(power), name: name, object: nil) }
        udp.open(); cable.open()
        web.load(URLRequest(url: URL(string: PageHandler.scheme + "://app/index.html")!))
    }

    private var battery: Int { let l = UIDevice.current.batteryLevel; return l < 0 ? 255 : Int((l * 100).rounded()) }
    private var charging: Bool { [.charging, .full].contains(UIDevice.current.batteryState) }
    @objc private func power() { event("battery", battery, charging) }

    private func info() -> String {
        var o: [String: Any] = ["platform": "ios", "system": "ios", "name": UIDevice.current.name, "version": Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "1.0",
                                "haptics": haptics.present, "amplitude": haptics.present, "bluetooth": "partage", "cable": "direct", "battery": battery, "charging": charging]
        if let t = target { o["open"] = t }
        if let s = UserDefaults.standard.string(forKey: "page") { o["saved"] = s }
        guard let d = try? JSONSerialization.data(withJSONObject: o), let s = String(data: d, encoding: .utf8) else { return "null" }
        return s
    }

    /// Au retour dans l'application, iOS a pu fermer les prises : on les rouvre.
    func wake() { guard web != nil else { return }; udp.open(); cable.open() }
    func sleep() { haptics.rumble(0, 0) }

    // MARK: page vers iPhone

    func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) {
        guard let a = m.body as? [Any], let name = a.first as? String else { return }
        func text(_ i: Int) -> String { a.count > i ? a[i] as? String ?? "" : "" }
        func number(_ i: Int) -> Int { a.count > i ? (a[i] as? NSNumber)?.intValue ?? 0 : 0 }
        switch name {
        case "udpSend": udp.send(text(1), number(2), Self.bytes(text(3)))
        case "udpScan": udp.scan(number(1), Self.bytes(text(2)))
        case "networks": event("net", udp.networks())
        case "streamOpen": if text(1) == "usb" { cable.announce() }
        case "streamSend": if text(1) == "usb" { cable.send(Self.bytes(text(2))) }
        case "tick": haptics.tick(number(1))
        case "rumble": haptics.rumble(number(1), number(2))
        case "keepAwake": UIApplication.shared.isIdleTimerDisabled = a.count > 1 && (a[1] as? Bool ?? false)
        case "keep": UserDefaults.standard.set(text(1), forKey: "page")
        // Apple ne permet d'ouvrir que la page de l'application elle-même
        case "openSettings": if let u = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(u) }
        default: break
        }
    }

    private static func bytes(_ s: String) -> Data { Data(s.utf16.map { UInt8(truncatingIfNeeded: $0) }) }

    // MARK: iPhone vers page

    /// Les octets voyagent en texte, un caractère par octet.
    func event(_ name: String, _ args: Any...) {
        var js = "window.GPLAY&&GPLAY.event(\"\(name)\""
        for a in args {
            js += ","
            switch a {
            case let d as Data: js += "\"" + d.map { Self.hex[Int($0)] }.joined() + "\""
            case let s as String: js += (try? JSONSerialization.data(withJSONObject: [s])).flatMap { String(data: $0, encoding: .utf8) }.map { String($0.dropFirst().dropLast()) } ?? "\"\""
            case let b as Bool: js += b ? "true" : "false"
            default: js += "\(a)"
            }
        }
        js += ")"
        if Thread.isMainThread { web?.evaluateJavaScript(js) } else { DispatchQueue.main.async { self.web?.evaluateJavaScript(js) } }
    }
    private static let hex = (0..<256).map { String(format: "\\x%02x", $0) }

    // Rien d'extérieur ne s'ouvre ici : la page a accès au pont
    func webView(_ w: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) { decisionHandler(action.request.url?.scheme == PageHandler.scheme ? .allow : .cancel) }
    // iOS a repris la mémoire de la page
    func webViewWebContentProcessDidTerminate(_ w: WKWebView) { haptics.rumble(0, 0); w.reload() }
}

/// Évite que la page retienne l'écran en mémoire.
private final class Weak: NSObject, WKScriptMessageHandler {
    private weak var to: WKScriptMessageHandler?
    init(_ to: WKScriptMessageHandler) { self.to = to }
    func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) { to?.userContentController(c, didReceive: m) }
}

/// Sert les fichiers de la manette, inclus dans l'application.
final class PageHandler: NSObject, WKURLSchemeHandler {
    static let scheme = "gplay-page"
    private static let types = ["html": "text/html", "js": "text/javascript", "css": "text/css", "webp": "image/webp", "png": "image/png", "svg": "image/svg+xml", "webmanifest": "application/json"]

    func webView(_ w: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url, let root = Bundle.main.resourceURL?.appendingPathComponent("app").standardizedFileURL else { return }
        let file = root.appendingPathComponent(url.path).standardizedFileURL
        guard file.path.hasPrefix(root.path + "/"), let data = try? Data(contentsOf: file) else { task.didFailWithError(URLError(.fileDoesNotExist)); return }
        let r = HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: ["Content-Type": (Self.types[file.pathExtension] ?? "application/octet-stream") + "; charset=utf-8", "Content-Length": "\(data.count)", "Cache-Control": "no-cache"])!
        task.didReceive(r); task.didReceive(data); task.didFinish()
    }
    func webView(_ w: WKWebView, stop task: WKURLSchemeTask) {}
}
