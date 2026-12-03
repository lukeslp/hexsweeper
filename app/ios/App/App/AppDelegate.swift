import UIKit
import WebKit
import Capacitor

@UIApplicationMain
class AppDelegate: UIResponder, UIApplicationDelegate {

    var window: UIWindow?

    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        // Override point for customization after application launch.
        return true
    }

    func applicationWillResignActive(_ application: UIApplication) {
        // Sent when the application is about to move from active to inactive state. This can occur for certain types of temporary interruptions (such as an incoming phone call or SMS message) or when the user quits the application and it begins the transition to the background state.
        // Use this method to pause ongoing tasks, disable timers, and invalidate graphics rendering callbacks. Games should use this method to pause the game.
    }

    func applicationDidEnterBackground(_ application: UIApplication) {
        // Use this method to release shared resources, save user data, invalidate timers, and store enough application state information to restore your application to its current state in case it is terminated later.
        // If your application supports background execution, this method is called instead of applicationWillTerminate: when the user quits.
    }

    func applicationWillEnterForeground(_ application: UIApplication) {
        // Called as part of the transition from the background to the active state; here you can undo many of the changes made on entering the background.
    }

    func applicationDidBecomeActive(_ application: UIApplication) {
        // Restart any tasks that were paused (or not yet started) while the application was inactive. If the application was previously in the background, optionally refresh the user interface.
    }

    func applicationWillTerminate(_ application: UIApplication) {
        // Called when the application is about to terminate. Save data if appropriate. See also applicationDidEnterBackground:.
    }

    // URL opens and universal links: UIKit delivers them to SceneDelegate under
    // the scene life cycle, so they are forwarded to Capacitor there.

}

// MARK: - HexShare: share the finished-board card as an image, not a file
//
// The web game's share button hands the card to navigator.share() as a File.
// WKWebView forwards that to UIActivityViewController as a document, so the
// sheet offers Files/AirDrop/Mail and hides the image-capable apps (Messages,
// Instagram, Bluesky…) that are the point of sharing. This local plugin takes
// the PNG as base64 and presents the sheet with a UIImage activity item, which
// gets the full roster. Registered below via HexBridgeViewController (the
// storyboard's root view controller) so no project-file edit is needed.
@objc(HexSharePlugin)
public class HexSharePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "HexSharePlugin"
    public let jsName = "HexShare"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "shareImage", returnType: CAPPluginReturnPromise)
    ]

    @objc func shareImage(_ call: CAPPluginCall) {
        guard let base64 = call.getString("base64"),
              let data = Data(base64Encoded: base64, options: [.ignoreUnknownCharacters]),
              let image = UIImage(data: data) else {
            call.reject("HexShare: no image")
            return
        }
        DispatchQueue.main.async {
            guard let host = self.bridge?.viewController else {
                call.reject("HexShare: no view controller")
                return
            }
            let sheet = UIActivityViewController(activityItems: [image], applicationActivities: nil)
            sheet.completionWithItemsHandler = { activity, completed, _, error in
                if let error = error {
                    call.reject(error.localizedDescription)
                    return
                }
                call.resolve(["completed": completed, "activity": activity?.rawValue ?? ""])
            }
            if let pop = sheet.popoverPresentationController {
                pop.sourceView = host.view
                pop.sourceRect = CGRect(x: host.view.bounds.midX, y: host.view.bounds.maxY - 96, width: 1, height: 1)
                pop.permittedArrowDirections = [.down]
            }
            host.present(sheet, animated: true)
        }
    }
}

class HexBridgeViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(HexSharePlugin())
        watchHinge()
        watchFrontColumn()
        linkOtherGames()
    }

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        fillScreen()
    }

    override func viewSafeAreaInsetsDidChange() {
        super.viewSafeAreaInsetsDidChange()
        fillScreen()
    }

    /// The game uses the whole screen. On an iPhone Duo the folded front screen reserves a
    /// full-height column beside its corner camera (about 84 pt of side safe area), and the
    /// open screen a strip beside the status items; every device reserves a band above the
    /// home indicator. The page pads itself with env(safe-area-inset-*), so those areas
    /// stayed empty. In portrait the side insets (only the folded Duo has any) and the
    /// bottom inset are cancelled, so the bar sits at the screen's edge; its buttons are at
    /// the two ends, clear of the home indicator in the middle. On a device with a hinge
    /// the side insets are cancelled in landscape too. Landscape keeps its bottom inset
    /// (the Next button sits mid-screen there, where the home indicator is), a landscape
    /// iPhone keeps its side insets (the Dynamic Island), and the top inset always stays.
    private var hasHinge = false

    private func watchHinge() {
        if #available(iOS 27.1, *) {
            view.addInteraction(UIHingeInteraction { [weak self] _, update in
                MainActor.assumeIsolated {
                    self?.hasHinge = update.hinge != nil
                    self?.fillScreen()
                }
            })
        }
    }

    private func fillScreen() {
        // The window's insets are the system's own, whatever this controller has cancelled.
        guard let system = view.window?.safeAreaInsets else { return }
        let size = view.bounds.size
        let portrait = size.height > size.width
        let sides = portrait || hasHinge
        let want = UIEdgeInsets(top: 0, left: sides ? -system.left : 0,
                                bottom: portrait ? -system.bottom : 0, right: sides ? -system.right : 0)
        if want != additionalSafeAreaInsets { additionalSafeAreaInsets = want }
        let column = portrait ? max(system.left, system.right) : 0
        if column != frontColumn {
            frontColumn = column
            tellFrontColumn()
        }
    }

    /// The folded Duo's camera sits in the top corner of the column the page now covers.
    /// Nothing in play reaches it, but a sheet's close button did. The page gets the
    /// column's width as --front-column and pads sheet headers by it, so the close button
    /// sits beside the camera, not under it.
    private var frontColumn: CGFloat = 0

    private func watchFrontColumn() {
        guard let content = webView?.configuration.userContentController else { return }
        content.add(FrontColumnReady { [weak self] in self?.tellFrontColumn() }, name: "frontColumn")
        content.addUserScript(WKUserScript(source: """
            (function () {
              var style = document.createElement('style');
              style.textContent = 'html[data-front-column] .sheet-head{padding-right:calc(var(--front-column) + 4px)!important}'
                + 'html[data-front-column] .help-overlay{padding-right:var(--front-column)!important}';
              document.head.appendChild(style);
              window.webkit.messageHandlers.frontColumn.postMessage('ready');
            })();
            """, injectionTime: .atDocumentEnd, forMainFrameOnly: true))
    }

    /// The page's "All games" link goes to the web index. In the app it becomes links to
    /// my other games that are live on the App Store: a tap opens the game if it is
    /// installed (its own link scheme), and its App Store page if not.
    private func linkOtherGames() {
        guard let content = webView?.configuration.userContentController else { return }
        let games = OtherGames.all.filter { $0.scheme != OtherGames.own }
        guard !games.isEmpty,
              let data = try? JSONSerialization.data(withJSONObject: games.map { ["name": $0.name, "scheme": $0.scheme, "store": $0.store] }),
              let json = String(data: data, encoding: .utf8) else { return }
        content.add(OtherGameOpener(), name: "otherGame")
        content.addUserScript(WKUserScript(source: """
            (function () {
              var games = \(json);
              function links() {
                var box = document.createElement('span');
                box.append('More games: ');
                games.forEach(function (g, i) {
                  var a = document.createElement('a');
                  a.href = g.store; a.textContent = g.name;
                  a.addEventListener('click', function (e) {
                    e.preventDefault();
                    window.webkit.messageHandlers.otherGame.postMessage({ scheme: g.scheme, store: g.store });
                  });
                  if (i) box.append(', ');
                  box.append(a);
                });
                return box;
              }
              document.querySelectorAll('.sheet-foot a').forEach(function (a) {
                if (a.textContent.trim() === 'All games') a.replaceWith(links());
              });
              document.querySelectorAll('nav.menu-links').forEach(function (nav) {
                var sep = document.createElement('span');
                sep.className = 'menu-links-sep'; sep.setAttribute('aria-hidden', 'true'); sep.textContent = '\u{00B7}';
                nav.prepend(links(), sep);
              });
            })();
            """, injectionTime: .atDocumentEnd, forMainFrameOnly: true))
    }

    private func tellFrontColumn() {
        let width = Int(frontColumn.rounded())
        webView?.evaluateJavaScript(
            "document.documentElement.style.setProperty('--front-column','\(width)px');"
            + "document.documentElement.toggleAttribute('data-front-column',\(width > 0));",
            completionHandler: nil)
    }

    #if DEBUG
    // Store-screenshot hook (Debug builds only, absent from Release): launch with
    // `-HexShot "theme=dark&deal=1"` and the game reloads with that query, so
    // scripts/capture-duo.sh needs no taps. Logs "HexShot: <query>" when applied.
    private var hexShotApplied = false
    override open func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        let args = ProcessInfo.processInfo.arguments
        guard !hexShotApplied, let i = args.firstIndex(of: "-HexShot"), i + 1 < args.count,
              let url = URL(string: "capacitor://localhost/index.html?" + args[i + 1]) else { return }
        hexShotApplied = true
        NSLog("HexShot: %@", args[i + 1])
        bridge?.webView?.load(URLRequest(url: url))
    }
    #endif
}

/// Calls back when the page says it has loaded and wants the camera column's width.
private final class FrontColumnReady: NSObject, WKScriptMessageHandler {
    private let ready: () -> Void
    init(_ ready: @escaping () -> Void) { self.ready = ready }
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        if message.frameInfo.isMainFrame { ready() }
    }
}

/// My games that are live on the App Store, for the cross-links. `scheme` is the link
/// scheme each app registers in its Info.plist; `own` is this app's.
private enum OtherGames {
    static let own = "playhexsweeper"
    static let all: [(name: String, scheme: String, store: String)] = [
        ("Slant", "playslant", "https://apps.apple.com/app/id6834941283"),
        ("Notan", "playnotan", "https://apps.apple.com/app/id6834676784"),
        ("Hexsweeper", "playhexsweeper", "https://apps.apple.com/app/id6768871973"),
        ("Weaves", "playweaves", "https://apps.apple.com/app/id6841159138"),
        ("Akari", "playakari", "https://apps.apple.com/app/id6841230427"),
        ("Towers", "playtowers", "https://apps.apple.com/app/id6841623300"),
        ("Cast", "playcast", "https://apps.apple.com/app/id6841623803"),
    ]
}

/// Opens another of my games, or its App Store page when it is not installed. Only the
/// pairs listed in OtherGames are accepted.
private final class OtherGameOpener: NSObject, WKScriptMessageHandler {
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, let body = message.body as? [String: Any],
              let scheme = body["scheme"] as? String, let store = body["store"] as? String,
              OtherGames.all.contains(where: { $0.scheme == scheme && $0.store == store }),
              let game = URL(string: scheme + "://"), let page = URL(string: store) else { return }
        UIApplication.shared.open(game, options: [:]) { opened in
            if !opened { UIApplication.shared.open(page) }
        }
    }
}
