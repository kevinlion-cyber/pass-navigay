import { useEffect, useState, useCallback } from 'react';
import toast from 'react-hot-toast';
import { Megaphone, Send, Loader2, Mail } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import ConfirmModal from './ConfirmModal';

// Annonce des nouvelles CGU (migration 95, 30/11/2026) : bandeau sur le site et e-mail à
// chaque compte, au moins 30 jours avant l'entrée en vigueur (CGU, article 10).

const dansJours = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
};

export default function AnnonceCgu() {
  const [date, setDate] = useState(dansJours(31));
  const [actif, setActif] = useState(false);
  const [envoyes, setEnvoyes] = useState<number | null>(null);
  const [enCours, setEnCours] = useState(false);
  const [confirmer, setConfirmer] = useState(false);
  const [progression, setProgression] = useState<string | null>(null);

  useEffect(() => {
    supabase.from('app_settings').select('value').eq('key', 'cgu_annonce').maybeSingle().then(({ data }) => {
      try {
        const a = data?.value ? JSON.parse(data.value) : null;
        if (a?.date) setDate(a.date);
        setActif(!!a?.actif);
      } catch { /* réglage illisible */ }
    });
  }, []);

  const compter = useCallback(async () => {
    const { count } = await supabase.from('annonces_cgu_envois').select('profile_id', { count: 'exact', head: true }).eq('version', date);
    setEnvoyes(count ?? 0);
  }, [date]);
  useEffect(() => { compter(); }, [compter]);

  const joursAvant = Math.round((new Date(`${date}T00:00:00`).getTime() - Date.now()) / 86_400_000);

  const enregistrerBandeau = async (valeur: boolean) => {
    const { error } = await supabase.from('app_settings').upsert(
      { key: 'cgu_annonce', value: JSON.stringify({ actif: valeur, date }), updated_at: new Date().toISOString() },
      { onConflict: 'key' },
    );
    if (error) { toast.error('Réglage non enregistré.'); return; }
    setActif(valeur);
    toast.success(valeur ? 'Bandeau affiché sur le site.' : 'Bandeau retiré.');
  };

  const appeler = async (body: Record<string, unknown>) => {
    const { data, error } = await supabase.functions.invoke('annonce-cgu', { body });
    if (error) throw new Error('Envoi impossible. Réessayez.');
    return data as { envoyes?: number; restants?: number };
  };

  const essai = async () => {
    setEnCours(true);
    try {
      await appeler({ version: date, test: true });
      toast.success('E-mail d’essai envoyé à votre adresse.');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Erreur');
    }
    setEnCours(false);
  };

  const envoyerTous = async () => {
    setConfirmer(false);
    setEnCours(true);
    let total = 0;
    try {
      for (let tour = 0; tour < 100; tour++) {
        const r = await appeler({ version: date });
        total += r.envoyes ?? 0;
        setProgression(`${total} e-mail(s) envoyé(s)${r.restants ? `, ${r.restants} restant(s)…` : ''}`);
        if (!r.restants) break;
      }
      toast.success(`Annonce envoyée : ${total} e-mail(s).`);
    } catch (e) {
      toast.error(`${e instanceof Error ? e.message : 'Erreur'} (${total} déjà envoyé(s) ; relancer reprend où ça s’est arrêté).`);
    }
    setEnCours(false);
    compter();
  };

  return (
    <div className="space-y-3 rounded-lg p-4" style={{ background: '#0f0f17', border: '1px solid #2a2a3a' }}>
      <div className="flex items-center gap-2">
        <Megaphone size={16} className="text-primary" />
        <p className="text-sm font-semibold text-white">Annoncer les nouvelles CGU aux membres</p>
      </div>
      <p className="text-xs text-gray-400 leading-relaxed">
        À faire après avoir enregistré le nouveau texte. Les CGU (article 10) prévoient de prévenir chacun au moins
        30 jours avant l’entrée en vigueur. Chaque compte reçoit un seul e-mail par date annoncée.
      </p>
      <label className="flex items-center gap-3 text-sm text-gray-300">
        Entrée en vigueur le
        <input
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          className="px-2 py-1 rounded bg-black/40 border border-[#2a2a3a] text-white text-sm"
        />
        <span className={`text-xs ${joursAvant < 30 ? 'text-amber-400' : 'text-gray-500'}`}>
          {joursAvant < 30 ? `dans ${joursAvant} jour(s) : moins de 30 jours` : `dans ${joursAvant} jours`}
        </span>
      </label>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => enregistrerBandeau(!actif)} className="text-sm px-3 py-2 rounded border border-[#2a2a3a] text-gray-200 hover:border-primary">
          {actif ? 'Retirer le bandeau du site' : 'Afficher le bandeau sur le site'}
        </button>
        <button type="button" onClick={essai} disabled={enCours} className="text-sm px-3 py-2 rounded border border-[#2a2a3a] text-gray-200 hover:border-primary inline-flex items-center gap-1.5 disabled:opacity-50">
          <Mail size={14} /> M’envoyer un essai
        </button>
        <button type="button" onClick={() => setConfirmer(true)} disabled={enCours} className="btn-primary text-sm inline-flex items-center gap-1.5 disabled:opacity-50">
          {enCours ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />} Envoyer l’e-mail à tous les comptes
        </button>
      </div>
      <p className="text-xs text-gray-500">
        {progression ?? (envoyes !== null ? `${envoyes} compte(s) déjà prévenu(s) pour cette date.` : '')}
      </p>

      <ConfirmModal
        open={confirmer}
        title="Envoyer l’annonce à tous les comptes ?"
        message={`Chaque membre et chaque gérant recevra un e-mail annonçant les nouvelles CGU au ${new Date(`${date}T12:00:00`).toLocaleDateString('fr-FR', { dateStyle: 'long' })}. Vérifiez d’abord le texte des CGU et l’e-mail d’essai.`}
        confirmLabel="Envoyer"
        onCancel={() => setConfirmer(false)}
        onConfirm={envoyerTous}
      />
    </div>
  );
}
