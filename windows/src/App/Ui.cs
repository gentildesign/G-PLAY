// Petits constructeurs pour écrire les pages sans répétition.
using System;
using System.Collections.Generic;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;

namespace GPlay.App
{
    static class Ui
    {
        public static Window Window;
        public static readonly Brush Text = Color("#ECEFF3"), Soft = Color("#98A1AE"), Amber = Color("#FFB020"), Good = Color("#7BD65A"), Bad = Color("#FF6B5E"), Panel = Color("#171A1F"), Line = Color("#292E36");
        public static Brush Color(string hex) { SolidColorBrush b = new SolidColorBrush((Color)ColorConverter.ConvertFromString(hex)); b.Freeze(); return b; }

        public static TextBlock Say(string text, double size = 14, Brush color = null, bool bold = false)
        {
            TextBlock t = new TextBlock(); t.Text = text; t.FontSize = size; t.Foreground = color ?? Text; t.TextWrapping = TextWrapping.Wrap; t.VerticalAlignment = VerticalAlignment.Center;
            if (bold) t.FontWeight = FontWeights.SemiBold; return t;
        }
        public static TextBlock Glyph(string code, double size = 20, Brush color = null) { TextBlock t = Say(code, size, color); t.FontFamily = new FontFamily("Segoe MDL2 Assets"); t.TextWrapping = TextWrapping.NoWrap; return t; }
        public static T Space<T>(T e, double left, double top, double right = 0, double bottom = 0) where T : FrameworkElement { e.Margin = new Thickness(left, top, right, bottom); return e; }
        public static StackPanel Stack(params UIElement[] items) { StackPanel s = new StackPanel(); foreach (UIElement e in items) if (e != null) s.Children.Add(e); return s; }
        public static StackPanel Line2(params UIElement[] items) { StackPanel s = Stack(items); s.Orientation = Orientation.Horizontal; return s; }

        /// <summary>Un contenu à gauche qui prend la place, un autre à droite.</summary>
        public static Grid Split(UIElement left, UIElement right)
        {
            Grid g = new Grid(); g.ColumnDefinitions.Add(new ColumnDefinition()); ColumnDefinition c = new ColumnDefinition(); c.Width = GridLength.Auto; g.ColumnDefinitions.Add(c);
            g.Children.Add(left); if (right != null) { Grid.SetColumn(right, 1); g.Children.Add(right); } return g;
        }
        public static Border Card(UIElement inside, Brush edge = null) { Border b = new Border(); b.Child = inside; b.Background = Panel; b.CornerRadius = new CornerRadius(12); b.Padding = new Thickness(16, 12, 14, 12); b.Margin = new Thickness(0, 0, 0, 8); if (edge != null) { b.BorderBrush = edge; b.BorderThickness = new Thickness(1.5); } return b; }

        public static Button Press(string text, Action action, string style = null)
        {
            Button b = new Button(); b.Content = text; b.Click += delegate { action(); }; b.VerticalAlignment = VerticalAlignment.Center;
            if (style != null) b.Style = (Style)Window.FindResource(style); return b;
        }
        public static CheckBox Switch(bool on, Action<bool> set, string name) { CheckBox c = new CheckBox(); c.IsChecked = on; c.Style = (Style)Window.FindResource("Switch"); c.Click += delegate { set(c.IsChecked == true); }; c.VerticalAlignment = VerticalAlignment.Center; System.Windows.Automation.AutomationProperties.SetName(c, name); return c; }

        public static Border Chips(string[] keys, string[] names, string now, Action<string> set)
        {
            StackPanel s = Line2(); string group = Guid.NewGuid().ToString();
            for (int i = 0; i < keys.Length; i++) { string k = keys[i]; RadioButton r = new RadioButton(); r.Content = names[i]; r.IsChecked = k == now; r.GroupName = group; r.Style = (Style)Window.FindResource("Chip"); r.Click += delegate { set(k); }; s.Children.Add(r); }
            Border b = new Border(); b.Child = s; b.Background = Color("#0A0C0F"); b.CornerRadius = new CornerRadius(9); b.Padding = new Thickness(3); b.VerticalAlignment = VerticalAlignment.Center; return b;
        }

        public static StackPanel Slide(double min, double max, double step, double value, Func<double, string> format, Action<double> set, string name)
        {
            TextBlock t = Say(format(value)); t.Width = 58; t.TextAlignment = TextAlignment.Right; Slider s = new Slider(); s.Minimum = min; s.Maximum = max; s.TickFrequency = step; s.IsSnapToTickEnabled = true; s.SmallChange = step; s.LargeChange = step * 4; s.Value = value; s.Width = 220;
            System.Windows.Automation.AutomationProperties.SetName(s, name); s.ValueChanged += delegate { t.Text = format(s.Value); set(s.Value); }; return Line2(s, t);
        }

        public static FrameworkElement Field(string name, string about, UIElement control)
        {
            StackPanel left = Stack(Say(name)); if (about != null) left.Children.Add(Space(Say(about, 12.5, Soft), 0, 2, 24)); left.VerticalAlignment = VerticalAlignment.Center;
            return Space(Split(left, control), 0, 9, 0, 9);
        }

        public static Button Menu(string text, Func<IEnumerable<KeyValuePair<string, Action>>> items)
        {
            Button b = null; b = Press(text + "  ▾", delegate
            {
                ContextMenu m = new ContextMenu(); m.Style = (Style)Window.FindResource(typeof(ContextMenu)); m.PlacementTarget = b; m.Placement = System.Windows.Controls.Primitives.PlacementMode.Bottom;
                foreach (KeyValuePair<string, Action> i in items()) { Action act = i.Value; MenuItem e = new MenuItem(); e.Style = (Style)Window.FindResource(typeof(MenuItem)); e.Header = i.Key; e.Click += delegate { act(); }; m.Items.Add(e); }
                m.IsOpen = true;
            });
            return b;
        }
    }
}
