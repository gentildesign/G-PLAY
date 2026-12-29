// La manette dessinée, dont chaque commande s'allume avec ce que Windows a reçu.
using System;
using System.Collections.Generic;
using System.IO;
using System.Reflection;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Windows.Shapes;
using GPlay.Emulation;

namespace GPlay.App
{
    sealed class PadView
    {
        public readonly FrameworkElement Root; readonly Canvas canvas = new Canvas();
        readonly Dictionary<Buttons, Shape> lights = new Dictionary<Buttons, Shape>(); readonly Rectangle left, right; readonly Ellipse leftDot, rightDot, finger1, finger2; readonly Point leftAt, rightAt; readonly TextBlock numbers; readonly bool ps;

        public PadView(bool playStation)
        {
            ps = playStation; canvas.Width = 900; canvas.Height = 580;
            Image i = new Image(); i.Source = Picture(ps ? "manette-ps.png" : "manette-xbox.png"); i.Width = 900; Canvas.SetTop(i, Top); canvas.Children.Add(i);
            string accent = ps ? "#5B8CFF" : "#7BD65A";
            if (ps)
            {
                Spot(Buttons.North, 731, 57, 31, "#7FD6C2"); Spot(Buttons.West, 679, 104, 31, "#E59AC8"); Spot(Buttons.East, 786, 110, 31, "#F07C7C"); Spot(Buttons.South, 736, 156, 31, "#8FB2F5");
                Arms(167, 108, 36, accent); Spot(Buttons.Back, 253, 37, 14, accent); Spot(Buttons.Start, 647, 37, 14, accent); Spot(Buttons.Guide, 449, 205, 25, accent); Bar(Buttons.Touchpad, 292, 24, 316, 114, 14, accent);
                leftAt = new Point(306, 212); rightAt = new Point(591, 212);
            }
            else
            {
                Spot(Buttons.North, 703, 65, 32, "#F3C33C"); Spot(Buttons.West, 650, 113, 32, "#4B9BFF"); Spot(Buttons.East, 764, 118, 32, "#FF5A4F"); Spot(Buttons.South, 708, 167, 32, "#6FD34D");
                Arms(328, 240, 44, accent); Spot(Buttons.Back, 391, 118, 20, accent); Spot(Buttons.Start, 508, 118, 20, accent); Spot(Buttons.Guide, 450, 60, 38, accent);
                leftAt = new Point(195, 104); rightAt = new Point(572, 230);
            }
            Spot(Buttons.L3, leftAt.X, leftAt.Y, 57, accent); Spot(Buttons.R3, rightAt.X, rightAt.Y, 57, accent);
            leftDot = Dot(accent, 24); rightDot = Dot(accent, 24); finger1 = Dot("#CFE0FF", 30); finger2 = Dot("#CFE0FF", 30);
            Label(Buttons.L1, ps ? "L1" : "LB", 190); Label(Buttons.R1, ps ? "R1" : "RB", 640);
            left = Trigger(ps ? "L2" : "LT", 80, accent); right = Trigger(ps ? "R2" : "RT", 750, accent);
            Viewbox v = new Viewbox(); v.Child = canvas; v.MaxWidth = 620; v.Stretch = Stretch.Uniform;
            numbers = Ui.Say("", 13, Ui.Soft); numbers.FontFamily = new FontFamily("Consolas"); numbers.HorizontalAlignment = HorizontalAlignment.Center; numbers.Margin = new Thickness(0, 8, 0, 0);
            Root = Ui.Stack(v, numbers);
        }

        const double Top = 62;
        public static BitmapImage Picture(string name)
        {
            BitmapImage b = new BitmapImage(); b.BeginInit(); b.StreamSource = Assembly.GetExecutingAssembly().GetManifestResourceStream(name); b.CacheOption = BitmapCacheOption.OnLoad; b.EndInit(); b.Freeze(); return b;
        }
        T At<T>(T e, double x, double y) where T : UIElement { Canvas.SetLeft(e, x); Canvas.SetTop(e, y); canvas.Children.Add(e); return e; }
        void Spot(Buttons b, double x, double y, double r, string color) { Ellipse e = new Ellipse(); e.Width = e.Height = r * 2; e.Stroke = Ui.Color(color); e.StrokeThickness = 4; e.Fill = Ui.Color("#66" + color.Substring(1)); e.Opacity = 0; lights[b] = At(e, x - r, y - r + Top); }
        void Arms(double x, double y, double d, string color) { Spot(Buttons.Up, x, y - d, 17, color); Spot(Buttons.Down, x, y + d, 17, color); Spot(Buttons.Left, x - d, y, 17, color); Spot(Buttons.Right, x + d, y, 17, color); }
        void Bar(Buttons b, double x, double y, double w, double h, double r, string color) { Rectangle e = new Rectangle(); e.Width = w; e.Height = h; e.RadiusX = e.RadiusY = r; e.Stroke = Ui.Color(color); e.StrokeThickness = 4; e.Fill = Ui.Color("#44" + color.Substring(1)); e.Opacity = 0; lights[b] = At(e, x, y + Top); }
        Ellipse Dot(string color, double size) { Ellipse e = new Ellipse(); e.Width = e.Height = size; e.Fill = Ui.Color(color); e.Visibility = Visibility.Hidden; return At(e, 0, 0); }
        void Label(Buttons b, string text, double x)
        {
            Rectangle back = new Rectangle(); back.Width = 70; back.Height = 34; back.RadiusX = back.RadiusY = 9; back.Fill = Ui.Color("#22272E"); At(back, x, 6);
            Rectangle on = new Rectangle(); on.Width = 70; on.Height = 34; on.RadiusX = on.RadiusY = 9; on.Fill = Ui.Color(ps ? "#5B8CFF" : "#4FA534"); on.Opacity = 0; lights[b] = At(on, x, 6); TextBlock t = Ui.Say(text, 17, null, true); t.Width = 70; t.TextAlignment = TextAlignment.Center; At(t, x, 11);
        }
        Rectangle Trigger(string text, double x, string color)
        {
            Rectangle back = new Rectangle(); back.Width = 80; back.Height = 34; back.RadiusX = back.RadiusY = 9; back.Fill = Ui.Color("#22272E"); At(back, x - 5, 6);
            Rectangle on = new Rectangle(); on.Height = 34; on.Width = 0; on.RadiusX = on.RadiusY = 9; on.Fill = Ui.Color(ps ? "#5B8CFF" : "#4FA534"); At(on, x - 5, 6); TextBlock t = Ui.Say(text, 17, null, true); t.Width = 80; t.TextAlignment = TextAlignment.Center; At(t, x - 5, 11); return on;
        }

        static void Place(Ellipse dot, Point at, short x, short y) { bool on = Math.Abs((int)x) > 300 || Math.Abs((int)y) > 300; dot.Visibility = on ? Visibility.Visible : Visibility.Hidden; Canvas.SetLeft(dot, at.X + x / 32767.0 * 50 - dot.Width / 2); Canvas.SetTop(dot, at.Y + Top - y / 32767.0 * 50 - dot.Height / 2); }
        void Touch(Ellipse dot, Finger f) { dot.Visibility = f.Down && ps ? Visibility.Visible : Visibility.Hidden; Canvas.SetLeft(dot, 292 + f.X / 65535.0 * 316 - 15); Canvas.SetTop(dot, 24 + Top + f.Y / 65535.0 * 114 - 15); }

        public void Show(PadState s, string source)
        {
            foreach (KeyValuePair<Buttons, Shape> l in lights) l.Value.Opacity = (s.Buttons & l.Key) != 0 ? 1 : 0;
            left.Width = s.LT / 255.0 * 80; right.Width = s.RT / 255.0 * 80; Place(leftDot, leftAt, s.LX, s.LY); Place(rightDot, rightAt, s.RX, s.RY); Touch(finger1, s.Finger1); Touch(finger2, s.Finger2);
            numbers.Text = string.Format("G {0,6:0.00} {1,6:0.00}    D {2,6:0.00} {3,6:0.00}    gâchettes {4,3} {5,3}    {6}", s.LX / 32767.0, s.LY / 32767.0, s.RX / 32767.0, s.RY / 32767.0, s.LT, s.RT, source);
        }
    }
}
