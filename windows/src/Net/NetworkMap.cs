// Reconnaît par où passe un téléphone : Wi-Fi, câble USB, Bluetooth ou réseau filaire.
using System;
using System.Collections.Generic;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;

namespace GPlay.Net
{
    public sealed class LocalAddress { public IPAddress Address; public string Medium, Name; public bool HasGateway; }

    public static class NetworkMap
    {
        public static List<LocalAddress> Addresses()
        {
            List<LocalAddress> list = new List<LocalAddress>();
            foreach (NetworkInterface n in NetworkInterface.GetAllNetworkInterfaces())
            {
                if (n.OperationalStatus != OperationalStatus.Up || n.NetworkInterfaceType == NetworkInterfaceType.Loopback || n.NetworkInterfaceType == NetworkInterfaceType.Tunnel) continue;
                string medium = Classify(n);
                if (medium == null) continue;
                IPInterfaceProperties p = n.GetIPProperties();
                foreach (UnicastIPAddressInformation u in p.UnicastAddresses)
                {
                    if (u.Address.AddressFamily != AddressFamily.InterNetwork) continue;
                    byte[] b = u.Address.GetAddressBytes();
                    if (b[0] == 169 && b[1] == 254) continue;
                    LocalAddress a = new LocalAddress(); a.Address = u.Address; a.Medium = medium; a.Name = n.Name;
                    foreach (GatewayIPAddressInformation g in p.GatewayAddresses) if (g.Address.AddressFamily == AddressFamily.InterNetwork && !g.Address.Equals(IPAddress.Any)) a.HasGateway = true;
                    list.Add(a);
                }
            }
            // Le chemin le plus probable en premier : Wi-Fi relié à une box, puis câble
            list.Sort(delegate(LocalAddress x, LocalAddress y) { return Rank(x) - Rank(y); });
            return list;
        }

        static int Rank(LocalAddress a) { return (a.HasGateway ? 0 : 10) + (a.Medium == "Wi-Fi" ? 0 : a.Medium == "USB" ? 1 : a.Medium == "Réseau" ? 2 : 3); }

        static string Classify(NetworkInterface n)
        {
            string d = (n.Description + " " + n.Name).ToLowerInvariant();
            foreach (string v in new string[] { "virtual", "hyper-v", "vmware", "virtualbox", "vpn", "wintun", "wireguard", "tap-", "tailscale", "zerotier" })
                // « Wi-Fi Direct Virtual Adapter » porte le point d'accès mobile de Windows : on le garde
                if (d.Contains(v) && !d.Contains("wi-fi direct")) return null;
            if (d.Contains("bluetooth")) return "Bluetooth";
            if (d.Contains("rndis") || d.Contains("remote ndis") || d.Contains("apple mobile device") || d.Contains("usbncm") || d.Contains("ncm")) return "USB";
            if (n.NetworkInterfaceType == NetworkInterfaceType.Wireless80211) return "Wi-Fi";
            return "Réseau";
        }

        public static string MediumOf(IPAddress remote)
        {
            if (IPAddress.IsLoopback(remote)) return "Ce PC";
            try
            {
                // Windows choisit lui-même l'interface qui mène à cette adresse ; aucun paquet n'est envoyé
                using (Socket s = new Socket(AddressFamily.InterNetwork, SocketType.Dgram, ProtocolType.Udp))
                {
                    s.Connect(remote, 9);
                    IPAddress local = ((IPEndPoint)s.LocalEndPoint).Address;
                    if (local.Equals(remote)) return "Ce PC";
                    foreach (LocalAddress a in Addresses()) if (a.Address.Equals(local)) return a.Medium;
                }
            }
            catch (SocketException) { }
            return "Réseau";
        }
    }
}
