import Foundation

/// Liaison par câble : le PC entre par le service USB d'Apple, sans réseau ni données mobiles.
/// La prise n'écoute que l'intérieur de l'iPhone. Chaque message est précédé de sa longueur sur 2 octets.
final class CableLink {
    static let port: UInt16 = 47802
    var opened: (() -> Void)?, closed: (() -> Void)?, received: ((Data) -> Void)?
    private var listener: DispatchSourceRead?, client: DispatchSourceRead?, fd: Int32 = -1
    private var buffer = [UInt8](), waiting = [UInt8]()
    private let queue = DispatchQueue(label: "cd.gplay.cable", qos: .userInteractive)

    func open() { queue.async { self.listen() } }

    private func listen() {
        listener?.cancel(); listener = nil
        let s = socket(AF_INET, SOCK_STREAM, 0); guard s >= 0 else { return }
        var on: Int32 = 1; setsockopt(s, SOL_SOCKET, SO_REUSEADDR, &on, 4)
        var a = sockaddr_in(); a.sin_len = UInt8(MemoryLayout<sockaddr_in>.size); a.sin_family = sa_family_t(AF_INET); a.sin_port = Self.port.bigEndian; a.sin_addr.s_addr = UInt32(0x7F00_0001).bigEndian
        let ok = withUnsafePointer(to: &a) { $0.withMemoryRebound(to: sockaddr.self, capacity: 1) { bind(s, $0, socklen_t(MemoryLayout<sockaddr_in>.size)) } }
        guard ok == 0, Darwin.listen(s, 2) == 0 else { close(s); queue.asyncAfter(deadline: .now() + 0.2) { if self.listener == nil { self.listen() } }; return }
        _ = fcntl(s, F_SETFL, O_NONBLOCK)
        let l = DispatchSource.makeReadSource(fileDescriptor: s, queue: queue)
        l.setEventHandler { [weak self] in let c = accept(s, nil, nil); if c >= 0 { self?.take(c) } }; l.setCancelHandler { close(s) }; l.resume(); listener = l
    }

    private func take(_ c: Int32) {
        drop(tell: false)
        var on: Int32 = 1; setsockopt(c, SOL_SOCKET, SO_NOSIGPIPE, &on, 4); setsockopt(c, IPPROTO_TCP, TCP_NODELAY, &on, 4); _ = fcntl(c, F_SETFL, O_NONBLOCK)
        fd = c; let r = DispatchSource.makeReadSource(fileDescriptor: c, queue: queue)
        r.setEventHandler { [weak self] in self?.read() }; r.setCancelHandler { close(c) }; r.resume(); client = r; opened?()
    }

    private func read() {
        var b = [UInt8](repeating: 0, count: 2048); let n = recv(fd, &b, b.count, 0)
        if n == 0 || (n < 0 && errno != EAGAIN && errno != EINTR) { drop(tell: true); return }
        if n < 0 { return }
        buffer += b[0..<n]
        while buffer.count >= 2 { let size = Int(buffer[0]) | Int(buffer[1]) << 8; if size > 2048 { drop(tell: true); return }; if buffer.count < size + 2 { break }; received?(Data(buffer[2..<(size + 2)])); buffer.removeFirst(size + 2) }
    }

    private func drop(tell: Bool) { guard fd >= 0 else { return }; client?.cancel(); client = nil; fd = -1; buffer = []; waiting = []; if tell { closed?() } }

    /// La page demande si le câble est relié.
    func announce() { queue.async { if self.fd >= 0 { self.opened?() } else { self.closed?() } } }

    func send(_ d: Data) {
        queue.async {
            guard self.fd >= 0 else { return }
            // Liaison engorgée : on n'empile pas de vieilles commandes, l'état complet suit de toute façon
            if self.waiting.isEmpty { self.waiting = [UInt8(d.count & 255), UInt8(d.count >> 8)] + d }
            let n = Darwin.send(self.fd, self.waiting, self.waiting.count, 0)
            if n > 0 { self.waiting.removeFirst(n) } else if n < 0 && errno != EAGAIN && errno != EINTR { self.drop(tell: true) }
        }
    }
}
