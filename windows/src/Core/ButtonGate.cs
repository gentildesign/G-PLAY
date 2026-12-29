// Garantit qu'un jeu voit chaque appui, même très bref ou retrouvé après une perte de paquets.
using System;

namespace GPlay.Core
{
    /// <summary>
    /// Pour chaque bouton, le premier changement passe tout de suite. Un changement qui le suit de trop près
    /// attend la fin de la durée minimale : un appui de 3 ms est vu 20 ms par le jeu, sans retard au départ.
    /// </summary>
    public sealed class ButtonGate
    {
        public const int Bits = 18;
        readonly long hold;
        readonly long[] changed = new long[Bits];
        readonly int[] waiting = new int[Bits];
        uint logical, shown;
        bool any;

        /// <param name="holdTicks">Durée minimale d'un état, dans l'unité de l'horloge fournie.</param>
        public ButtonGate(long holdTicks)
        {
            hold = holdTicks;
            for (int i = 0; i < Bits; i++) changed[i] = long.MinValue / 2;
        }

        /// <summary>Ce que le jeu doit voir maintenant.</summary>
        public uint Shown { get { return shown; } }
        /// <summary>Vrai si un changement attend encore son tour.</summary>
        public bool Pending { get { return any; } }

        /// <summary>Ajoute un nouvel état, dans l'ordre où il s'est produit.</summary>
        public void Push(uint state)
        {
            uint diff = (state ^ logical) & ((1u << Bits) - 1);
            for (int i = 0; diff != 0; i++, diff >>= 1)
            {
                if ((diff & 1) == 0) continue;
                // Au-delà de deux appuis en attente, on n'accumule pas de retard
                if (waiting[i] >= 4) waiting[i] -= 2;
                waiting[i]++;
                any = true;
            }
            logical = state & ((1u << Bits) - 1);
        }

        /// <summary>Applique ce qui peut l'être. Rend vrai si l'état montré a changé.</summary>
        public bool Step(long now)
        {
            if (!any) return false;
            bool moved = false, left = false;
            for (int i = 0; i < Bits; i++)
            {
                if (waiting[i] == 0) continue;
                if (now - changed[i] >= hold)
                {
                    shown ^= 1u << i; waiting[i]--; changed[i] = now; moved = true;
                }
                if (waiting[i] > 0) left = true;
            }
            any = left;
            return moved;
        }

        /// <summary>Relâche tout immédiatement (coupure).</summary>
        public void Release()
        {
            logical = 0; shown = 0; any = false;
            Array.Clear(waiting, 0, Bits);
        }
    }
}
