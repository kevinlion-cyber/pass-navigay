import { useEffect, useState } from 'react';
import { UserPlus, Bot, AlertTriangle } from 'lucide-react';
import { supabase } from '../../lib/supabase';

// Parcours d'inscription (10/12/2026) : où les visiteurs s'arrêtent entre l'invitation à créer un
// compte et l'inscription terminée. Visites de robots mises à part. Fonction de base
// `admin_parcours_inscription` (migration 100). Étapes mesurées depuis le 10/12/2026.

interface Parcours {
  visites: number; visites_robots: number; visites_une_page: number;
  invitation_vue: number; ouverture: number; pseudo: number; email: number; code_envoye: number;
  code_erreur: number; erreur_creation: number; inscriptions: number;
  comptes_crees: number; comptes_non_confirmes: number;
}

const ETAPES: [keyof Parcours, string][] = [
  ['invitation_vue', "Invitation à créer un compte vue"],
  ['ouverture', "Formulaire d'inscription ouvert"],
  ['pseudo', 'Pseudo saisi'],
  ['email', 'E-mail saisi'],
  ['code_envoye', 'Compte créé, code envoyé'],
  ['inscriptions', 'Inscription terminée (code validé)'],
];

export default function ParcoursInscription({ days }: { days: number }) {
  const [p, setP] = useState<Parcours | null>(null);
  const [erreur, setErreur] = useState(false);

  useEffect(() => {
    let fini = false;
    supabase.rpc('admin_parcours_inscription', { p_jours: days }).then(({ data, error }) => {
      if (fini) return;
      if (error) { setErreur(true); setP(null); } else { setErreur(false); setP(data as Parcours); }
    });
    return () => { fini = true; };
  }, [days]);

  if (erreur) {
    return (
      <div className="bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border rounded-card p-6 text-sm text-gray-500">
        Parcours d'inscription indisponible : la migration 100 n'est peut-être pas encore lancée.
      </div>
    );
  }
  if (!p) return null;

  const base = Math.max(1, p.visites);
  const pct = (n: number) => (p.visites ? `${Math.round((n / base) * 1000) / 10} %` : '—');

  return (
    <div className="bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border rounded-card p-6 space-y-4">
      <h2 className="text-sm font-semibold text-gray-900 dark:text-white flex items-center gap-2">
        <UserPlus size={15} className="text-primary" /> Parcours d'inscription
      </h2>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
        <div className="rounded-input bg-light-bg dark:bg-dark-bg p-3">
          <p className="text-gray-500 text-xs">Visites de personnes</p>
          <p className="text-lg font-semibold text-gray-900 dark:text-white">{p.visites}</p>
          <p className="text-xs text-gray-500">dont {p.visites_une_page} repartie{p.visites_une_page > 1 ? 's' : ''} après une seule page</p>
        </div>
        <div className="rounded-input bg-light-bg dark:bg-dark-bg p-3">
          <p className="text-gray-500 text-xs flex items-center gap-1"><Bot size={12} /> Visites de robots (non comptées)</p>
          <p className="text-lg font-semibold text-gray-900 dark:text-white">{p.visites_robots}</p>
          <p className="text-xs text-gray-500">Google et autres robots qui lisent les pages</p>
        </div>
        <div className="rounded-input bg-light-bg dark:bg-dark-bg p-3">
          <p className="text-gray-500 text-xs">Comptes créés jamais confirmés</p>
          <p className="text-lg font-semibold text-gray-900 dark:text-white">{p.comptes_non_confirmes} <span className="text-sm font-normal text-gray-500">sur {p.comptes_crees}</span></p>
          <p className="text-xs text-gray-500">code reçu par e-mail jamais saisi</p>
        </div>
      </div>

      <div className="space-y-2">
        {ETAPES.map(([cle, label]) => {
          const n = p[cle] as number;
          return (
            <div key={cle}>
              <div className="flex items-center justify-between text-sm mb-1">
                <span className="text-gray-700 dark:text-gray-300">{label}</span>
                <span className="text-gray-900 dark:text-white font-semibold">{n} <span className="text-xs font-normal text-gray-500">· {pct(n)} des visites</span></span>
              </div>
              <div className="h-1.5 rounded-full bg-gray-200 dark:bg-dark-border overflow-hidden">
                <div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(100, (n / base) * 100)}%` }} />
              </div>
            </div>
          );
        })}
      </div>

      {(p.code_erreur > 0 || p.erreur_creation > 0) && (
        <p className="text-xs text-amber-600 dark:text-amber-400 flex items-start gap-1.5">
          <AlertTriangle size={13} className="mt-0.5 shrink-0" />
          {p.code_erreur > 0 && <>{p.code_erreur} visite{p.code_erreur > 1 ? 's' : ''} avec un code refusé. </>}
          {p.erreur_creation > 0 && <>{p.erreur_creation} création{p.erreur_creation > 1 ? 's' : ''} de compte refusée{p.erreur_creation > 1 ? 's' : ''} (adresse déjà utilisée ou erreur).</>}
        </p>
      )}
      <p className="text-xs text-gray-500">Étapes mesurées depuis le 10 décembre 2026. Les inscriptions terminées avant cette date sont comptées.</p>
    </div>
  );
}
