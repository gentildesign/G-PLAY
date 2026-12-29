// Faux service USB d'Apple (usbmux) : annonce un iPhone par câble et relie le récepteur à l'application simulée.
import net from 'node:net';
const plist = (x) => `<?xml version="1.0" encoding="UTF-8"?>\n<plist version="1.0">\n<dict>\n${x}\n</dict>\n</plist>\n`;
const reply = (s, x) => { const b = Buffer.from(plist(x)), h = Buffer.alloc(16); [b.length + 16, 1, 8, 1].forEach((v, i) => h.writeUInt32LE(v, i * 4)); s.write(Buffer.concat([h, b])); };
const device = (id, type) => `<dict><key>DeviceID</key><integer>${id}</integer><key>MessageType</key><string>Attached</string><key>Properties</key><dict><key>ConnectionType</key><string>${type}</string><key>SerialNumber</key><string>ESSAI</string></dict></dict>`;

/** @param app reçoit la liaison quand le PC se branche ; le mettre à null simule une application fermée. */
export async function appleService(app) {
  const o = { app, asked: 0 }, server = net.createServer((s) => {
    s.on('error', () => {});
    s.once('data', (d) => {
      const x = d.toString('utf8', 16);
      if (x.includes('ListDevices')) return reply(s, `<key>DeviceList</key><array>${device(7, 'USB')}${device(9, 'Network')}</array>`);
      const p = Number(/<key>PortNumber<\/key><integer>(\d+)/.exec(x)[1]), id = Number(/<key>DeviceID<\/key><integer>(\d+)/.exec(x)[1]); o.asked = ((p & 255) << 8) | (p >> 8);
      if (!o.app || id !== 7) return reply(s, '<key>MessageType</key><string>Result</string><key>Number</key><integer>3</integer>');
      reply(s, '<key>MessageType</key><string>Result</string><key>Number</key><integer>0</integer>'); o.app(s);
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); o.port = server.address().port; o.close = () => server.close(); return o;
}
