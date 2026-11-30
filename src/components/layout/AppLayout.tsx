import { Outlet, Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import Header from './Header';
import BottomNav from './BottomNav';
import LiensLegaux, { PiedDePageOrdinateur } from './LiensLegaux';
import { SensitiveConsentPrompt } from '../ui/SensitiveConsent';
import LoadingSpinner from '../ui/LoadingSpinner';
import BandeauCgu from '../BandeauCgu';

/**
 * Coquille du site (en-tête + navigation).
 *
 * ⛔ Avant, ce composant renvoyait TOUT visiteur non connecté vers la page
 * d'inscription dès que le réglage « inscription obligatoire » était actif.
 * Conséquence : personne ne voyait l'annuaire sans créer un compte, et Google
 * non plus, donc aucune des pages ne pouvait remonter dans les résultats.
 *
 * Désormais la consultation est libre (annuaire, fiches, événements, promos) et
 * seul l'espace membre demande un compte : `requireAuth` sur le groupe de routes
 * concerné. La mise en avant de l'inscription passe par le mot de bienvenue
 * (`WelcomeModal`), qui lit toujours le réglage `require_signup`.
 */
const SANS_PIED = new Set(['/', '/explorer', '/inscription', '/connexion']);

export default function AppLayout({ requireAuth = false }: { requireAuth?: boolean }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  // Pages publiques : affichées tout de suite, sans attendre la vérification de la
  // connexion (qui peut prendre longtemps sur téléphone) ; elles se mettent à jour quand
  // le membre est reconnu. Pages réservées aux membres : on attend, avec un indicateur,
  // pour ne pas renvoyer un membre connecté vers l'inscription par erreur.
  if (loading && requireAuth) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-light-bg dark:bg-dark-bg">
        <LoadingSpinner size={32} />
      </div>
    );
  }

  if (requireAuth && !user) {
    const back = encodeURIComponent(location.pathname + location.search);
    return <Navigate to={`/inscription?redirect=${back}`} replace />;
  }

  return (
    <div className="min-h-screen">
      <Header />
      <BandeauCgu />
      <main className="pt-14 pb-16 md:pb-0">
        <Outlet />
        {/* Liens légaux pour tous. La page Lieux (hauteur fixe) les place au bas de sa
            liste, et la conversation (plein écran) n'en a pas besoin. */}
        {!SANS_PIED.has(location.pathname) && !location.pathname.startsWith('/messages/') && (
          <>
            {/* Téléphone : ligne de liens en bas de la liste. Ordinateur : vrai pied de page. */}
            <LiensLegaux className="px-4 pt-6 pb-4 lg:hidden" />
            <PiedDePageOrdinateur className="mt-8" />
          </>
        )}
      </main>
      <BottomNav />
      {/* RGPD : accord demandé aux membres qui avaient répondu sans case de consentement */}
      {user && <SensitiveConsentPrompt />}
    </div>
  );
}
