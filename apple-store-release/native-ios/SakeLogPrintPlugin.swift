import UIKit
import Capacitor

@objc(SakeLogPrintPlugin)
public class SakeLogPrintPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "SakeLogPrintPlugin"
    public let jsName = "SakeLogPrint"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "print", returnType: CAPPluginReturnPromise)
    ]

    @objc func print(_ call: CAPPluginCall) {
        let jobName = call.getString("jobName") ?? "SakeLog V2"
        DispatchQueue.main.async { [weak self] in
            guard let webView = self?.bridge?.webView else {
                call.reject("WebViewが準備できていません")
                return
            }
            let printInfo = UIPrintInfo(dictionary: nil)
            printInfo.outputType = .general
            printInfo.jobName = jobName

            let controller = UIPrintInteractionController.shared
            controller.printInfo = printInfo
            controller.printFormatter = webView.viewPrintFormatter()

            let completion: UIPrintInteractionController.CompletionHandler = { _, _, error in
                if let error = error {
                    call.reject("印刷画面を開けませんでした: \(error.localizedDescription)")
                } else {
                    call.resolve()
                }
            }

            if UIDevice.current.userInterfaceIdiom == .pad, let view = self?.bridge?.viewController?.view {
                let rect = CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 1, height: 1)
                controller.present(from: rect, in: view, animated: true, completionHandler: completion)
            } else {
                controller.present(animated: true, completionHandler: completion)
            }
        }
    }
}
