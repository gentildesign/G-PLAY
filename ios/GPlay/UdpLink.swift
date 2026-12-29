import Foundation

/// Messages rapides, en Wi-Fi ou par le partage de connexion.
final class UdpLink {
    var received: ((String, Int, Data) -> Void)?
    private var fd: Int32 = -1
    private var source: DispatchSourceRead?
    private let queue = DispatchQueue(label: "cd.gplay.udp", qos: .userInteractive)

    func open() { queue.async { self.start() } }

    private func start() {
        source?.cancel(); source = nil
        let s = socket(AF_INET, SOCK_DGRAM, 0); guard s >= 0 else { fd = -1; return }
        var on: Int32 = 1, tos: Int32 = 0xB8
        setsockopt(s, SOL_SOCKET, SO_NOSIGPIPE, &on, 4); setsockopt(s, IPPROTO_IP, IP_TOS, &tos, 4)   // 0xB8 : prioritaire dans la file du Wi-Fi
        _ = fcntl(s, F_SETFL, O_NONBLOCK); fd = s
        let r = DispatchSource.makeReadSource(fileDescriptor: s, queue: queue)
        r.setEventHandler { [weak self] in self?.read(s) }; r.setCancelHandler { close(s) }; r.resume(); source = r
    }

    private func read(_ s: Int32) {
        var b = [UInt8](repeating: 0, count: 1500)
        while true {
            var from = sockaddr_in(), size = socklen_t(MemoryLayout<sockaddr_in>.size)
            let n = withUnsafeMutablePointer(to: &from) { $0.withMemoryRebound(to: sockaddr.self, capacity: 1) { recvfrom(s, &b, b.count, 0, $0, &size) } }
            if n <= 0 { return }
            if n < 4 || b[0] != 0x47 || b[1] != 0x50 { continue }
            received?(Self.text(from.sin_addr), Int(UInt16(bigEndian: from.sin_port)), Data(b[0..<n]))
        }
    }

    func send(_ address: String, _ port: Int, _ data: Data) { var a = in_addr(); if inet_pton(AF_INET, address, &a) == 1 { queue.async { self.push(a, port, data) } } }

    private func push(_ a: in_addr, _ port: Int, _ data: Data) {
        guard fd >= 0 else { return }
        var to = sockaddr_in(); to.sin_len = UInt8(MemoryLayout<sockaddr_in>.size); to.sin_family = sa_family_t(AF_INET); to.sin_port = UInt16(truncatingIfNeeded: port).bigEndian; to.sin_addr = a
        let n = data.withUnsafeBytes { d in withUnsafePointer(to: &to) { $0.withMemoryRebound(to: sockaddr.self, capacity: 1) { sendto(fd, d.baseAddress, d.count, 0, $0, socklen_t(MemoryLayout<sockaddr_in>.size)) } } }
        // iOS ferme les prises d'une application restée cachée
        if n < 0 && [EPIPE, ENOTCONN, EBADF].contains(errno) { start() }
    }

    /// Apple réserve l'appel à tous (diffusion) à certaines applications : on appelle donc chaque adresse du réseau.
    func scan(_ port: Int, _ data: Data) {
        queue.async {
            for n in Self.nets() where n.prefix <= 30 {
                let bits = max(n.prefix, 24), mask = UInt32.max << UInt32(32 - bits), base = n.ip & mask
                for ip in (base + 1)..<(base | ~mask) where ip != n.ip { self.push(in_addr(s_addr: ip.bigEndian), port, data) }
            }
        }
    }

    func networks() -> String {
        let a = Self.nets().map { ["kind": $0.kind, "address": Self.text(in_addr(s_addr: $0.ip.bigEndian)), "prefix": $0.prefix] as [String: Any] }
        return (try? JSONSerialization.data(withJSONObject: a)).flatMap { String(data: $0, encoding: .utf8) } ?? "[]"
    }

    private static func nets() -> [(kind: String, ip: UInt32, prefix: Int)] {
        var first: UnsafeMutablePointer<ifaddrs>?, all: [(kind: String, ip: UInt32, prefix: Int)] = []
        guard getifaddrs(&first) == 0 else { return [] }; defer { freeifaddrs(first) }
        var next = first
        while let i = next?.pointee {
            next = i.ifa_next; let name = String(cString: i.ifa_name)
            guard let a = i.ifa_addr, a.pointee.sa_family == sa_family_t(AF_INET), let m = i.ifa_netmask, i.ifa_flags & UInt32(IFF_UP) != 0 else { continue }
            // en0 : Wi-Fi. bridge : partage de connexion, que le PC le rejoigne en Wi-Fi, par câble ou en Bluetooth
            guard let kind = name == "en0" ? "wifi" : name.hasPrefix("bridge") ? "partage" : name.hasPrefix("en") ? "ethernet" : nil else { continue }
            func value(_ p: UnsafeMutablePointer<sockaddr>) -> UInt32 { p.withMemoryRebound(to: sockaddr_in.self, capacity: 1) { UInt32(bigEndian: $0.pointee.sin_addr.s_addr) } }
            all.append((kind, value(a), value(m).nonzeroBitCount))
        }
        return all
    }

    private static func text(_ a: in_addr) -> String { var a = a, b = [CChar](repeating: 0, count: Int(INET_ADDRSTRLEN)); inet_ntop(AF_INET, &a, &b, socklen_t(b.count)); return String(cString: b) }
}
