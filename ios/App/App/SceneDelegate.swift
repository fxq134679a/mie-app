import UIKit
import Capacitor
import WebKit

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }

        window = UIWindow(windowScene: windowScene)
        window?.rootViewController = CAPBridgeViewController()
        window?.makeKeyAndVisible()

        SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)

        // ==== [临时启动诊断] 原生看门狗：启动 15 秒后探测 JS 状态 ====
        // 白屏排障用：JS 卡死也能用原生面板看到（问题修掉后整段删除）
        DispatchQueue.main.asyncAfter(deadline: .now() + 15.0) { [weak self] in
            self?.runBootProbe()
        }
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        SceneDelegateProxy.shared.scene(scene, openURLContexts: URLContexts)
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        SceneDelegateProxy.shared.scene(scene, continue: userActivity)
    }

    // ==== [临时启动诊断] ====
    // 探测脚本：返回 JSON（不用模板字符串，避免和 Swift 转义打架）
    private static let probeJS = """
    (function(){
      var o = {};
      o.booted = !!window.__mieBooted;
      o.stage = String(window.__mieBootStage || 'not set');
      try { o.bodyKids = document.body ? document.body.children.length : -1; } catch(e) { o.bodyKids = 'ERR'; }
      try { o.screens = document.querySelectorAll('.screen').length; o.active = document.querySelectorAll('.screen.active').length; } catch(e) { o.screens = 'ERR'; }
      try { var n = 0, sz = 0; for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); n++; try { sz += (localStorage.getItem(k) || '').length; } catch(e2) {} } o.lsKeys = n; o.lsKB = Math.round(sz / 1024); } catch(e) { o.lsErr = String(e); }
      try { o.lastErr = String(localStorage.getItem('mie_boot_error') || '(none)').slice(0, 260); } catch(e) {}
      try { var h = document.getElementById('home-screen'); o.homeHTML = h ? h.innerHTML.length : -1; } catch(e) { o.homeHTML = 'ERR'; }
      return JSON.stringify(o);
    })()
    """

    private func runBootProbe() {
        DispatchQueue.main.async { [weak self] in
            guard let self = self else { return }
            guard let vc = self.window?.rootViewController as? CAPBridgeViewController,
                  let web = vc.webView else { return }

            var answered = false
            var alert: UIAlertController? = nil

            func showAlert(_ text: String) {
                if let a = alert {
                    a.message = text
                    return
                }
                let a = UIAlertController(title: "[诊断] 启动状态（临时）", message: text, preferredStyle: .alert)
                a.addAction(UIAlertAction(title: "再查一次", style: .default) { _ in
                    a.dismiss(animated: true)
                    self.runBootProbe()
                })
                a.addAction(UIAlertAction(title: "关闭", style: .cancel))
                vc.present(a, animated: true)
                alert = a
            }

            let start = Date()
            web.evaluateJavaScript(Self.probeJS, completionHandler: { result, error in
                DispatchQueue.main.async {
                    answered = true
                    let elapsed = String(format: "%.1f", Date().timeIntervalSince(start))
                    var lines: [String] = ["JS 探测耗时: " + elapsed + "s（线程活着）"]
                    if let s = result as? String {
                        lines.append("")
                        lines.append(s.replacingOccurrences(of: ",", with: ",\n"))
                    } else if let e = error {
                        lines.append("JS 返回错误: " + e.localizedDescription)
                    } else {
                        lines.append("JS 返回空")
                    }
                    let text = lines.joined(separator: "\n")

                    // 静默判定：启动完成 + 主屏有内容 + 没有历史报错 → 不打扰
                    var healthy = false
                    if let s = result as? String,
                       let data = s.data(using: .utf8),
                       let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any] {
                        let booted = (obj["booted"] as? Bool) == true
                        let home = (obj["homeHTML"] as? Int) ?? 0
                        let active = (obj["active"] as? Int) ?? 0
                        let lastErr = (obj["lastErr"] as? String) ?? "(none)"
                        healthy = booted && home > 0 && active > 0 && lastErr == "(none)"
                    }
                    if !healthy {
                        showAlert(text)
                    }
                }
            })

            // JS 线程冻结时 evaluateJavaScript 永远不回调 → 5 秒后原生直接宣判
            DispatchQueue.main.asyncAfter(deadline: .now() + 5.0) {
                if !answered {
                    showAlert("JS 线程冻结：探测 5 秒无任何响应\n\n= 某个脚本在同步死循环/巨量同步计算里出不来了\n= 这就是白屏的直接原因（下一步按范围抓脚本）")
                }
            }
        }
    }
}
