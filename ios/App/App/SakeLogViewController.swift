import UIKit
import Capacitor

class SakeLogViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(SakeLogPrintPlugin())
        configureScrollLock()
    }

    override open func viewDidLoad() {
        super.viewDidLoad()
        configureScrollLock()
    }

    override open func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        configureScrollLock()
    }

    // iOS WKWebView の左右ゆれ・斜めバウンス・意図しないピンチ拡大を防止する
    private func configureScrollLock() {
        guard let webView = bridge?.webView else { return }
        webView.allowsBackForwardNavigationGestures = false
        let scrollView = webView.scrollView
        scrollView.alwaysBounceHorizontal = false
        scrollView.showsHorizontalScrollIndicator = false
        scrollView.isDirectionalLockEnabled = true
        scrollView.bouncesZoom = false
        scrollView.minimumZoomScale = 1.0
        scrollView.maximumZoomScale = 1.0
        if scrollView.contentOffset.x != 0 {
            scrollView.contentOffset.x = 0
        }
    }
}
