import { useState } from 'react';
import { Check, Loader2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { supabase } from '../lib/supabase';
import { useUserPlans } from '../lib/userPlans';
import CaseConsentement from '../components/ui/CaseConsentement';
import { ouvrirGestionAbonnementPremium, dateFinPremium } from '../lib/abonnementPremium';

// Bandeau retiré le 29/11/2026 : inclus dès le Free Pass selon les Conditions de participation.
const PRO_FEATURES = [
  'Galerie photos',
  'Description complète',
  'Création d\'événements',
  'Système de promotions / couponing',
  'Boutons de partage',
  'Visibilité renforcée',
];

// Prix reel affiche (annuel). Mensuel = 6,69 EUR. Textes valides par Kevin.
const PREMIUM_YEARLY = 69;

export default function Pricing() {
  const { user, profile } = useAuth();
  const dejaPremium = profile?.is_premium === true;
  const [gestionBusy, setGestionBusy] = useState(false);
  const [demarrageImmediat, setDemarrageImmediat] = useState(false);
  const { premiumFeatures } = useUserPlans();
  const navigate = useNavigate();
  const [loading, setLoading] = useState<'pro' | 'premium' | null>(null);
  const [premiumInterval, setPremiumInterval] = useState<'monthly' | 'yearly'>('yearly');

  const handleSubscribe = async (type: 'pro' | 'premium') => {
    if (!user) {
      navigate('/connexion');
      return;
    }

    if (type === 'pro') {
      navigate('/pros');
      return;
    }

    if (dejaPremium) {
      toast('Tu es déjà Premium.');
      return;
    }
    if (!demarrageImmediat) {
      toast.error('Coche la case pour démarrer ton Premium tout de suite.');
      return;
    }

    setLoading(type);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const apiUrl = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/create-premium-checkout`;
      const res = await fetch(apiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'apikey': import.meta.env.VITE_SUPABASE_ANON_KEY,
          'Authorization': `Bearer ${session?.access_token ?? ''}`,
        },
        body: JSON.stringify({ billingInterval: premiumInterval, executionImmediate: true }),
      });
      const data = await res.json();
      if (data?.url) {
        window.open(data.url, '_blank');
        return;
      }
      toast.error(data?.error || 'Erreur lors de la création du paiement');
    } catch {
      toast.error('Erreur de connexion');
    } finally {
      setLoading(null);
    }
  };

  return (
    <div className="max-w-4xl mx-auto p-4 py-12 space-y-8">
      <div className="text-center space-y-2">
        <h1 className="text-3xl font-semibold text-gray-900 dark:text-white">Tarifs</h1>
        <p className="text-gray-500 dark:text-gray-400">Choisis l'offre qui te convient</p>
      </div>

      <div className="grid md:grid-cols-2 gap-6">
        <div className="card p-6 space-y-6">
          <div>
            <h2 className="text-lg font-semibold text-gray-900 dark:text-white">Profil Pro Établissement</h2>
            <div className="mt-2">
              <span className="text-3xl font-semibold text-gray-900 dark:text-white">690</span>
              <span className="text-gray-500 dark:text-gray-400"> € TTC/an</span>
            </div>
          </div>

          <ul className="space-y-3">
            {PRO_FEATURES.map((feature) => (
              <li key={feature} className="flex items-start gap-3 text-sm text-gray-600 dark:text-gray-400">
                <Check size={16} className="text-success shrink-0 mt-0.5" />
                {feature}
              </li>
            ))}
          </ul>

          <button onClick={() => handleSubscribe('pro')} className="btn-primary w-full">
            Souscrire Pro
          </button>
        </div>

        <div className="card p-6 space-y-6 border-primary">
          <div>
            <h2 className="text-lg font-semibold text-gray-900 dark:text-white">Premium Utilisateur</h2>

            {/* Billing toggle */}
            <div className="flex items-center gap-1 mt-3 p-1 rounded-lg bg-gray-100 dark:bg-white/5">
              <button
                onClick={() => setPremiumInterval('monthly')}
                className={`flex-1 py-1.5 px-3 rounded-md text-[13px] font-medium transition-all ${
                  premiumInterval === 'monthly'
                    ? 'bg-white dark:bg-purple-600 text-gray-900 dark:text-white shadow-sm'
                    : 'text-gray-500 dark:text-gray-400'
                }`}
              >
                Mensuel
              </button>
              <button
                onClick={() => setPremiumInterval('yearly')}
                className={`flex-1 py-1.5 px-3 rounded-md text-[13px] font-medium transition-all ${
                  premiumInterval === 'yearly'
                    ? 'bg-white dark:bg-purple-600 text-gray-900 dark:text-white shadow-sm'
                    : 'text-gray-500 dark:text-gray-400'
                }`}
              >
                Annuel <span className="ml-1 px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400">2 mois offerts</span>
              </button>
            </div>

            <div className="mt-3">
              {premiumInterval === 'yearly' ? (
                <>
                  <span className="text-3xl font-semibold text-gray-900 dark:text-white">{PREMIUM_YEARLY}</span>
                  <span className="text-gray-500 dark:text-gray-400"> € TTC/an</span>
                  <p className="text-xs mt-0.5 font-medium text-emerald-600 dark:text-emerald-400">soit 5,75 €/mois — tu économises 11,28 €/an</p>
                </>
              ) : (
                <>
                  <span className="text-3xl font-semibold text-gray-900 dark:text-white">6,69</span>
                  <span className="text-gray-500 dark:text-gray-400"> € TTC/mois</span>
                  <p className="text-xs text-gray-400 mt-0.5">Sans engagement · Résiliation à tout moment</p>
                </>
              )}
            </div>
          </div>

          <ul className="space-y-3">
            {premiumFeatures.map((feature) => (
              <li key={feature} className="flex items-start gap-3 text-sm text-gray-600 dark:text-gray-400">
                <Check size={16} className="text-success shrink-0 mt-0.5" />
                {feature}
              </li>
            ))}
          </ul>

          {dejaPremium ? (
            // Déjà Premium : pas de second abonnement possible, accès direct à la gestion
            // et à la résiliation (avant : « Souscrire Premium » ouvrait un 2e paiement).
            <div className="space-y-2">
              <p className="text-sm text-center text-gray-600 dark:text-gray-300">
                Tu es déjà Premium{dateFinPremium(profile?.premium_expires_at) ? ` jusqu'au ${dateFinPremium(profile?.premium_expires_at)}` : ''}.
              </p>
              <button
                onClick={async () => { setGestionBusy(true); if (!(await ouvrirGestionAbonnementPremium())) setGestionBusy(false); }}
                disabled={gestionBusy}
                className="btn-primary w-full flex items-center justify-center gap-2"
              >
                {gestionBusy && <Loader2 size={16} className="animate-spin" />}
                Gérer ou résilier mon abonnement
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {user && <CaseConsentement type="paiement_premium" coche={demarrageImmediat} onChange={setDemarrageImmediat} />}
              <button onClick={() => handleSubscribe('premium')} disabled={loading === 'premium' || (!!user && !demarrageImmediat)} className="btn-primary w-full flex items-center justify-center gap-2 disabled:opacity-50">
                {loading === 'premium' && <Loader2 size={16} className="animate-spin" />}
                Souscrire Premium
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
