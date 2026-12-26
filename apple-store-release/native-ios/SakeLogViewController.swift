import UIKit
import Capacitor

class SakeLogViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(SakeLogPrintPlugin())
    }
}
