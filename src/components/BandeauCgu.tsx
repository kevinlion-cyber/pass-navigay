import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { X, FileText } from 'lucide-react';
import { supabase } from '../lib/supabase';

// Bandeau « nos CGU évoluent » (migration 95, 30/11/2026). Réglé dans Admin → Contenu légal
// (app_settings, clé cgu_annonce). Affiché jusqu'à 14 jours après l'entrée en vigueur ;
// fermé une fois par version (souvenir sur l'appareil, sans donnée personnelle).

interface Annonce { actif: boolean; date: string }

const cleVu = (date: string) => `pn_cgu_vu_${date}`;

export default function BandeauCgu() {
  const [annonce, setAnnonce] = useState<Annonce | null>(null);

  useEffect(() => {
    supabase.from('app_settings').select('value').eq('key', 'cgu_annonce').maybeSingle()
      .then(({ data }) => {
        try {
          const a = data?.value ? (JSON.parse(data.value) as Annonce) : null;
          if (!a?.actif || !/^\d{4}-\d{2}-\d{2}$/.test(a.date)) return;
          const fin = new Date(`${a.date}T00:00:00`);
          fin.setDate(fin.getDate() + 14);
          if (Date.now() > fin.getTime()) return;
          let vu = false;
          try { vu = localStorage.getItem(cleVu(a.date)) === '1'; } catch { /* stockage indisponible */ }
          if (!vu) setAnnonce(a);
        } catch { /* réglage illisible : pas de bandeau */ }
      }, () => undefined);
  }, []);

  if (!annonce) return null;
  const date = new Date(`${annonce.date}T12:00:00`).toLocaleDateString('fr-FR', { dateStyle: 'long' });
  const fermer = () => {
    try { localStorage.setItem(cleVu(annonce.date), '1'); } catch { /* stockage indisponible */ }
    setAnnonce(null);
  };
  const enVigueur = Date.now() >= new Date(`${annonce.date}T00:00:00`).getTime();

  return (
    <div className="fixed top-16 left-3 right-3 md:left-auto md:right-4 md:w-96 z-40 card p-3 shadow-lg flex items-start gap-3 border border-primary/30" role="status">
      <FileText size={18} className="text-primary shrink-0 mt-0.5" />
      <p className="text-xs text-gray-700 dark:text-gray-300 leading-relaxed flex-1">
        {enVigueur ? 'Nos conditions d’utilisation ont évolué le ' : 'Nos conditions d’utilisation évoluent le '}
        <strong>{date}</strong> (avis, abonnement, médiation).{' '}
        <Link to="/legal/cgu" onClick={fermer} className="text-primary font-medium hover:underline">Les lire</Link>
      </p>
      <button type="button" onClick={fermer} aria-label="Fermer" className="text-gray-400 hover:text-gray-900 dark:hover:text-white shrink-0">
        <X size={16} />
      </button>
    </div>
  );
}
