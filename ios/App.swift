// Lova Editor's iPhone shell: one full-screen web view that serves the app's own files, and the share sheet.
import AVFoundation
import UIKit
import WebKit

let types = ["html": "text/html", "js": "text/javascript", "mjs": "text/javascript", "css": "text/css", "svg": "image/svg+xml", "json": "application/json",
             "wasm": "application/wasm", "txt": "text/plain", "wav": "audio/wav", "jpg": "image/jpeg", "png": "image/png"]

/// Serves lova://localhost/... from the bundled www folder. The host has to be localhost, so the page counts as secure.
final class Files: NSObject, WKURLSchemeHandler {
    let root = Bundle.main.bundleURL.appendingPathComponent("www").standardizedFileURL
    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        let url = task.request.url!, path = url.path == "/" || url.path.isEmpty ? "/index.html" : url.path
        let file = root.appendingPathComponent(path).standardizedFileURL
        let data = file.path.hasPrefix(root.path + "/") ? try? Data(contentsOf: file, options: .mappedIfSafe) : nil
        let headers = ["Content-Type": types[file.pathExtension] ?? "application/octet-stream", "Content-Length": String(data?.count ?? 0), "Cache-Control": "no-cache"]
        task.didReceive(HTTPURLResponse(url: url, statusCode: data == nil ? 404 : 200, httpVersion: "HTTP/1.1", headerFields: headers)!)
        task.didReceive(data ?? Data())
        task.didFinish()
    }
    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {} // start answers in one go, so there is nothing to stop
}

final class Main: UIViewController, WKScriptMessageHandlerWithReply, WKNavigationDelegate {
    var web: WKWebView!, out: FileHandle?, file: URL?
    let folder = FileManager.default.temporaryDirectory.appendingPathComponent("share")
    var light = false
    override var preferredStatusBarStyle: UIStatusBarStyle { light ? .darkContent : .lightContent }
    override func viewDidLoad() {
        super.viewDidLoad()
        let c = WKWebViewConfiguration()
        c.setURLSchemeHandler(Files(), forURLScheme: "lova")
        c.allowsInlineMediaPlayback = true
        c.mediaTypesRequiringUserActionForPlayback = []
        c.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "lova")
        let testing = ProcessInfo.processInfo.environment["LOVA_SELFTEST"]
        if testing != nil { // report errors that happen before the self-test itself is running
            c.userContentController.addUserScript(WKUserScript(source: "addEventListener('error',e=>webkit.messageHandlers.lova.postMessage({op:'log',text:'PAGE ERROR '+(e.message||(e.target&&(e.target.src||e.target.href)))}),true);addEventListener('unhandledrejection',e=>webkit.messageHandlers.lova.postMessage({op:'log',text:'PAGE REJECTION '+e.reason}));addEventListener('securitypolicyviolation',e=>webkit.messageHandlers.lova.postMessage({op:'log',text:'CSP '+e.violatedDirective+' '+e.blockedURI}))", injectionTime: .atDocumentStart, forMainFrameOnly: true))
        }
        web = WKWebView(frame: view.bounds, configuration: c)
        web.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        web.navigationDelegate = self
        web.isOpaque = false
        let dark = UIColor(red: 0.078, green: 0.071, blue: 0.063, alpha: 1)
        view.backgroundColor = dark; web.backgroundColor = dark
        web.scrollView.bounces = false
        web.scrollView.contentInsetAdjustmentBehavior = .never
        view.addSubview(web)
        let test = testing.map { "?selftest=" + $0 } ?? ""
        web.load(URLRequest(url: URL(string: "lova://localhost/index.html" + test)!))
    }
    func userContentController(_ u: WKUserContentController, didReceive message: WKScriptMessage, replyHandler reply: @escaping (Any?, String?) -> Void) {
        guard let m = message.body as? [String: Any], let op = m["op"] as? String else { return reply(nil, "Bad message") }
        do {
            switch op {
            case "begin":
                try? out?.close(); try? FileManager.default.removeItem(at: folder)
                try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
                let name = ((m["name"] as? String ?? "") as NSString).lastPathComponent, f = folder.appendingPathComponent(name.isEmpty ? "Lova" : name)
                guard FileManager.default.createFile(atPath: f.path, contents: nil) else { throw CocoaError(.fileWriteUnknown) }
                out = try FileHandle(forWritingTo: f); file = f
            case "chunk":
                guard let out, let d = Data(base64Encoded: m["data"] as? String ?? "") else { throw CocoaError(.fileWriteUnknown) }
                try out.write(contentsOf: d)
            case "share":
                guard let out, let file else { throw CocoaError(.fileNoSuchFile) }
                try out.close(); self.out = nil
                let s = UIActivityViewController(activityItems: [file], applicationActivities: nil)
                s.popoverPresentationController?.sourceView = view
                s.popoverPresentationController?.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 1, height: 1)
                s.popoverPresentationController?.permittedArrowDirections = []
                present(s, animated: true)
            case "size": // used by the self-test to check that a file arrived whole
                return reply(try file.map { try FileManager.default.attributesOfItem(atPath: $0.path)[.size] as? Int ?? -1 } ?? -1, nil)
            case "awake": UIApplication.shared.isIdleTimerDisabled = m["on"] as? Bool ?? false
            case "light": light = m["on"] as? Bool ?? false; setNeedsStatusBarAppearanceUpdate()
            case "log": print(m["text"] as? String ?? ""); fflush(stdout)
            default: return reply(nil, "Unknown request")
            }
            reply(true, nil)
        } catch { reply(nil, "The file could not be saved. The iPhone may be out of space.") }
    }
    func webView(_ w: WKWebView, decidePolicyFor a: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        decisionHandler(a.request.url?.scheme == "lova" ? .allow : .cancel)
    }
    // iOS can end the page to free memory. Projects are saved as you go, so opening it again is enough.
    func webViewWebContentProcessDidTerminate(_ w: WKWebView) { print("WEB CONTENT ENDED"); fflush(stdout); UIApplication.shared.isIdleTimerDisabled = false; w.reload() }
}

@main final class App: UIResponder, UIApplicationDelegate {
    var window: UIWindow?
    func application(_ a: UIApplication, didFinishLaunchingWithOptions o: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        try? AVAudioSession.sharedInstance().setCategory(.playback) // sound also plays when the ring switch is on silent
        window = UIWindow(frame: UIScreen.main.bounds)
        window!.rootViewController = Main()
        window!.makeKeyAndVisible()
        return true
    }
}
