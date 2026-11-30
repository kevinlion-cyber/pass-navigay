import { useEffect, useState, useCallback } from 'react';
import { useOutletContext } from 'react-router-dom';
import { MessageSquare, Send, Loader2, Flag, Users } from 'lucide-react';
import toast from 'react-hot-toast';
import { supabase } from '../../lib/supabase';
import type { Establishment, AvisPublic } from '../../lib/types';
import { MOTIFS_AVIS, signalerAvis, CATEGORIE_ANONYME } from '../../lib/avis';
import LoadingSpinner from '../../components/ui/LoadingSpinner';
import StarRating from '../../components/ui/StarRating';
import ShieldRating from '../../components/ui/ShieldRating';

interface PartnerContext {
  establishment: Establishment;
}

export default function PartnerReviews() {
  const { establishment } = useOutletContext<PartnerContext>();
  const [reviews, setReviews] = useState<AvisPublic[]>([]);
  const [aSignaler, setASignaler] = useState<AvisPublic | null>(null);
  const [motif, setMotif] = useState('faux_avis');
  const [details, setDetails] = useState('');
  const [envoi, setEnvoi] = useState(false);
  const [signales, setSignales] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      // Vue avis_publics (migration 93) : pas d'identifiant d'auteur, avis anonymes sur les fiches Coquin 18+.
      const { data: revs } = await supabase
        .from('avis_publics')
        .select('*')
        .eq('establishment_id', establishment.id)
        .order('created_at', { ascending: false });
      const list = (revs as AvisPublic[]) || [];
      setReviews(list);
      // État de vos signalements (en attente / traité).
      const { data: sig } = await supabase
        .from('signalements_avis')
        .select('review_id, status')
        .eq('establishment_id', establishment.id);
      setSignales(Object.fromEntries((sig || []).filter((x) => x.review_id).map((x) => [x.review_id as string, x.status as string])));
      setDrafts(Object.fromEntries(list.map((r) => [r.id, r.reply || ''])));
    } catch {
      toast.error('Erreur lors du chargement des avis');
    }
    setLoading(false);
  }, [establishment.id]);

  useEffect(() => { load(); }, [load]);

  const saveReply = async (reviewId: string) => {
    setSavingId(reviewId);
    const { error } = await supabase.rpc('set_review_reply', {
      p_review_id: reviewId,
      p_reply: drafts[reviewId] ?? '',
    });
    setSavingId(null);
    if (error) {
      toast.error('Erreur lors de l\'enregistrement de la réponse');
    } else {
      toast.success('Réponse enregistrée');
      load();
    }
  };

  const envoyerSignalement = async () => {
    if (!aSignaler) return;
    setEnvoi(true);
    try {
      await signalerAvis(aSignaler.id, motif, details.trim());
      toast.success("Signalement envoyé. L'équipe Pass Navigay va l'examiner.");
      setSignales((x) => ({ ...x, [aSignaler.id]: 'open' }));
      setASignaler(null);
      setDetails('');
      setMotif('faux_avis');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Erreur');
    }
    setEnvoi(false);
  };

  const avg = reviews.length > 0
    ? (reviews.reduce((s, r) => s + r.rating, 0) / reviews.length).toFixed(1)
    : '—';

  if (loading) return <div className="flex justify-center py-20"><LoadingSpinner size={32} /></div>;

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white flex items-center gap-2">
          <MessageSquare size={22} style={{ color: '#7B2D8B' }} />
          Avis clients
        </h1>
        <p className="text-sm text-gray-400 mt-1">
          {reviews.length} avis · note moyenne {avg}{reviews.length > 0 ? '/5' : ''}
        </p>
        {establishment.category === CATEGORIE_ANONYME && (
          <p className="text-xs text-gray-400 mt-2 leading-relaxed">
            Votre établissement est dans la catégorie Coquin 18+ : les avis y sont publiés sans pseudo ni photo,
            pour protéger la vie privée des membres. L'équipe Pass Navigay connaît l'auteur de chaque avis.
            Si un avis vous semble abusif, utilisez « Signaler cet avis » : nous l'examinerons et pourrons le supprimer,
            voire fermer le compte de son auteur.
          </p>
        )}
      </div>

      {reviews.length === 0 ? (
        <div className="text-center py-16 rounded-card" style={{ background: 'var(--pn-surface)', border: '1px solid var(--pn-border2)' }}>
          <MessageSquare size={40} className="mx-auto text-gray-600 mb-3" />
          <p className="text-gray-400">Pas encore d'avis sur votre établissement.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {reviews.map((r) => (
            <div key={r.id} className="rounded-card p-4" style={{ background: 'var(--pn-surface)', border: '1px solid var(--pn-border2)' }}>
              <div className="flex items-center gap-3 mb-2">
                <div className="w-8 h-8 rounded-full bg-primary/15 flex items-center justify-center text-xs font-medium text-white overflow-hidden shrink-0">
                  {r.anonyme ? (
                    <Users size={14} />
                  ) : r.auteur_avatar ? (
                    <img loading="lazy" decoding="async" src={r.auteur_avatar} alt="" className="w-full h-full object-cover" />
                  ) : (
                    (r.auteur_pseudo?.charAt(0).toUpperCase()) || '?'
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-gray-900 dark:text-white">{r.anonyme ? 'Avis anonyme' : (r.auteur_pseudo || 'Membre Pass Navigay')}</p>
                  <div className="flex items-center gap-2 flex-wrap mt-0.5">
                    <StarRating rating={r.rating} size={13} />
                    {r.safety_rating != null && r.safety_rating > 0 && (
                      <ShieldRating rating={r.safety_rating} size={13} />
                    )}
                  </div>
                </div>
                <span className="text-xs text-gray-500 ml-auto">
                  {new Date(r.created_at).toLocaleDateString('fr-FR')}
                </span>
              </div>

              {r.comment && <p className="text-sm text-gray-300 mb-3">{r.comment}</p>}

              <div className="mt-2">
                <label className="block text-xs font-medium text-gray-400 mb-1.5">
                  {r.reply ? 'Votre réponse' : 'Répondre à cet avis'}
                </label>
                <textarea
                  value={drafts[r.id] ?? ''}
                  onChange={(e) => setDrafts((d) => ({ ...d, [r.id]: e.target.value }))}
                  rows={2}
                  placeholder="Votre réponse publique…"
                  className="w-full px-3 py-2 rounded-input text-sm text-gray-900 dark:text-white placeholder-gray-600 outline-none resize-none"
                  style={{ background: 'var(--pn-bg)', border: '1px solid var(--pn-border2)' }}
                />
                <div className="flex items-center justify-between gap-3 mt-2">
                  {signales[r.id] === 'open' ? (
                    <span className="text-xs text-amber-500 inline-flex items-center gap-1"><Flag size={13} /> Signalement en cours d'examen</span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setASignaler(r)}
                      className="text-xs text-gray-400 hover:text-red-400 inline-flex items-center gap-1 transition-colors"
                    >
                      <Flag size={13} /> Signaler cet avis
                    </button>
                  )}
                  <button
                    onClick={() => saveReply(r.id)}
                    disabled={savingId === r.id || (drafts[r.id] ?? '') === (r.reply || '')}
                    className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-input text-sm font-semibold text-gray-900 dark:text-white transition-all hover:opacity-90 disabled:opacity-40"
                    style={{ background: '#7B2D8B' }}
                  >
                    {savingId === r.id ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                    {r.reply ? 'Mettre à jour' : 'Publier la réponse'}
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {aSignaler && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60" role="dialog" aria-modal="true">
          <div className="w-full max-w-md rounded-card p-5 space-y-4" style={{ background: 'var(--pn-surface)', border: '1px solid var(--pn-border2)' }}>
            <div>
              <h2 className="text-lg font-semibold text-gray-900 dark:text-white flex items-center gap-2">
                <Flag size={18} className="text-red-400" /> Signaler cet avis
              </h2>
              <p className="text-xs text-gray-400 mt-1 leading-relaxed">
                Le signalement est transmis à l'équipe Pass Navigay, qui décidera de conserver l'avis, de le supprimer
                ou de fermer le compte de son auteur. L'auteur n'est pas prévenu que vous l'avez signalé.
              </p>
            </div>
            <label className="block">
              <span className="block text-xs font-medium text-gray-400 mb-1.5">Motif</span>
              <select
                value={motif}
                onChange={(e) => setMotif(e.target.value)}
                className="w-full px-3 py-2 rounded-input text-sm text-gray-900 dark:text-white outline-none"
                style={{ background: 'var(--pn-bg)', border: '1px solid var(--pn-border2)' }}
              >
                {MOTIFS_AVIS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
              </select>
            </label>
            <label className="block">
              <span className="block text-xs font-medium text-gray-400 mb-1.5">Précisions (facultatif)</span>
              <textarea
                value={details}
                onChange={(e) => setDetails(e.target.value.slice(0, 1000))}
                rows={3}
                placeholder="Expliquez en quelques mots ce qui pose problème…"
                className="w-full px-3 py-2 rounded-input text-sm text-gray-900 dark:text-white placeholder-gray-600 outline-none resize-none"
                style={{ background: 'var(--pn-bg)', border: '1px solid var(--pn-border2)' }}
              />
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setASignaler(null)} disabled={envoi} className="px-4 py-1.5 rounded-input text-sm text-gray-400 hover:text-white">
                Annuler
              </button>
              <button
                type="button"
                onClick={envoyerSignalement}
                disabled={envoi}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-input text-sm font-semibold text-white disabled:opacity-40"
                style={{ background: '#c0392b' }}
              >
                {envoi ? <Loader2 size={14} className="animate-spin" /> : <Flag size={14} />} Envoyer le signalement
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
