// Le pare-feu de Windows : savoir si les téléphones peuvent entrer, et ajouter la règle avec l'accord de l'utilisateur.
using System;
using System.ComponentModel;
using System.Diagnostics;
using System.Runtime.InteropServices;

namespace GPlay.App
{
    public static class Firewall
    {
        const string Name = "G PLAY Controller";
        static string Exe { get { return Process.GetCurrentProcess().MainModule.FileName; } }

        /// <summary>Vrai si une règle laisse entrer les téléphones sur le réseau actuel ; null si Windows ne répond pas.</summary>
        public static bool? Open()
        {
            try
            {
                dynamic policy = Activator.CreateInstance(Type.GetTypeFromProgID("HNetCfg.FwPolicy2")); int now = policy.CurrentProfileTypes; bool enabled = false;
                foreach (int p in new[] { 1, 2, 4 }) if ((now & p) != 0 && policy.FirewallEnabled[p]) enabled = true;
                if (!enabled) return true;
                bool allowed = false; string exe = Exe;
                foreach (dynamic rule in policy.Rules)
                {
                    string app = rule.ApplicationName; if (app == null || !string.Equals(Environment.ExpandEnvironmentVariables(app), exe, StringComparison.OrdinalIgnoreCase)) continue;
                    if (!rule.Enabled || rule.Direction != 1 || ((int)rule.Profiles & now) == 0) continue;
                    // Une règle de blocage l'emporte toujours
                    if (rule.Action == 0) return false; allowed = true;
                }
                return allowed;
            }
            catch (COMException) { return null; } catch (Microsoft.CSharp.RuntimeBinder.RuntimeBinderException) { return null; } catch (ArgumentException) { return null; } catch (UnauthorizedAccessException) { return null; }
        }

        /// <summary>Demande à Windows les droits nécessaires, puis pose la règle. Rend faux si l'utilisateur refuse.</summary>
        public static bool Ask()
        {
            try { ProcessStartInfo i = new ProcessStartInfo(Exe, "--pare-feu"); i.Verb = "runas"; i.UseShellExecute = true; using (Process p = Process.Start(i)) { p.WaitForExit(); return p.ExitCode == 0; } }
            catch (Win32Exception) { return false; }
        }

        /// <summary>Exécuté avec les droits d'administrateur. Seuls les appareils du même réseau peuvent entrer.</summary>
        public static int Apply(bool add)
        {
            // Retire d'abord nos règles, et le blocage que Windows pose quand on ferme sa question
            Netsh("delete rule name=all dir=in program=\"" + Exe + "\"");
            return add ? Netsh("add rule name=\"" + Name + "\" dir=in action=allow program=\"" + Exe + "\" remoteip=localsubnet profile=any enable=yes") : 0;
        }

        static int Netsh(string rest)
        {
            ProcessStartInfo i = new ProcessStartInfo(Environment.GetFolderPath(Environment.SpecialFolder.System) + "\\netsh.exe", "advfirewall firewall " + rest); i.UseShellExecute = false; i.CreateNoWindow = true;
            using (Process p = Process.Start(i)) { p.WaitForExit(); return p.ExitCode; }
        }
    }
}
