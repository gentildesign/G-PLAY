import UIKit

@main
final class AppDelegate: UIResponder, UIApplicationDelegate {
    func application(_ app: UIApplication, didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        UIDevice.current.isBatteryMonitoringEnabled = true
        return true
    }
}

final class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?
    private var pad: PadViewController? { window?.rootViewController as? PadViewController }

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
        guard let scene = scene as? UIWindowScene else { return }
        let w = UIWindow(windowScene: scene)
        w.rootViewController = PadViewController(target: options.urlContexts.first.flatMap { Self.target($0.url) })
        w.makeKeyAndVisible(); window = w
    }

    func scene(_ scene: UIScene, openURLContexts contexts: Set<UIOpenURLContext>) {
        if let t = contexts.first.flatMap({ Self.target($0.url) }) { pad?.event("open", t) }
    }

    func sceneWillEnterForeground(_ scene: UIScene) { pad?.wake() }
    func sceneDidEnterBackground(_ scene: UIScene) { pad?.sleep() }

    /// gplay://pc/192.168.1.20/123456, ouvert depuis la page du PC : rend « adresse/code ».
    private static func target(_ u: URL) -> String? {
        guard u.scheme == "gplay", u.host == "pc", u.path.range(of: #"^/\d{1,3}(\.\d{1,3}){3}/\d{1,10}$"#, options: .regularExpression) != nil else { return nil }
        return String(u.path.dropFirst())
    }
}
