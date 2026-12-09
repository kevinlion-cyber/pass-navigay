import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CheckCircle2, Loader2, AlertCircle } from 'lucide-react';
import { supabase } from '../lib/supabase';

// Page du lien « Ne plus recevoir nos e-mails » des e-mails aux établissements (migration 99).
// Le lien contient l'empreinte de l'adresse (jamais l'adresse elle-même) et un jeton signé :
// la base vérifie le jeton avant d'enregistrer l'opposition. Vouvoiement (public professionnel).
export default function Desinscription() {
  const [params] = useSearchParams();
  const [etat, setEtat] = useState<'attente' | 'ok' | 'erreur'>('attente');

  useEffect(() => {
    const h = params.get('h') ?? '';
    const t = params.get('t') ?? '';
    if (!/^[0-9a-f]{64}$/.test(h) || !/^[0-9a-f]{64}$/.test(t)) { setEtat('erreur'); return; }
    supabase.rpc('desinscrire_email', { p_empreinte: h, p_jeton: t })
      .then(({ data, error }) => setEtat(!error && data === true ? 'ok' : 'erreur'));
  }, [params]);

  return (
    <div className="min-h-[70dvh] flex items-center justify-center p-6">
      <div className="max-w-md w-full text-center space-y-4 bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border rounded-card p-8">
        {etat === 'attente' && <Loader2 className="mx-auto animate-spin text-primary" size={32} />}
        {etat === 'ok' && (
          <>
            <CheckCircle2 className="mx-auto text-success" size={36} />
            <h1 className="text-lg font-semibold text-gray-900 dark:text-white">Vous êtes désinscrit</h1>
            <p className="text-sm text-gray-600 dark:text-gray-400">
              Vous ne recevrez plus nos e-mails de présentation à cette adresse. Votre fiche reste visible dans l'annuaire.
            </p>
          </>
        )}
        {etat === 'erreur' && (
          <>
            <AlertCircle className="mx-auto text-alert" size={36} />
            <h1 className="text-lg font-semibold text-gray-900 dark:text-white">Lien non reconnu</h1>
            <p className="text-sm text-gray-600 dark:text-gray-400">
              Ce lien de désinscription est incomplet ou abîmé. Pour ne plus recevoir nos e-mails, écrivez-nous à{' '}
              <a href="mailto:bonjour@passnavigay.com" className="text-primary underline">bonjour@passnavigay.com</a>.
            </p>
          </>
        )}
        <Link to="/explorer" className="inline-block text-sm text-primary hover:underline">Découvrir Pass Navigay</Link>
      </div>
    </div>
  );
}
