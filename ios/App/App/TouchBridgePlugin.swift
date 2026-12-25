import Foundation
import UIKit
import Capacitor
import AVKit
import AVFoundation
import CoreMedia
import CoreVideo
import QuartzCore

// 触感空间 · 原生震动 + 画中画保活桥插件：JS 侧 window.Capacitor.Plugins.TouchBridge
// 1) vibrate({duration})：用 UIImpactFeedbackGenerator 按强度触发一次触感
// 2) pipStart / pipStop / pipStatus：iPhone App 原生画中画保活小窗
//    iPhone 的 WKWebView 里，canvas.captureStream() 的 MediaStream 视频拿不到画中画
//    （WebKit 系统限制），所以画中画改由原生 AVKit 承载：
//    AVSampleBufferDisplayLayer 持续渲染「后台连线中」呼吸画面 → AVPictureInPictureController 小窗。
//    小窗在系统里时 App 不会被挂起；音频会话用 .playback + .mixWithOthers（不发声、不打断别家音乐）。
@objc(TouchBridgePlugin)
public class TouchBridgePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "TouchBridgePlugin"
    public let jsName = "TouchBridge"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "vibrate", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "pipStart", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "pipStop", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "pipStatus", returnType: CAPPluginReturnPromise)
    ]

    private let generator = UIImpactFeedbackGenerator(style: .light)

    // ---- 原生画中画状态 ----
    private var pipController: AVPictureInPictureController?
    private var pipLayer: AVSampleBufferDisplayLayer?
    private var pipHostView: UIView?
    private var pipFrameTimer: Timer?
    private var pipFormat: CMVideoFormatDescription?
    private var pipCiContext: CIContext?
    private var pipStartedAt = Date()
    private var pipPaused = false
    private var pipWantsStart = false
    private var pipPossibleObservation: NSKeyValueObservation?
    private var pipAudioActive = false
    private var pipAudioEngine: AVAudioEngine?
    private var pipAudioPlayer: AVAudioPlayerNode?
    private var pipAudioBuffer: AVAudioPCMBuffer?
    private var pipLastError = ""
    private var pipStopWaiters: [CAPPluginCall] = []
    private let pipWidth = 320
    private let pipHeight = 180

    override public func load() {
        DispatchQueue.main.async { [weak self] in
            guard let wv = self?.webView else { return }
            wv.configuration.mediaTypesRequiringUserActionForPlayback = []
            // 显式放开 WKWebView 的网页画中画（系统默认就是 true，写上更稳妥）
            wv.configuration.allowsPictureInPictureMediaPlayback = true
        }
    }

    @objc func vibrate(_ call: CAPPluginCall) {
        // 时长 → 强度：5ms≈0.3（轻抚），33ms≈1.0（按实）
        let ms = call.getInt("duration") ?? 10
        let clamped = Double(max(4, min(33, ms)))
        let intensity = 0.3 + (clamped - 4) / 29.0 * 0.7
        DispatchQueue.main.async { [generator] in
            generator.impactOccurred(intensity: CGFloat(min(1.0, max(0.3, intensity))))
            call.resolve()
        }
    }

    // MARK: - 画中画插件方法

    @objc func pipStart(_ call: CAPPluginCall) {
        DispatchQueue.main.async { [weak self] in
            guard let self = self else {
                call.resolve(["supported": false, "active": false, "reason": "插件已释放"])
                return
            }
            guard self.pipSetupIfNeeded(), let controller = self.pipController else {
                let reason = self.pipLastError.isEmpty ? "系统不支持画中画" : self.pipLastError
                call.resolve(["supported": false, "active": false, "reason": reason])
                return
            }
            if controller.isPictureInPictureActive {
                self.pipWantsStart = false
                call.resolve(["supported": true, "active": true])
                return
            }

            self.activatePipAudioSession()
            self.pipLastError = ""
            self.pipPaused = false
            self.pipStartedAt = Date()
            self.startPipFrameTimer()
            self.renderPipFrame()
            self.pipWantsStart = true

            if controller.isPictureInPicturePossible {
                self.pipWantsStart = false
                controller.startPictureInPicture()
            } else {
                // 刚挂上图层时系统可能还没准备好，等 isPictureInPicturePossible 变 true 再拉起
                DispatchQueue.main.asyncAfter(deadline: .now() + 3.0) { [weak self] in
                    guard let self = self, let c = self.pipController else { return }
                    if self.pipWantsStart && !c.isPictureInPictureActive {
                        self.pipWantsStart = false
                        if self.pipLastError.isEmpty {
                            self.pipLastError = "画中画小窗没有弹出，请保持 App 在前台再点一次"
                        }
                        self.teardownPipAfterStop()
                        self.notifyListeners("pipStateChanged", data: [
                            "active": false,
                            "reason": self.pipLastError
                        ])
                    }
                }
            }
            call.resolve([
                "supported": true,
                "active": controller.isPictureInPictureActive,
                "possible": controller.isPictureInPicturePossible
            ])
        }
    }

    @objc func pipStop(_ call: CAPPluginCall) {
        DispatchQueue.main.async { [weak self] in
            guard let self = self else {
                call.resolve(["active": false])
                return
            }
            self.pipWantsStart = false
            self.stopPipFrameTimer()
            guard let controller = self.pipController, controller.isPictureInPictureActive else {
                self.teardownPipAfterStop()
                call.resolve(["active": false])
                return
            }
            self.pipStopWaiters.append(call)
            controller.stopPictureInPicture()
            DispatchQueue.main.asyncAfter(deadline: .now() + 1.0) { [weak self] in
                self?.flushPipStopWaiters()
            }
        }
    }

    @objc func pipStatus(_ call: CAPPluginCall) {
        DispatchQueue.main.async { [weak self] in
            guard let self = self else {
                call.resolve(["supported": false, "active": false])
                return
            }
            let active = self.pipController?.isPictureInPictureActive ?? false
            call.resolve([
                "supported": AVPictureInPictureController.isPictureInPictureSupported(),
                "active": active,
                "possible": self.pipController?.isPictureInPicturePossible ?? false,
                "reason": self.pipLastError
            ])
        }
    }

    // MARK: - 画中画搭建与逐帧渲染

    private func pipTargetView() -> UIView? {
        if let wv = self.webView, let win = wv.window {
            return win
        }
        let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
        for scene in scenes {
            if let win = scene.windows.first(where: { $0.isKeyWindow }) ?? scene.windows.first {
                return win
            }
        }
        return nil
    }

    private func pipSetupIfNeeded() -> Bool {
        if pipController != nil { return true }
        guard AVPictureInPictureController.isPictureInPictureSupported() else {
            pipLastError = "设备不支持画中画"
            return false
        }
        guard let host = pipTargetView() else {
            pipLastError = "找不到 App 窗口"
            return false
        }
        guard let format = makePipFormat() else {
            pipLastError = "画中画图层初始化失败"
            return false
        }
        pipFormat = format
        pipCiContext = CIContext(options: nil)

        let layer = AVSampleBufferDisplayLayer()
        layer.videoGravity = .resizeAspect
        layer.frame = CGRect(x: 0, y: 0, width: pipWidth, height: pipHeight)
        layer.backgroundColor = UIColor(red: 0.063, green: 0.063, blue: 0.078, alpha: 1).cgColor

        // 把承载图层放到窗口最底层（被网页内容挡住，不干扰界面），但保持它在窗口层级里
        let container = UIView(frame: CGRect(x: 0, y: 0, width: pipWidth, height: pipHeight))
        container.backgroundColor = .clear
        container.isUserInteractionEnabled = false
        container.layer.addSublayer(layer)
        host.insertSubview(container, at: 0)
        pipLayer = layer
        pipHostView = container

        let source = AVPictureInPictureController.ContentSource(
            sampleBufferDisplayLayer: layer,
            playbackDelegate: self
        )
        let controller = AVPictureInPictureController(contentSource: source)
        controller.delegate = self
        controller.canStartPictureInPictureAutomaticallyFromInline = false
        controller.requiresLinearPlayback = true
        pipController = controller

        pipPossibleObservation = controller.observe(\.isPictureInPicturePossible, options: [.new]) { [weak self] _, change in
            guard let self = self, change.newValue == true, self.pipWantsStart else { return }
            DispatchQueue.main.async {
                guard let c = self.pipController, !c.isPictureInPictureActive else { return }
                self.pipWantsStart = false
                c.startPictureInPicture()
            }
        }
        return true
    }

    private func makePipFormat() -> CMVideoFormatDescription? {
        var format: CMVideoFormatDescription?
        let status = CMVideoFormatDescriptionCreate(
            allocator: kCFAllocatorDefault,
            codecType: kCVPixelFormatType_32BGRA,
            width: Int32(pipWidth),
            height: Int32(pipHeight),
            extensions: nil,
            formatDescriptionOut: &format
        )
        return status == noErr ? format : nil
    }

    private func activatePipAudioSession() {
        if pipAudioActive {
            if pipAudioEngine == nil { startPipSilentAudio() }
            return
        }
        do {
            let session = AVAudioSession.sharedInstance()
            try session.setCategory(.playback, mode: .moviePlayback, options: [.mixWithOthers])
            try session.setActive(true, options: [])
            pipAudioActive = true
            startPipSilentAudio()
        } catch {
            // 音频会话失败不直接判死，继续尝试拉起画中画小窗
            pipLastError = "后台音频会话配置失败：\(error.localizedDescription)"
        }
    }

    // 画中画小窗在后台时还需要真实的后台音频 IO，系统才不会把 App 挂起。
    // 用一个 40Hz、几乎听不见的极小音量循环音（.mixWithOthers，不打断别家音乐，也不上锁屏播放器）。
    private func startPipSilentAudio() {
        if let engine = pipAudioEngine, engine.isRunning { return }
        stopPipSilentAudio()
        do {
            let engine = AVAudioEngine()
            let player = AVAudioPlayerNode()
            let sampleRate = 44100.0
            guard let format = AVAudioFormat(standardFormatWithSampleRate: sampleRate, channels: 1),
                  let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: AVAudioFrameCount(sampleRate)) else {
                return
            }
            buffer.frameLength = buffer.frameCapacity
            if let channel = buffer.floatChannelData?[0] {
                let frames = Int(buffer.frameLength)
                let phaseInc = 2.0 * Double.pi * 40.0 / sampleRate
                for i in 0..<frames {
                    channel[i] = Float(sin(Double(i) * phaseInc) * 0.0005)
                }
            }
            engine.attach(player)
            engine.connect(player, to: engine.mainMixerNode, format: format)
            engine.prepare()
            try engine.start()
            player.scheduleBuffer(buffer, at: nil, options: [.loops], completionHandler: nil)
            player.play()
            pipAudioEngine = engine
            pipAudioPlayer = player
            pipAudioBuffer = buffer
        } catch {
            stopPipSilentAudio()
        }
    }

    private func stopPipSilentAudio() {
        pipAudioPlayer?.stop()
        pipAudioEngine?.stop()
        pipAudioEngine = nil
        pipAudioPlayer = nil
        pipAudioBuffer = nil
    }

    private func startPipFrameTimer() {
        stopPipFrameTimer()
        let timer = Timer(timeInterval: 0.4, repeats: true) { [weak self] _ in
            self?.renderPipFrame()
        }
        RunLoop.main.add(timer, forMode: .common)
        pipFrameTimer = timer
    }

    private func stopPipFrameTimer() {
        pipFrameTimer?.invalidate()
        pipFrameTimer = nil
    }

    private func renderPipFrame() {
        guard !pipPaused else { return }
        guard let layer = pipLayer, let format = pipFormat, let ciContext = pipCiContext else { return }

        let size = CGSize(width: CGFloat(pipWidth), height: CGFloat(pipHeight))
        let formatRenderer = UIGraphicsImageRendererFormat()
        formatRenderer.scale = 1
        formatRenderer.opaque = true
        let renderer = UIGraphicsImageRenderer(size: size, format: formatRenderer)
        let image = renderer.image { ctx in
            UIColor(red: 0.063, green: 0.063, blue: 0.078, alpha: 1).setFill()
            ctx.fill(CGRect(origin: .zero, size: size))

            // 呼吸圆点：画面持续变化，防止系统判定静止画面而回收
            let t = Date().timeIntervalSince(self.pipStartedAt)
            let radius: CGFloat = 13 + CGFloat(sin(t * .pi * 2 / 4)) * 5
            let center = CGPoint(x: size.width / 2, y: size.height / 2 - 16)
            let cg = ctx.cgContext
            cg.setFillColor(UIColor(red: 0.353, green: 0.784, blue: 0.659, alpha: 1).cgColor)
            cg.fillEllipse(in: CGRect(x: center.x - radius, y: center.y - radius, width: radius * 2, height: radius * 2))

            let attrs: [NSAttributedString.Key: Any] = [
                .font: UIFont.systemFont(ofSize: 17, weight: .medium),
                .foregroundColor: UIColor(red: 0.71, green: 0.71, blue: 0.76, alpha: 1)
            ]
            let text = "后台连线中" as NSString
            let textSize = text.size(withAttributes: attrs)
            text.draw(
                at: CGPoint(x: (size.width - textSize.width) / 2, y: center.y + 26),
                withAttributes: attrs
            )
        }
        guard let cgImage = image.cgImage else { return }

        var pixelBuffer: CVPixelBuffer?
        let attrs: [CFString: Any] = [
            kCVPixelBufferCGImageCompatibilityKey: true,
            kCVPixelBufferCGBitmapContextCompatibilityKey: true,
            kCVPixelBufferIOSurfacePropertiesKey: [:] as CFDictionary
        ]
        let createStatus = CVPixelBufferCreate(
            kCFAllocatorDefault,
            pipWidth,
            pipHeight,
            kCVPixelFormatType_32BGRA,
            attrs as CFDictionary,
            &pixelBuffer
        )
        guard createStatus == kCVReturnSuccess, let pb = pixelBuffer else { return }
        let ciImage = CIImage(cgImage: cgImage)
        ciContext.render(
            ciImage,
            to: pb,
            bounds: CGRect(x: 0, y: 0, width: pipWidth, height: pipHeight),
            colorSpace: CGColorSpaceCreateDeviceRGB()
        )

        var timing = CMSampleTimingInfo(
            duration: CMTime(value: 2, timescale: 5),
            presentationTimeStamp: CMClockGetTime(CMClockGetHostTimeClock()),
            decodeTimeStamp: .invalid
        )
        var sampleBuffer: CMSampleBuffer?
        let sbStatus = CMSampleBufferCreateReadyWithImageBuffer(
            allocator: kCFAllocatorDefault,
            imageBuffer: pb,
            formatDescription: format,
            sampleTiming: &timing,
            sampleBufferOut: &sampleBuffer
        )
        guard sbStatus == noErr, let sb = sampleBuffer else { return }
        if let attachments = CMSampleBufferGetSampleAttachmentsArray(sb, createIfNecessary: true),
           CFArrayGetCount(attachments) > 0 {
            let dict = unsafeBitCast(CFArrayGetValueAtIndex(attachments, 0), to: CFMutableDictionary.self)
            CFDictionarySetValue(
                dict,
                Unmanaged.passUnretained(kCMSampleAttachmentKey_DisplayImmediately).toOpaque(),
                Unmanaged.passUnretained(kCFBooleanTrue).toOpaque()
            )
        }
        if layer.status == .failed {
            layer.flush()
        }
        layer.enqueue(sb)
    }

    private func flushPipStopWaiters() {
        let waiters = pipStopWaiters
        pipStopWaiters.removeAll()
        for waiter in waiters {
            waiter.resolve(["active": false])
        }
    }

    private func teardownPipAfterStop() {
        stopPipFrameTimer()
        pipPossibleObservation?.invalidate()
        pipPossibleObservation = nil
        pipLayer?.flushAndRemoveImage()
        pipLayer?.removeFromSuperlayer()
        pipLayer = nil
        pipHostView?.removeFromSuperview()
        pipHostView = nil
        pipController?.delegate = nil
        pipController = nil
        pipPaused = false
        pipWantsStart = false
        stopPipSilentAudio()
        if pipAudioActive {
            pipAudioActive = false
            try? AVAudioSession.sharedInstance().setActive(false, options: [.notifyOthersOnDeactivation])
        }
        flushPipStopWaiters()
    }

    deinit {
        pipFrameTimer?.invalidate()
        pipPossibleObservation?.invalidate()
        pipHostView?.removeFromSuperview()
        pipAudioPlayer?.stop()
        pipAudioEngine?.stop()
        pipController?.stopPictureInPicture()
    }
}

// MARK: - AVPictureInPictureControllerDelegate

extension TouchBridgePlugin: AVPictureInPictureControllerDelegate {
    public func pictureInPictureControllerDidStartPictureInPicture(_ pictureInPictureController: AVPictureInPictureController) {
        pipLastError = ""
        notifyListeners("pipStateChanged", data: ["active": true])
    }

    public func pictureInPictureControllerDidStopPictureInPicture(_ pictureInPictureController: AVPictureInPictureController) {
        teardownPipAfterStop()
        notifyListeners("pipStateChanged", data: ["active": false, "reason": "小窗已关闭"])
    }

    public func pictureInPictureController(
        _ pictureInPictureController: AVPictureInPictureController,
        failedToStartPictureInPictureWithError error: Error
    ) {
        pipLastError = error.localizedDescription
        pipWantsStart = false
        teardownPipAfterStop()
        notifyListeners("pipStateChanged", data: ["active": false, "reason": pipLastError])
    }

    public func pictureInPictureController(
        _ pictureInPictureController: AVPictureInPictureController,
        restoreUserInterfaceForPictureInPictureStopWithCompletionHandler completionHandler: @escaping (Bool) -> Void
    ) {
        completionHandler(true)
    }
}

// MARK: - AVPictureInPictureSampleBufferPlaybackDelegate

extension TouchBridgePlugin: AVPictureInPictureSampleBufferPlaybackDelegate {
    public func pictureInPictureController(
        _ pictureInPictureController: AVPictureInPictureController,
        setPlaying playing: Bool
    ) {
        pipPaused = !playing
    }

    public func pictureInPictureControllerTimeRangeForPlayback(
        _ pictureInPictureController: AVPictureInPictureController
    ) -> CMTimeRange {
        return CMTimeRange(start: .negativeInfinity, duration: .positiveInfinity)
    }

    public func pictureInPictureControllerIsPlaybackPaused(
        _ pictureInPictureController: AVPictureInPictureController
    ) -> Bool {
        return pipPaused
    }

    public func pictureInPictureController(
        _ pictureInPictureController: AVPictureInPictureController,
        didTransitionToRenderSize newRenderSize: CMVideoDimensions
    ) {
    }

    public func pictureInPictureController(
        _ pictureInPictureController: AVPictureInPictureController,
        skipByInterval skipInterval: CMTime,
        completion completionHandler: @escaping () -> Void
    ) {
        completionHandler()
    }
}