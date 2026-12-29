// Réglages du récepteur, gardés dans un fichier JSON lisible.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Text;
using System.Web.Script.Serialization;
using GPlay.Emulation;

namespace GPlay.Core
{
    /// <summary>Un téléphone déjà rencontré.</summary>
    public sealed class KnownPhone
    {
        public string Key { get; set; }
        public string Name { get; set; }
        public bool Allowed { get; set; }
        public bool Blocked { get; set; }
        public string LastSeen { get; set; }
    }

    /// <summary>Réglages propres à un jeu, appliqués quand son programme est au premier plan.</summary>
    public sealed class GameProfile
    {
        public string Name { get; set; }
        /// <summary>Noms de programmes séparés par des virgules, par exemple « FC26.exe ».</summary>
        public string Programs { get; set; }
        /// <summary>auto (choix du téléphone), xbox, ds4, ou clavier : touches et souris à la place d'une manette.</summary>
        public string Output { get; set; }
        [ScriptIgnore] public bool Keyboard { get { return Output == "clavier"; } }
        public int Vibration { get; set; }
        public bool InvertLeftY { get; set; }
        public bool InvertRightY { get; set; }
        public bool SwapSticks { get; set; }
        /// <summary>Bouton du téléphone vers bouton du jeu, par numéro de bit.</summary>
        public Dictionary<string, int> Remap { get; set; }

        public GameProfile() { Name = "Nouveau profil"; Programs = ""; Output = "auto"; Vibration = 100; Remap = new Dictionary<string, int>(); }

        /// <summary>Applique le profil à l'état envoyé au jeu.</summary>
        public void Apply(ref PadState s)
        {
            if (Remap != null && Remap.Count > 0)
            {
                uint from = (uint)s.Buttons, to = from;
                foreach (KeyValuePair<string, int> r in Remap)
                {
                    int bit; if (!int.TryParse(r.Key, out bit) || bit < 0 || bit > 15) continue;
                    to &= ~(1u << bit);
                }
                foreach (KeyValuePair<string, int> r in Remap)
                {
                    int bit; if (!int.TryParse(r.Key, out bit) || bit < 0 || bit > 15) continue;
                    if ((from & (1u << bit)) != 0 && r.Value >= 0 && r.Value <= 15) to |= 1u << r.Value;
                }
                s.Buttons = (Buttons)to;
            }
            if (SwapSticks) { short x = s.LX, y = s.LY; s.LX = s.RX; s.LY = s.RY; s.RX = x; s.RY = y; }
            if (InvertLeftY) s.LY = (short)-s.LY;
            if (InvertRightY) s.RY = (short)-s.RY;
        }

        public bool Matches(string program)
        {
            if (string.IsNullOrEmpty(program) || string.IsNullOrEmpty(Programs)) return false;
            foreach (string p in Programs.Split(',', ';'))
            {
                string n = p.Trim();
                if (n.EndsWith(".exe", StringComparison.OrdinalIgnoreCase)) n = n.Substring(0, n.Length - 4);
                if (n.Length > 0 && string.Equals(n, program, StringComparison.OrdinalIgnoreCase)) return true;
            }
            return false;
        }
    }

    public sealed class Settings
    {
        public string PcId { get; set; }
        /// <summary>Accepter tout téléphone du réseau sans demander.</summary>
        public bool AcceptAll { get; set; }
        /// <summary>Le pavé tactile déplace la souris quand la manette virtuelle est une Xbox 360.</summary>
        public bool TouchpadMouse { get; set; }
        /// <summary>Secondes pendant lesquelles la manette reste branchée après une coupure.</summary>
        public int KeepSeconds { get; set; }
        public bool Bluetooth { get; set; }
        /// <summary>Le bouton central va jusqu'à Windows, qui ouvre alors sa barre de jeu et lui réserve les manettes.</summary>
        public bool GuideButton { get; set; }
        public bool MinimizeToTray { get; set; }
        public string ActiveProfile { get; set; }
        /// <summary>Dans un navigateur, le téléphone joue au clavier et à la souris : la plupart des jeux web ne lisent pas les manettes.</summary>
        public bool WebKeyboard { get; set; }
        /// <summary>Mots du titre des pages qui, elles, lisent la manette.</summary>
        public string WebPadPages { get; set; }
        /// <summary>tous, ou voiture : les gâchettes accélèrent et freinent.</summary>
        public string WebStyle { get; set; }
        /// <summary>Joystick gauche sur les lettres (ZQSD) au lieu des flèches.</summary>
        public bool WebLetters { get; set; }
        /// <summary>Vitesse de la souris au joystick, en pour cent.</summary>
        public int MouseSpeed { get; set; }
        /// <summary>Touches choisies à la main : commande vers touche.</summary>
        public Dictionary<string, string> WebKeys { get; set; }
        public List<KnownPhone> Phones { get; set; }
        public List<GameProfile> Profiles { get; set; }

        string path;
        [ScriptIgnore] public string Folder { get { return Path.GetDirectoryName(path); } }
        readonly object gate = new object();

        public Settings()
        {
            PcId = ""; TouchpadMouse = true; KeepSeconds = 60; Bluetooth = true; GuideButton = true; MinimizeToTray = true; ActiveProfile = "";
            WebKeyboard = true; WebPadPages = "LIPAPU, GeForce NOW, Cloud Gaming"; WebStyle = "tous"; MouseSpeed = 100; WebKeys = new Dictionary<string, string>();
            Phones = new List<KnownPhone>(); Profiles = new List<GameProfile>();
        }

        public static string DefaultFolder { get { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "G PLAY Controller"); } }

        public static Settings Load(string folder)
        {
            string file = Path.Combine(folder, "reglages.json");
            Settings s = null;
            try { if (File.Exists(file)) s = new JavaScriptSerializer().Deserialize<Settings>(File.ReadAllText(file, Encoding.UTF8)); }
            catch (Exception e)
            {
                // Un fichier abîmé ne doit pas empêcher de jouer : on le met de côté et on repart à neuf
                Trace.WriteLine("Réglages illisibles : " + e.Message);
                try { File.Copy(file, file + ".abime", true); } catch (IOException) { }
            }
            if (s == null) s = new Settings();
            if (s.Phones == null) s.Phones = new List<KnownPhone>();
            if (s.Profiles == null) s.Profiles = new List<GameProfile>();
            if (s.WebKeys == null) s.WebKeys = new Dictionary<string, string>();
            if (s.MouseSpeed < 10) s.MouseSpeed = 100;
            if (s.KeepSeconds < 1) s.KeepSeconds = 60;
            s.path = file;
            if (string.IsNullOrEmpty(s.PcId)) { s.PcId = Guid.NewGuid().ToString("N").Substring(0, 16); s.Save(); }
            return s;
        }

        public void Save()
        {
            if (path == null) return;
            lock (gate)
            {
                try
                {
                    Directory.CreateDirectory(Path.GetDirectoryName(path));
                    string json; lock (Phones) json = new JavaScriptSerializer().Serialize(this);
                    // Écriture à côté puis remplacement : une coupure de courant ne laisse pas un fichier à moitié écrit
                    File.WriteAllText(path + ".tmp", json, new UTF8Encoding(false));
                    if (File.Exists(path)) File.Replace(path + ".tmp", path, null); else File.Move(path + ".tmp", path);
                }
                catch (Exception e) { Trace.WriteLine("Réglages non enregistrés : " + e.Message); }
            }
        }

        public KnownPhone Find(string key) { lock (Phones) return Phones.Find(delegate(KnownPhone p) { return p.Key == key; }); }

        public KnownPhone Remember(string key, string name, bool allowed, bool blocked)
        {
            KnownPhone k;
            lock (Phones)
            {
                k = Phones.Find(delegate(KnownPhone p) { return p.Key == key; });
                if (k == null) { k = new KnownPhone(); k.Key = key; Phones.Add(k); }
                k.Name = name; k.Allowed = allowed; k.Blocked = blocked; k.LastSeen = DateTime.Now.ToString("yyyy-MM-dd HH:mm");
            }
            Save();
            return k;
        }

        public void Forget(string key) { lock (Phones) Phones.RemoveAll(delegate(KnownPhone p) { return p.Key == key; }); Save(); }
    }
}
