import { useCallback, useEffect, useState } from 'react';
import { Activity, RefreshCw, CheckCircle2, AlertTriangle, Clock, Loader2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { supabase } from '../../lib/supabase';

// Admin → Santé (29/11/2026, rapport d'audit sections 7 et 9 : observabilité).
// Résume en un coup d'œil si les automatismes tournent : tâches de nuit, appels de
// fonctions, paiements Stripe, envoi HubSpot, alertes de signalement.
// Données fournies par la fonction de base admin_sante() (migration 91), réservée aux admins.

interface Tache {
  nom: string; horaire: string; active: boolean; derniere: string | null;
  statut: string | null; message: string | null; echecs_7j: number;
}
interface Sante {
  genere_le: string;
  taches: Tache[];
  appels: { disponible: boolean; total?: number; erreurs?: number; derniere_erreur?: { quand: string; code: number | null; message: string | null } | null };
  stripe: { dernier: string | null; recus_7j: number; erreurs_7j: number; derniere_erreur: { quand: string; type: string; message: string | null } | null };
  hubspot: { en_attente: number; en_erreur: number; derniere_erreur: string | null; dernier_envoi: string | null } | null;
  signalements_sans_alerte: number;
}

// Noms lisibles des tâches planifiées.
const NOMS: Record<string, string> = {
  'pn-expire-offres': 'Fin des Premium / Pro échus',
  'pn-purge-rgpd': 'Effacement RGPD (statistiques, signalements…)',
  'pn-purge-avis-supprimes': 'Effacement des avis supprimés',
  'pn-purge-acceptations': 'Effacement des preuves de paiement (5 ans)',
  'pn-purge-conservation': 'Effacements divers (compteurs, journal Stripe…)',
  'pn-purge-contact': 'Effacement des messages de contact',
  'pn-purge-retractations': 'Effacement des renonciations (5 ans)',
  'pn-purge-brouillons-evenements': 'Effacement des brouillons d’événements',
  'pn-comptes-inactifs': 'Comptes inactifs (3 ans)',
  'pn-hubspot': 'Envoi vers HubSpot',
  'pn-purge-evenements': 'Effacement des événements passés (30 jours)',
  'pn-purge-envois-prospection': 'Effacement du journal des e-mails aux établissements (3 ans)',
  'pn-purge-consultations': 'Effacement du journal des consultations de profils (90 jours)',
  'pn-purge-signalements-avis': 'Effacement des avis signalés traités (1 an)',
  'pn-rappel-renouvellement': 'Rappel avant renouvellement annuel (e-mail)',
  'pn-purge-rappels-renouvellement': 'Effacement des traces de rappel (5 ans)',
};

const fmt = (d: string | null) => d
  ? new Date(d).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
  : 'jamais';

function Pastille({ ok, attention }: { ok: boolean; attention?: boolean }) {
  if (ok) return <CheckCircle2 size={18} className="text-green-600 shrink-0" aria-label="OK" />;
  return <AlertTriangle size={18} className={`${attention ? 'text-amber-500' : 'text-red-600'} shrink-0`} aria-label="À vérifier" />;
}

function Bloc({ titre, ok, attention, children }: { titre: string; ok: boolean; attention?: boolean; children: React.ReactNode }) {
  return (
    <div className="card p-4 space-y-2">
      <div className="flex items-center gap-2">
        <Pastille ok={ok} attention={attention} />
        <h2 className="text-sm font-semibold text-gray-900 dark:text-white">{titre}</h2>
      </div>
      <div className="text-sm text-gray-600 dark:text-gray-300 space-y-1">{children}</div>
    </div>
  );
}

export default function AdminSante() {
  const [sante, setSante] = useState<Sante | null>(null);
  const [loading, setLoading] = useState(true);

  const charger = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase.rpc('admin_sante');
    if (error) toast.error('L’état technique n’a pas pu être chargé.');
    setSante((data as Sante) ?? null);
    setLoading(false);
  }, []);
  useEffect(() => { charger(); }, [charger]);

  if (loading && !sante) {
    return <div className="flex justify-center py-20"><Loader2 className="animate-spin text-primary" /></div>;
  }
  if (!sante) {
    return <p className="text-sm text-gray-500 py-10 text-center">Impossible d’afficher l’état technique. La migration 91 a-t-elle été lancée ?</p>;
  }

  const tachesKo = sante.taches.filter((t) => t.statut === 'failed' || !t.active);
  const tachesAttention = sante.taches.filter((t) => t.statut !== 'failed' && t.echecs_7j > 0);
  const appelsKo = (sante.appels.erreurs ?? 0) > 0;
  const stripeKo = sante.stripe.erreurs_7j > 0;
  const hubspotKo = (sante.hubspot?.en_erreur ?? 0) > 0;
  const toutVaBien = !tachesKo.length && !appelsKo && !stripeKo && !hubspotKo && sante.signalements_sans_alerte === 0;

  return (
    <div className="space-y-5 max-w-4xl">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2">
          <Activity size={20} className="text-primary" />
          <h1 className="text-xl font-bold text-gray-900 dark:text-white">Santé technique</h1>
        </div>
        <button onClick={charger} disabled={loading} className="btn-secondary flex items-center gap-2 text-sm">
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Actualiser
        </button>
      </div>

      <div className={`rounded-xl p-4 text-sm font-medium ${toutVaBien
        ? 'bg-green-50 text-green-800 dark:bg-green-900/20 dark:text-green-300'
        : 'bg-amber-50 text-amber-900 dark:bg-amber-900/20 dark:text-amber-200'}`}>
        {toutVaBien
          ? 'Tout fonctionne normalement.'
          : 'Un ou plusieurs automatismes demandent ton attention (détails ci-dessous). En cas de doute, envoie une capture de cette page à ton développeur.'}
        <span className="block text-xs font-normal opacity-75 mt-1">État au {fmt(sante.genere_le)}</span>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Bloc titre="Paiements Stripe" ok={!stripeKo}>
          <p>Dernier événement reçu : <strong>{fmt(sante.stripe.dernier)}</strong></p>
          <p>Reçus sur 7 jours : {sante.stripe.recus_7j} · en erreur : {sante.stripe.erreurs_7j}</p>
          {sante.stripe.derniere_erreur && (
            <p className="text-xs text-red-600">Dernière erreur ({fmt(sante.stripe.derniere_erreur.quand)}, {sante.stripe.derniere_erreur.type}) : {sante.stripe.derniere_erreur.message}</p>
          )}
          <p className="text-xs text-gray-500">Une erreur est réessayée par Stripe pendant 3 jours. Si elle persiste, l’accès Premium ou Pro du client peut ne pas s’être activé.</p>
        </Bloc>

        <Bloc titre="Envoi vers HubSpot" ok={!hubspotKo}>
          {sante.hubspot ? (
            <>
              <p>En attente : {sante.hubspot.en_attente} · en erreur : {sante.hubspot.en_erreur}</p>
              <p>Dernier envoi réussi : {fmt(sante.hubspot.dernier_envoi)}</p>
              {sante.hubspot.derniere_erreur && <p className="text-xs text-red-600">Dernière erreur : {sante.hubspot.derniere_erreur}</p>}
            </>
          ) : <p>Non installé.</p>}
        </Bloc>

        <Bloc titre="Alertes de signalement" ok={sante.signalements_sans_alerte === 0}>
          <p>Signalements sans e-mail d’alerte depuis plus de 15 min : <strong>{sante.signalements_sans_alerte}</strong></p>
          <p className="text-xs text-gray-500">Ils restent visibles dans Admin → Signalements.</p>
        </Bloc>

        <Bloc titre="Appels des tâches automatiques (24 h)" ok={!appelsKo} attention>
          {sante.appels.disponible ? (
            <>
              <p>Appels : {sante.appels.total ?? 0} · en erreur : {sante.appels.erreurs ?? 0}</p>
              {sante.appels.derniere_erreur && (
                <p className="text-xs text-red-600">Dernière erreur ({fmt(sante.appels.derniere_erreur.quand)}, code {sante.appels.derniere_erreur.code ?? '—'}) : {sante.appels.derniere_erreur.message}</p>
              )}
            </>
          ) : <p>Information indisponible.</p>}
        </Bloc>
      </div>

      <div className="card p-4 space-y-3">
        <div className="flex items-center gap-2">
          <Pastille ok={!tachesKo.length} attention={!tachesKo.length && tachesAttention.length > 0} />
          <h2 className="text-sm font-semibold text-gray-900 dark:text-white">Tâches planifiées</h2>
        </div>
        {sante.taches.length === 0 && <p className="text-sm text-gray-500">Aucune tâche trouvée.</p>}
        <ul className="divide-y divide-light-border dark:divide-dark-border">
          {sante.taches.map((t) => {
            const ko = t.statut === 'failed' || !t.active;
            return (
              <li key={t.nom} className="py-2 flex items-start gap-3 text-sm">
                {ko ? <AlertTriangle size={16} className="text-red-600 mt-0.5 shrink-0" />
                  : t.echecs_7j > 0 ? <AlertTriangle size={16} className="text-amber-500 mt-0.5 shrink-0" />
                  : t.derniere ? <CheckCircle2 size={16} className="text-green-600 mt-0.5 shrink-0" />
                  : <Clock size={16} className="text-gray-400 mt-0.5 shrink-0" />}
                <div className="min-w-0">
                  <p className="font-medium text-gray-900 dark:text-white">{NOMS[t.nom] ?? t.nom}</p>
                  <p className="text-xs text-gray-500">
                    {!t.active ? 'Désactivée' : `Dernière exécution : ${fmt(t.derniere)}`}
                    {t.echecs_7j > 0 && ` · ${t.echecs_7j} échec(s) sur 7 jours`}
                  </p>
                  {ko && t.message && <p className="text-xs text-red-600 break-words">{t.message}</p>}
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
