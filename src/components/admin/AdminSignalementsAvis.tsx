import { useEffect, useState, useCallback } from 'react';
import { Check, X, Trash2, UserX, Loader2, ExternalLink } from 'lucide-react';
import toast from 'react-hot-toast';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';
import { motifAvisLabel, notifierAvisSupprimes } from '../../lib/avis';
import ConfirmModal from './ConfirmModal';

// Avis signalés par les gérants (migration 93, 30/11/2026). L'admin voit l'auteur réel
// de l'avis (même anonyme sur le site) et tranche : classer sans suite, supprimer l'avis
// (copie gardée un an, migration 80), ou supprimer l'avis ET le compte de l'auteur
// (abonnements Stripe arrêtés immédiatement, sans remboursement : admin-delete-account).

interface Signalement {
  id: string;
  review_id: string | null;
  establishment_id: string | null;
  establishment_name: string | null;
  establishment_slug: string | null;
  reporter_nom: string | null;
  auteur_id: string | null;
  auteur_pseudo: string | null;
  auteur_email: string | null;
  avis_note: number | null;
  avis_texte: string | null;
  motif: string;
  details: string | null;
  status: 'open' | 'resolved' | 'dismissed';
  decision: 'aucune' | 'avis_supprime' | 'compte_supprime' | null;
  admin_note: string | null;
  created_at: string;
  handled_at: string | null;
}

type Tab = 'open' | 'resolved' | 'dismissed';
type Action = { s: Signalement; type: 'avis' | 'compte' } | null;

const fmt = (d: string) => new Date(d).toLocaleString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const DECISIONS: Record<string, string> = {
  aucune: 'Avis conservé',
  avis_supprime: 'Avis supprimé',
  compte_supprime: 'Avis et compte supprimés',
};

export default function AdminSignalementsAvis() {
  const { profile } = useAuth();
  const [tab, setTab] = useState<Tab>('open');
  const [liste, setListe] = useState<Signalement[]>([]);
  const [loading, setLoading] = useState(true);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [action, setAction] = useState<Action>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase.rpc('admin_signalements_avis', { p_status: tab });
    if (error) toast.error('Les avis signalés n’ont pas pu être chargés.');
    setListe((data as Signalement[]) || []);
    setLoading(false);
  }, [tab]);

  useEffect(() => { load(); }, [load]);

  const cloturer = async (s: Signalement, status: 'resolved' | 'dismissed', decision: string) => {
    const { error } = await supabase.from('signalements_avis').update({
      status,
      decision,
      admin_note: (notes[s.id] ?? '').trim() || null,
      handled_at: new Date().toISOString(),
      handled_by: profile?.id ?? null,
    }).eq('id', s.id);
    if (error) throw new Error('Le signalement n’a pas pu être mis à jour.');
  };

  const classer = async (s: Signalement) => {
    setBusyId(s.id);
    try {
      await cloturer(s, 'dismissed', 'aucune');
      toast.success('Signalement classé sans suite : l’avis reste en ligne.');
      load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Erreur');
    }
    setBusyId(null);
  };

  const confirmer = async () => {
    if (!action) return;
    const { s, type } = action;
    setBusyId(s.id);
    try {
      if (type === 'avis') {
        if (s.review_id) {
          const { error } = await supabase.rpc('admin_supprimer_avis', { p_review_id: s.review_id });
          if (error) throw new Error('L’avis n’a pas pu être supprimé.');
          // L'auteur est prévenu par e-mail, avec le motif du signalement (migration 94).
          notifierAvisSupprimes([s.review_id], s.motif);
        }
        await cloturer(s, 'resolved', 'avis_supprime');
        toast.success('Avis supprimé (copie gardée un an) ; son auteur est prévenu par e-mail.');
      } else {
        if (!s.auteur_id) throw new Error('Le compte de l’auteur n’existe plus.');
        const { data: { session } } = await supabase.auth.getSession();
        const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/admin-delete-account`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            apikey: import.meta.env.VITE_SUPABASE_ANON_KEY,
            Authorization: `Bearer ${session?.access_token ?? ''}`,
          },
          // Motif transmis : le membre est prévenu par e-mail de la suppression (CGU, article 4).
          body: JSON.stringify({ userId: s.auteur_id, motif: `avis abusif signalé (${motifAvisLabel(s.motif).toLowerCase()})` }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'Le compte n’a pas pu être supprimé.');
        await cloturer(s, 'resolved', 'compte_supprime');
        toast.success(data.informe ? 'Compte supprimé ; le membre est prévenu par e-mail.' : 'Compte supprimé (e-mail au membre non envoyé).');
      }
      setAction(null);
      load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Erreur');
    }
    setBusyId(null);
  };

  const tabs: { key: Tab; label: string }[] = [
    { key: 'open', label: 'À traiter' },
    { key: 'resolved', label: 'Traités' },
    { key: 'dismissed', label: 'Sans suite' },
  ];

  return (
    <div className="space-y-4">
      <p className="text-sm text-gray-500">
        Un établissement a signalé un avis laissé sur sa fiche. Vous voyez ici l’auteur réel, même quand l’avis est
        anonyme sur le site (fiches Coquin 18+). Ni l’auteur ni le gérant ne voient votre décision ici.
      </p>

      <div className="flex gap-1 bg-light-surface dark:bg-dark-surface p-1 rounded-input border border-light-border dark:border-dark-border w-fit">
        {tabs.map((t) => (
          <button key={t.key} onClick={() => setTab(t.key)} className={`px-3 py-1.5 rounded text-sm font-medium transition-colors ${tab === t.key ? 'bg-primary/15 text-primary' : 'text-gray-500 hover:text-gray-900 dark:hover:text-white'}`}>{t.label}</button>
        ))}
      </div>

      {loading && <p className="text-sm text-gray-500 flex items-center gap-2"><Loader2 size={16} className="animate-spin" /> Chargement…</p>}
      {!loading && liste.length === 0 && <p className="text-sm text-gray-500">Aucun avis signalé ici.</p>}

      <div className="space-y-3">
        {liste.map((s) => (
          <div key={s.id} className="bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border rounded-card p-4 space-y-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-alert/15 text-alert">{motifAvisLabel(s.motif)}</span>
                <span className="text-xs text-gray-500">{fmt(s.created_at)}</span>
                {s.establishment_slug && (
                  <a href={`/lieu/${s.establishment_slug}`} target="_blank" rel="noreferrer" className="text-xs text-primary inline-flex items-center gap-1 hover:underline">
                    {s.establishment_name} <ExternalLink size={11} />
                  </a>
                )}
              </div>
              <p className="text-sm text-gray-900 dark:text-white">
                Auteur : <strong>{s.auteur_pseudo || 'Compte supprimé'}</strong>
                {s.auteur_email && <span className="text-gray-500"> ({s.auteur_email})</span>}
                <span className="text-gray-500"> · signalé par </span>{s.reporter_nom || 'Compte supprimé'}
              </p>
              <div className="rounded-input bg-light-bg dark:bg-dark-bg p-3 text-sm text-gray-700 dark:text-gray-300">
                <span className="text-xs text-gray-500">Avis {s.avis_note ? `(${s.avis_note}/5)` : ''}{!s.review_id ? ' — déjà supprimé' : ''} :</span>
                <p className="whitespace-pre-wrap mt-1">{s.avis_texte || <em className="text-gray-500">sans commentaire</em>}</p>
              </div>
              {s.details && <p className="text-sm text-gray-600 dark:text-gray-400 whitespace-pre-wrap">Précisions du gérant : « {s.details} »</p>}
            </div>

            {s.status === 'open' ? (
              <div className="space-y-2">
                <input
                  value={notes[s.id] ?? ''}
                  onChange={(e) => setNotes((n) => ({ ...n, [s.id]: e.target.value }))}
                  placeholder="Note interne (facultatif) : la raison de votre décision"
                  className="w-full px-3 py-2 rounded-input text-sm bg-light-bg dark:bg-dark-bg border border-light-border dark:border-dark-border text-gray-900 dark:text-white placeholder-gray-400 outline-none focus:border-primary"
                />
                <div className="flex gap-2 flex-wrap">
                  <button onClick={() => classer(s)} disabled={busyId === s.id} className="text-sm flex items-center gap-1.5 py-2 px-4 border border-light-border dark:border-dark-border rounded-input text-gray-700 dark:text-gray-300 hover:border-primary disabled:opacity-50">
                    <X size={15} /> Conserver l’avis (sans suite)
                  </button>
                  <button onClick={() => setAction({ s, type: 'avis' })} disabled={busyId === s.id || !s.review_id} className="btn-primary text-sm flex items-center gap-1.5 py-2 px-4 disabled:opacity-50">
                    <Trash2 size={15} /> Supprimer l’avis
                  </button>
                  <button onClick={() => setAction({ s, type: 'compte' })} disabled={busyId === s.id || !s.auteur_id} className="text-sm flex items-center gap-1.5 py-2 px-4 rounded-input text-white bg-alert hover:opacity-90 disabled:opacity-50">
                    <UserX size={15} /> Supprimer l’avis et le compte
                  </button>
                </div>
              </div>
            ) : (
              <p className="text-xs text-gray-500 flex items-center gap-1">
                <Check size={13} /> {s.decision ? DECISIONS[s.decision] : (s.status === 'resolved' ? 'Traité' : 'Sans suite')}
                {s.handled_at ? ` le ${fmt(s.handled_at)}` : ''}{s.admin_note ? ` — ${s.admin_note}` : ''}
              </p>
            )}
          </div>
        ))}
      </div>

      <ConfirmModal
        open={!!action}
        title={action?.type === 'compte' ? 'Supprimer l’avis et le compte de son auteur ?' : 'Supprimer cet avis ?'}
        message={action?.type === 'compte'
          ? `Le compte « ${action.s.auteur_pseudo ?? ''} » sera supprimé définitivement, avec tous ses avis, favoris et messages. Ses abonnements Stripe en cours sont arrêtés immédiatement, sans remboursement. Le membre est prévenu par e-mail, avec le motif. Action irréversible.`
          : 'L’avis disparaît du site et son auteur est prévenu par e-mail, avec le motif du signalement. Une copie est gardée un an pour justifier la décision.'}
        confirmLabel={action?.type === 'compte' ? 'Supprimer le compte' : 'Supprimer l’avis'}
        onCancel={() => setAction(null)}
        onConfirm={confirmer}
        loading={!!action && busyId === action.s.id}
      />
    </div>
  );
}
