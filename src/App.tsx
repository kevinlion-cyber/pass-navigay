import { Suspense, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { lazyAvecRelance } from './lib/lazyAvecRelance';
import LoadingSpinner from './components/ui/LoadingSpinner';
import { Toaster } from 'react-hot-toast';
import { AuthProvider } from './contexts/AuthContext';
import { ThemeProvider } from './contexts/ThemeContext';
import { CategoriesProvider } from './contexts/CategoriesContext';
import AppLayout from './components/layout/AppLayout';
import WelcomeModal from './components/WelcomeModal';
const Survey = lazyAvecRelance(() => import('./pages/Survey'));
const Revendiquer = lazyAvecRelance(() => import('./pages/Revendiquer'));
const Desinscription = lazyAvecRelance(() => import('./pages/Desinscription'));
import Explore from './pages/Explore';
import { prechargerPagesCourantes } from './lib/prechargement';
// Pages courantes de l'appli (27/11/2026) : elles ne sont plus dans le premier
// téléchargement. L'annuaire (Explore) s'affiche donc plus vite ; les autres onglets
// sont téléchargés juste après, en arrière-plan (voir lib/prechargement.ts), pour que
// passer d'un onglet à l'autre reste instantané.
const Register = lazyAvecRelance(() => import('./pages/auth/Register'));
const Login = lazyAvecRelance(() => import('./pages/auth/Login'));
const Verify = lazyAvecRelance(() => import('./pages/auth/Verify'));
const ResetPassword = lazyAvecRelance(() => import('./pages/auth/ResetPassword'));
const EstablishmentDetail = lazyAvecRelance(() => import('./pages/EstablishmentDetail'));
const Favorites = lazyAvecRelance(() => import('./pages/Favorites'));
const Messages = lazyAvecRelance(() => import('./pages/Messages'));
const Conversation = lazyAvecRelance(() => import('./pages/Conversation'));
const ProfilePublic = lazyAvecRelance(() => import('./pages/ProfilePublic'));
const Events = lazyAvecRelance(() => import('./pages/Events'));
const EventDetail = lazyAvecRelance(() => import('./pages/EventDetail'));
const Promos = lazyAvecRelance(() => import('./pages/Promos'));
const PromoDetail = lazyAvecRelance(() => import('./pages/PromoDetail'));
const Members = lazyAvecRelance(() => import('./pages/Members'));
const EstablishmentForm = lazyAvecRelance(() => import('./pages/EstablishmentForm'));
const ProfileSettings = lazyAvecRelance(() => import('./pages/ProfileSettings'));
const Pricing = lazyAvecRelance(() => import('./pages/Pricing'));

const AdminRoot = lazyAvecRelance(() => import('./pages/Admin'));
const AdminDashboard = lazyAvecRelance(() => import('./pages/admin/AdminDashboard'));
const AdminAnalytics = lazyAvecRelance(() => import('./pages/admin/AdminAnalytics'));
const AdminSante = lazyAvecRelance(() => import('./pages/admin/AdminSante'));
const AdminUsers = lazyAvecRelance(() => import('./pages/admin/AdminUsers'));
const AdminSeo = lazyAvecRelance(() => import('./pages/admin/AdminSeo'));
const AdminEstablishments = lazyAvecRelance(() => import('./pages/admin/AdminEstablishments'));
const AdminDrafts = lazyAvecRelance(() => import('./pages/admin/AdminDrafts'));
const AdminSurvey = lazyAvecRelance(() => import('./pages/admin/AdminSurvey'));
const AdminCities = lazyAvecRelance(() => import('./pages/admin/AdminCities'));
const AdminSocial = lazyAvecRelance(() => import('./pages/admin/AdminSocial'));
const AdminClaims = lazyAvecRelance(() => import('./pages/admin/AdminClaims'));
const AdminReports = lazyAvecRelance(() => import('./pages/admin/AdminReports'));
const AdminEvents = lazyAvecRelance(() => import('./pages/admin/AdminEvents'));
const AdminEventDrafts = lazyAvecRelance(() => import('./pages/admin/AdminEventDrafts'));
const AdminPromotions = lazyAvecRelance(() => import('./pages/admin/AdminPromotions'));
const AdminMembers = lazyAvecRelance(() => import('./pages/admin/AdminMembers'));
const AdminPartners = lazyAvecRelance(() => import('./pages/admin/AdminPartners'));
const AdminGifts = lazyAvecRelance(() => import('./pages/admin/AdminGifts'));
const AdminSettings = lazyAvecRelance(() => import('./pages/admin/AdminSettings'));
const AdminCategories = lazyAvecRelance(() => import('./pages/admin/AdminCategories'));
const AdminProsLanding = lazyAvecRelance(() => import('./pages/admin/AdminProsLanding'));
const AdminPopups = lazyAvecRelance(() => import('./pages/admin/AdminPopups'));
const AdminTarifs = lazyAvecRelance(() => import('./pages/admin/AdminTarifs'));
const AdminAccount = lazyAvecRelance(() => import('./pages/admin/AdminAccount'));

const ProsLanding = lazyAvecRelance(() => import('./pages/pros/ProsLanding'));
const LegalLayout = lazyAvecRelance(() => import('./pages/legal/LegalLayout'));
const LegalMentions = lazyAvecRelance(() => import('./pages/legal/LegalMentions'));
const LegalCgu = lazyAvecRelance(() => import('./pages/legal/LegalCgu'));
const LegalConfidentialite = lazyAvecRelance(() => import('./pages/legal/LegalConfidentialite'));
const LegalContact = lazyAvecRelance(() => import('./pages/legal/LegalContact'));
const LegalCustomPage = lazyAvecRelance(() => import('./pages/legal/LegalCustomPage'));
const LegalCharte = lazyAvecRelance(() => import('./pages/legal/LegalCharte'));
const LegalConditionsPros = lazyAvecRelance(() => import('./pages/legal/LegalConditionsPros'));
const AdminLegal = lazyAvecRelance(() => import('./pages/admin/AdminLegal'));
const PartnerLayout = lazyAvecRelance(() => import('./components/partner/PartnerLayout'));
const PartnerDashboard = lazyAvecRelance(() => import('./pages/partner/PartnerDashboard'));
const PartnerEstablishment = lazyAvecRelance(() => import('./pages/partner/PartnerEstablishment'));
const PartnerEvents = lazyAvecRelance(() => import('./pages/partner/PartnerEvents'));
const PartnerPromotions = lazyAvecRelance(() => import('./pages/partner/PartnerPromotions'));
const PartnerReviews = lazyAvecRelance(() => import('./pages/partner/PartnerReviews'));
const PartnerSubscription = lazyAvecRelance(() => import('./pages/partner/PartnerSubscription'));
import PwaInstallPrompt from './components/ui/PwaInstallPrompt';
import RouteTracker from './components/analytics/RouteTracker';
import ConsentBanner from './components/ui/ConsentBanner';
import LegacyRedirect from './components/LegacyRedirect';

export default function App() {
  useEffect(() => { prechargerPagesCourantes(); }, []);
  return (
    <BrowserRouter>
      <AuthProvider>
        <ThemeProvider>
        <CategoriesProvider>
          <RouteTracker />
          <Toaster
            position="top-center"
            toastOptions={{
              duration: 3000,
              style: {
                background: 'var(--toast-bg, #16161f)',
                color: 'var(--toast-color, #f3f3f3)',
                borderRadius: '8px',
                fontSize: '14px',
              },
            }}
          />
          {/* Pages rarement visitées (admin, espace pro, légal…) chargées à la demande :
              le premier chargement du site est bien plus léger (optimisation du 26/11/2026). */}
          <Suspense
            fallback={
              <div className="min-h-[50vh] flex items-center justify-center">
                <LoadingSpinner size={32} />
              </div>
            }
          >
          <Routes>
            <Route path="/auth/verify" element={<Verify />} />
            <Route path="/auth/reset-password" element={<ResetPassword />} />

            <Route element={<AppLayout />}>
              {/*
                L'accueil, c'est le site lui-même : on arrive directement dans
                l'annuaire, et le mot de bienvenue s'affiche PAR-DESSUS. Avant,
                `/` était un écran d'accueil séparé sans aucun contenu, donc
                invisible pour Google et sans issue pour un visiteur non inscrit.
              */}
              <Route path="/" element={<><Explore /><WelcomeModal /></>} />
              {/*
                Inscription et connexion sont déjà des modales (`fixed inset-0`).
                On les rend DANS la coquille du site, avec l'annuaire derrière :
                en route de premier niveau, il n'y avait rien dessous, on quittait
                donc le site pour un formulaire plein écran. Ici on reste dedans,
                et fermer la modale rend simplement la main à l'annuaire.
              */}
              {/* Suspense local : l'annuaire reste affiché derrière pendant le court chargement de la fenêtre. */}
              <Route path="/inscription" element={<><Explore /><Suspense fallback={null}><Register /></Suspense></>} />
              <Route path="/connexion" element={<><Explore /><Suspense fallback={null}><Login /></Suspense></>} />
              <Route path="/explorer" element={<Explore />} />
              <Route path="/agenda" element={<Events />} />
              <Route path="/agenda/:eventId" element={<EventDetail />} />
              <Route path="/promotions" element={<Promos />} />
              <Route path="/promotions/:promoId" element={<PromoDetail />} />
              <Route path="/lieu/:slug" element={<EstablishmentDetail />} />
              <Route path="/tarifs" element={<Pricing />} />
              {/* Questionnaire de Kevin : page publique, anonyme. */}
              <Route path="/questionnaire" element={<Survey />} />
              <Route path="/questionnaire-pass-navigay" element={<LegacyRedirect to="/questionnaire" />} />
              <Route path="/revendiquer/:id" element={<Revendiquer />} />
              {/* Lien « Ne plus recevoir nos e-mails » des e-mails aux établissements (migration 99). */}
              <Route path="/desinscription" element={<Desinscription />} />

              {/*
                Anciennes adresses anglaises : conservées en redirection pour ne
                casser aucun lien déjà partagé (favoris, réseaux sociaux, Google).
                `/establishment/:id` reste servie par la fiche elle-même, qui
                redirige ensuite vers l'URL propre `/lieu/<nom-ville>`.
              */}
              <Route path="/establishment/:id" element={<EstablishmentDetail />} />
              <Route path="/auth/register" element={<LegacyRedirect to="/inscription" />} />
              <Route path="/auth/login" element={<LegacyRedirect to="/connexion" />} />
              <Route path="/explore" element={<LegacyRedirect to="/explorer" />} />
              <Route path="/events" element={<LegacyRedirect to="/agenda" />} />
              <Route path="/events/:eventId" element={<LegacyRedirect to="/agenda/:eventId" />} />
              <Route path="/promos" element={<LegacyRedirect to="/promotions" />} />
              <Route path="/promos/:promoId" element={<LegacyRedirect to="/promotions/:promoId" />} />
              <Route path="/pricing" element={<LegacyRedirect to="/tarifs" />} />

              {/*
                Membres : la page reste ACCESSIBLE sans compte. Elle était derrière la
                garde, donc un visiteur curieux était renvoyé à l'accueil avec une
                fenêtre d'inscription, sans jamais voir de quoi on parle. Elle explique
                maintenant ce qu'on y trouve, sans montrer un seul profil : c'est la
                page elle-même qui gère le verrou (réservé aux membres Premium).
              */}
              <Route path="/membres" element={<Members />} />
              <Route path="/members" element={<LegacyRedirect to="/membres" />} />
            </Route>

            {/* Espace membre : demande un compte, quel que soit le réglage. */}
            <Route element={<AppLayout requireAuth />}>
              <Route path="/ajouter-un-lieu" element={<EstablishmentForm />} />
              <Route path="/lieu/:id/modifier" element={<EstablishmentForm />} />
              <Route path="/favoris" element={<Favorites />} />
              <Route path="/messages" element={<Messages />} />
              <Route path="/messages/:userId" element={<Conversation />} />
              <Route path="/profil/parametres" element={<ProfileSettings />} />
              <Route path="/profil/:userId" element={<ProfilePublic />} />

              {/* Anciennes adresses anglaises de l'espace membre. */}
              <Route path="/members" element={<LegacyRedirect to="/membres" />} />
              <Route path="/establishment/new" element={<LegacyRedirect to="/ajouter-un-lieu" />} />
              <Route path="/establishment/:id/edit" element={<LegacyRedirect to="/lieu/:id/modifier" />} />
              <Route path="/favorites" element={<LegacyRedirect to="/favoris" />} />
              <Route path="/profile/settings" element={<LegacyRedirect to="/profil/parametres" />} />
              <Route path="/profile/:userId" element={<LegacyRedirect to="/profil/:userId" />} />
            </Route>

            <Route path="/admin" element={<AdminRoot />}>
              <Route index element={<AdminDashboard />} />
              <Route path="statistiques" element={<AdminAnalytics />} />
              <Route path="sante" element={<AdminSante />} />
              <Route path="utilisateurs" element={<AdminUsers />} />
              <Route path="referencement" element={<AdminSeo />} />
              <Route path="etablissements" element={<AdminEstablishments />} />
              <Route path="fiches-auto" element={<AdminDrafts />} />
              <Route path="villes" element={<AdminCities />} />
              <Route path="questionnaire" element={<AdminSurvey />} />
              <Route path="reseaux-sociaux" element={<AdminSocial />} />
              <Route path="revendications" element={<AdminClaims />} />
              <Route path="signalements" element={<AdminReports />} />
              <Route path="evenements" element={<AdminEvents />} />
              <Route path="evenements-a-valider" element={<AdminEventDrafts />} />
              <Route path="promotions" element={<AdminPromotions />} />
              <Route path="membres" element={<AdminMembers />} />
              <Route path="partenaires" element={<AdminPartners />} />
              <Route path="cadeaux" element={<AdminGifts />} />
              <Route path="categories" element={<AdminCategories />} />
              <Route path="page-pros" element={<AdminProsLanding />} />
              <Route path="fenetres" element={<AdminPopups />} />
              <Route path="tarifs" element={<AdminTarifs />} />
              <Route path="mon-compte" element={<AdminAccount />} />
              <Route path="parametres" element={<AdminSettings />} />
              <Route path="contenu-legal" element={<AdminLegal />} />

              {/* Anciennes adresses anglaises de l'administration (favoris de Kevin). */}
              <Route path="analytics" element={<LegacyRedirect to="/admin/statistiques" />} />
              <Route path="seo" element={<LegacyRedirect to="/admin/referencement" />} />
              <Route path="establishments" element={<LegacyRedirect to="/admin/etablissements" />} />
              <Route path="drafts" element={<LegacyRedirect to="/admin/fiches-auto" />} />
              <Route path="social" element={<LegacyRedirect to="/admin/reseaux-sociaux" />} />
              <Route path="claims" element={<LegacyRedirect to="/admin/revendications" />} />
              <Route path="events" element={<LegacyRedirect to="/admin/evenements" />} />
              <Route path="members" element={<LegacyRedirect to="/admin/membres" />} />
              <Route path="partners" element={<LegacyRedirect to="/admin/partenaires" />} />
              <Route path="gifts" element={<LegacyRedirect to="/admin/cadeaux" />} />
              <Route path="pros-landing" element={<LegacyRedirect to="/admin/page-pros" />} />
              <Route path="popups" element={<LegacyRedirect to="/admin/fenetres" />} />
              <Route path="account" element={<LegacyRedirect to="/admin/mon-compte" />} />
              <Route path="settings" element={<LegacyRedirect to="/admin/parametres" />} />
              <Route path="legal" element={<LegacyRedirect to="/admin/contenu-legal" />} />
            </Route>

            <Route path="/legal" element={<LegalLayout />}>
              <Route path="mentions" element={<LegalMentions />} />
              <Route path="cgu" element={<LegalCgu />} />
              <Route path="confidentialite" element={<LegalConfidentialite />} />
              <Route path="contact" element={<LegalContact />} />
              <Route path="charte" element={<LegalCharte />} />
              <Route path="conditions-pros" element={<LegalConditionsPros />} />
              <Route path="p/:slug" element={<LegalCustomPage />} />
            </Route>

            <Route path="/pros" element={<ProsLanding />} />
            <Route path="/pros/inscription" element={<Navigate to="/pros" replace />} />
            <Route path="/pros/connexion" element={<Navigate to="/pros" replace />} />
            <Route element={<PartnerLayout />}>
              <Route path="/pros/tableau-de-bord" element={<PartnerDashboard />} />
              <Route path="/pros/mon-etablissement" element={<PartnerEstablishment />} />
              <Route path="/pros/evenements" element={<PartnerEvents />} />
              <Route path="/pros/promotions" element={<PartnerPromotions />} />
              <Route path="/pros/avis" element={<PartnerReviews />} />
              <Route path="/pros/abonnement" element={<PartnerSubscription />} />
            </Route>
          </Routes>
          </Suspense>
          <PwaInstallPrompt />
          <ConsentBanner />
        </CategoriesProvider>
        </ThemeProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
