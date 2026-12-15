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
    // 探测脚本：结果写入 document.title，原生层读标题（绕开 evaluateJavaScript
    // 返回值序列化 "unsupported type" 的坑）；脚本末尾补 0 保证 completion value 可序列化
    private static let probeJS = """
    (function(){
      var o = {};
      try {
        o.stage = String(window.__mieBootStage || 'not set');
        o.booted = !!window.__mieBooted;
        o.ready = document.readyState;
        o.bodyKids = document.body ? document.body.children.length : -1;
        o.screens = document.querySelectorAll('.screen').length;
        o.active = document.querySelectorAll('.screen.active').length;
        var h = document.getElementById('home-screen');
        o.homeHTML = h ? h.innerHTML.length : -1;
        var n = 0, sz = 0, names = [];
        try {
          for (var i = 0; i < localStorage.length; i++) {
            var k = localStorage.key(i); n++;
            try { sz += (localStorage.getItem(k) || '').length; } catch(e2) {}
            if (names.length < 24) names.push(k);
          }
          o.lsKeys = n; o.lsKB = Math.round(sz / 1024);
          o.lsSample = names.join('|').slice(0, 300);
        } catch(e) { o.lsErr = String(e).slice(0, 120); }
        o.lastErr = String(localStorage.getItem('mie_boot_error') || '(none)').slice(0, 260);
        var ids = ['app-loading', 'mist-splash', 'home-screen', 'more-screen'];
        for (var j = 0; j < ids.length; j++) {
          var el = document.getElementById(ids[j]);
          if (el) {
            var cs = window.getComputedStyle(el);
            o[ids[j]] = cs.display + '/' + cs.visibility + '/z' + cs.zIndex + '/op' + cs.opacity;
          } else { o[ids[j]] = 'absent'; }
        }
        o.bodyClass = String(document.body ? document.body.className : '').slice(0, 120);
      } catch(e) { o.fatal = String(e && e.message || e).slice(0, 200); }
      try { document.title = 'PROBE::' + JSON.stringify(o); } catch(e2) {
        document.title = 'PROBE::FATAL:' + String(e2).slice(0, 200);
      }
      return 0;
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

                    // 结果经 document.title 回传：稍等一拍再读标题
                    DispatchQueue.main.asyncAfter(deadline: .now() + 0.4) {
                        var text = "JS 探测耗时: " + elapsed + "s（线程活着）\n"
                        var payload: String? = nil
                        let title = web.title ?? ""
                        if title.hasPrefix("PROBE::") {
                            payload = String(title.dropFirst("PROBE::".count))
                        } else {
                            text += "title 回传缺失: " + String(title.prefix(80))
                        }
                        if let p = payload, let d = p.data(using: .utf8),
                           let obj = (try? JSONSerialization.jsonObject(with: d)) as? [String: Any] {
                            let keys = ["stage", "booted", "ready", "bodyKids", "screens", "active",
                                        "homeHTML", "lsKeys", "lsKB", "lsSample", "lsErr", "lastErr",
                                        "app-loading", "mist-splash", "home-screen", "more-screen",
                                        "bodyClass", "fatal"]
                            var kv: [String] = []
                            for k in keys {
                                if let v = obj[k] { kv.append(k + " = " + String(describing: v)) }
                            }
                            text += "\n" + kv.joined(separator: "\n")

                            // 静默判定：启动完成 + 主屏有内容 + 无历史报错 → 不打扰
                            let booted = (obj["booted"] as? Bool) == true
                            let home = (obj["homeHTML"] as? Int) ?? 0
                            let active = (obj["active"] as? Int) ?? 0
                            let lastErr = (obj["lastErr"] as? String) ?? "(none)"
                            let healthy = booted && home > 0 && active > 0 && lastErr == "(none)"
                            if healthy { return }
                        } else if let e = error {
                            text += "\nJS 错误: " + e.localizedDescription
                        } else if payload == nil {
                            text += "\n(无 payload)"
                        }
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
