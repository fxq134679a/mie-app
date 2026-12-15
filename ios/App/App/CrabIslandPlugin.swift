import Foundation
import Capacitor
import ActivityKit

// 灵动岛桥接插件：JS 侧 window.Capacitor.Plugins.CrabIsland
//   start({ key, title, detail, accent })  开一条实时活动（会先关掉旧的）
//   stop()                                  关掉
//   isRunning()                             查询
@objc(CrabIslandPlugin)
public class CrabIslandPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "CrabIslandPlugin"
    public let jsName = "CrabIsland"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "start", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stop", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "isRunning", returnType: CAPPluginReturnPromise)
    ]

    @objc func isRunning(_ call: CAPPluginCall) {
        if #available(iOS 16.1, *) {
            call.resolve(["running": !Activity<CrabActivityAttributes>.activities.isEmpty])
        } else {
            call.resolve(["running": false])
        }
    }

    @objc func start(_ call: CAPPluginCall) {
        guard #available(iOS 16.2, *) else {
            call.reject("灵动岛需要 iOS 16.2 以上")
            return
        }
        var key = call.getString("key") ?? "在钓鱼"
        let title = call.getString("title") ?? "灵动岛"
        let detail = call.getString("detail") ?? ""
        let accent = UInt32(call.getInt("accent") ?? 0x7FD1E8)
        // 状态表 CRAB_STATES_2 的键是中文名；兼容老网页传的 fish/care 这类短名，
        // 否则查不到状态会在岛上渲染成透明（看起来“什么都没发生”）
        let alias: [String: String] = [
            "fish": "在钓鱼", "care": "惦记你身体", "letter": "在给你写信",
            "window": "在看外面", "travel": "出门走走", "food": "在挑吃的",
        ]
        if let zh = alias[key] { key = zh }

        if !ActivityAuthorizationInfo().areActivitiesEnabled {
            call.reject("系统设置里「实时活动」被关掉了：设置 → 面容ID与密码（或通知）→ 实时活动")
            return
        }

        let attributes = CrabActivityAttributes(key: key, title: title, detail: detail, accent: accent)
        let state = CrabActivityAttributes.ContentState(since: Date())

        // 同一时间只留一条：先把旧的都关了（end 的重载要 ActivityContent 包装）
        let old = Activity<CrabActivityAttributes>.activities
        for a in old {
            Task { await a.end(ActivityContent(state: state, staleDate: nil), dismissalPolicy: .immediate) }
        }

        do {
            let content = ActivityContent(state: state, staleDate: Date().addingTimeInterval(11 * 3600))
            _ = try Activity<CrabActivityAttributes>.request(
                attributes: attributes,
                content: content,
                pushType: nil
            )
            call.resolve()
        } catch {
            call.reject("实时活动启动失败：\(error.localizedDescription)")
        }
    }

    @objc func stop(_ call: CAPPluginCall) {
        guard #available(iOS 16.2, *) else {
            call.resolve()
            return
        }
        for a in Activity<CrabActivityAttributes>.activities {
            Task { await a.end(dismissalPolicy: .immediate) }
        }
        call.resolve()
    }
}
