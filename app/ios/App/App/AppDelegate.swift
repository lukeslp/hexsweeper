import UIKit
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
        let size = view.bounds.size
        let now = additionalSafeAreaInsets
        let seen = view.safeAreaInsets          // system insets plus `now`
        let portrait = size.height > size.width
        let sides = portrait || hasHinge
        let want = UIEdgeInsets(top: 0, left: sides ? now.left - seen.left : 0,
                                bottom: portrait ? now.bottom - seen.bottom : 0, right: sides ? now.right - seen.right : 0)
        if want != now { additionalSafeAreaInsets = want }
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
