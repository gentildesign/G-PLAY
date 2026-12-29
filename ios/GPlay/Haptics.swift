import CoreHaptics
import UIKit

/// Vibrations du jeu (deux moteurs) et petit coup sous le doigt.
final class Haptics {
    let present = CHHapticEngine.capabilitiesForHardware().supportsHaptics
    private var engine: CHHapticEngine?, player: CHHapticAdvancedPatternPlayer?
    private let soft = UIImpactFeedbackGenerator(style: .light), clear = UIImpactFeedbackGenerator(style: .rigid), strong = UIImpactFeedbackGenerator(style: .heavy)

    func tick(_ force: Int) { let g = force >= 3 ? strong : force == 2 ? clear : soft; g.impactOccurred(); g.prepare() }

    /// Reste actif jusqu'au prochain appel : large = moteur grave, small = moteur aigu, de 0 à 255.
    func rumble(_ large: Int, _ small: Int) {
        guard present else { return }
        let power = min(1, Float(large) / 255 + Float(small) / 255 * 0.6)
        guard power > 0.03 else { try? player?.stop(atTime: 0); player = nil; return }
        let sharp = Float(small) / Float(max(1, large + small))
        do {
            if player == nil { try start() }
            try player?.sendParameters([CHHapticDynamicParameter(parameterID: .hapticIntensityControl, value: power, relativeTime: 0), CHHapticDynamicParameter(parameterID: .hapticSharpnessControl, value: sharp - 0.5, relativeTime: 0)], atTime: 0)
        } catch { player = nil; engine = nil }
    }

    private func start() throws {
        if engine == nil { let e = try CHHapticEngine(); e.isAutoShutdownEnabled = true; e.playsHapticsOnly = true; e.resetHandler = { [weak self] in DispatchQueue.main.async { self?.player = nil } }; e.stoppedHandler = { [weak self] _ in DispatchQueue.main.async { self?.player = nil } }; engine = e }
        try engine?.start()
        let event = CHHapticEvent(eventType: .hapticContinuous, parameters: [CHHapticEventParameter(parameterID: .hapticIntensity, value: 1), CHHapticEventParameter(parameterID: .hapticSharpness, value: 0.5)], relativeTime: 0, duration: 20)
        let p = try engine?.makeAdvancedPlayer(with: CHHapticPattern(events: [event], parameters: [])); p?.loopEnabled = true; try p?.start(atTime: 0); player = p
    }
}
