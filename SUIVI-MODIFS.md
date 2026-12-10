# Suivi des modifications — demandes Kevin (Pass Navigay)

Consolidé depuis les 3 emails de Kevin (notes initiales + modifs finales). Statuts : ⬜ À faire · 🟡 En cours · ✅ Fait · 🔵 À décider (Fred/Kevin) · ❓ Question/clarif.

_Dernière mise à jour : 2026-11-24._

## A. Mobile / PWA
| # | Demande | Statut |
|---|---------|--------|
| A1 | Icône + nom de l'app (logo au lieu de « PN ») à l'installation sur mobile (PWA) | ✅ icon.svg régénéré avec le logo embarqué (fond de marque) ; manifest déjà en place |
| A2 | Logo plus gros dans l'app | ✅ logo header agrandi (h-9 → h-12) |
| A14 | (02/12/2026) « Bon à savoir » dès la création de la fiche (inscription Pros) | ✅ Étape 2 de l'inscription : cases « Bon à savoir » (optionnelles), enregistrées avec la fiche (`RegisterStep2.tsx`, `ProsRegisterModal.tsx`, `BonASavoir` avec option fond sombre). Testé : typecheck, ESLint, build. Aucune migration. |
| A13 | (02/12/2026) Les photos de galerie envoyées à l'inscription Pros disparaissaient (fiche Velours d'Âme) | ✅ Cause : la galerie est réservée aux fiches Pro (migration 53), mais l'inscription la proposait alors que la fiche est gratuite ; la base refusait les photos et l'erreur n'était pas affichée. Choix A de Kévin : la galerie n'est plus proposée à l'inscription, un encadré explique qu'elle vient avec le Pass Pro (`RegisterStep3.tsx`, `ProsRegisterModal.tsx`). Testé : typecheck, ESLint, build. Aucune migration. |
| A12 | (02/12/2026) Lien de réservation sur la fiche (bouton « Réserver »), Instagram et Facebook | ✅ Migration 96 (3 colonnes, contrôle des liens par la base, vue `etablissements_publics` mise à jour). Espace pro → Mon établissement (rubrique Coordonnées) et Admin → Modifier. Fiche : bouton violet « Réserver » sous l'adresse, liens Instagram / Facebook à côté du site web, clics comptés dans les statistiques. Champs « site web » passés en texte libre (« www.site.fr » était bloqué par le navigateur). Testé : copie de test (9 vérifications des liens OK, phase 3 105 OK), navigateur automatique (bouton et liens affichés, lien piégé masqué), typecheck, ESLint, build. ⚠️ Production : migration 96. |
| A11 | (02/12/2026) Correctifs du test d'intrusion (accord de Kévin du 01/12) | ✅ Migration 95 : site web d'une fiche limité à http(s) (un lien « javascript: » était accepté, MOYEN), adresse IP fiable pour les limites (la première adresse de X-Forwarded-For pouvait être inventée), questionnaire public limité à 10 réponses par heure et par IP. Site : `src/lib/liens.ts`, contrôle du site web à l'inscription Pros, dans l'espace pro, le formulaire public et l'admin ; lien jamais affiché s'il n'est pas http(s). `stripe-webhook` : 200 « ignoré » si l'abonnement n'existe plus chez Stripe. Testé sur la copie de test : phases 6-7 (19 OK, 0 échec), phase 3 (105 OK, non-régression), typecheck, ESLint, build. ⚠️ Production : migration 95 + redéploiement de `stripe-webhook`. |
| A10 | (01/12/2026, test de la fiche Velours d'Âme) Galerie : les flèches ne permettaient pas de passer d'une photo à l'autre ; « Bon à savoir » impossible à corriger par le gérant ; « Itineraire » sans accent ; badge « Partenaire officiel » illisible sur le bandeau | ✅ Fiche (`EstablishmentDetail.tsx`) : flèches précédente/suivante, touches ← → et Échap, glissement du doigt, compteur « 2 / 5 » et légende. « Bon à savoir » (`establishments.amenities`) modifiable dans l'espace pro (Mon établissement) et dans l'admin (fenêtre Modifier), composant `BonASavoir`, liste `EQUIPEMENTS` (`importFiche.ts`). Accent corrigé, badge en violet plein. Testé : typecheck, ESLint, build, navigation de la galerie dans un navigateur automatique (données simulées). Aucune migration. Retour arrière : annuler la fusion. |
| A9 | (01/12/2026) Médiateur de la consommation | ✅ IDKL adhère à **CM2C** depuis le 01/12/2026 (3 ans, toutes les activités d'IDKL). Mention ajoutée par Kévin dans les CGU (article 11) et les mentions légales (Admin → Contenu légal). |
| A7 | (30/11/2026) CGU conformes aux règles générales du Code de la consommation : rappel avant renouvellement annuel, information de l'auteur d'un avis supprimé (avec motif), information du membre supprimé pour manquement | ✅ Migration 94, fonctions `rappel-renouvellement` (nouvelle, JWT désactivé) et `notifier-avis-supprime` (nouvelle), `admin-delete-account` (motif → e-mail), admin : motif à la suppression d'un avis. Testé sur la copie de test. ⚠️ Production : migration 94 + déploiement des 3 fonctions, puis nouvelles CGU (Admin → Contenu légal). Médiateur : CM2C (A9). |
| A6 | (30/11/2026) Avis anonymes sur les fiches Coquin 18+, signalement d'un avis par le gérant, décision de l'admin (garder, supprimer l'avis, supprimer le compte sans remboursement), message d'information aux membres | ✅ Migration 93 (vue `avis_publics`, table `reviews` fermée au public, `signalements_avis`, `signaler_avis`, `admin_signalements_avis`, `avis_du_membre`, purge 1 an), `report-alert` (avis), écrans : fiche, espace pro → Avis, Admin → Signalements → Avis signalés. Testé sur la copie de test. ⚠️ À appliquer en production : migration 93 + redéploiement de `report-alert`. Clause CGU à ajouter par Kévin. |
| A5 | (30/11/2026) Supprimer un membre depuis l'admin doit arrêter son abonnement Stripe | ✅ (décision Kévin : arrêt immédiat, sans remboursement automatique) `admin-delete-account` arrête d'abord les abonnements Premium du membre et Pro de ses établissements ; si Stripe échoue, rien n'est supprimé. Fonction rendue autonome (redéployable depuis le tableau de bord). Messages de confirmation mis à jour. ⚠️ Effectif seulement après redéploiement de la fonction dans Supabase. |
| A4 | (30/11/2026) Le compte test9 revient après suppression dans Admin → Membres | ✅ Cause : la poubelle du tableau effaçait seulement la ligne `profiles` ; le compte de connexion restait et `AuthContext` recréait la fiche à la reconnexion. Correctif : la poubelle appelle `admin-delete-account` comme le bouton de la fiche membre (`AdminMembers.tsx`). Testé : typecheck, ESLint, build. Reste à noter : `admin-delete-account` n'arrête pas un abonnement Stripe en cours (contrairement à `delete-account`). |
| A3 | (30/11/2026) L'appli met très longtemps à s'ouvrir sur téléphone (Android/Chrome), ordinateur OK | ✅ Cause : au démarrage, tout le site attendait `getSession()` (renouvellement de la session enregistrée, lent sur réseau mobile, sans issue en cas d'erreur). Correctif : pages publiques affichées tout de suite, pages membres avec un rond de chargement, `loading` libéré même en cas d'erreur (`AuthContext.tsx`, `AppLayout.tsx`). Testé : typecheck, ESLint, build, téléphone simulé avec session ancienne et serveur injoignable (avant : écran vide après 30 s ; après : annuaire affiché en moins de 2 s). Retour arrière : annuler le commit. |

## B. Accès & inscription
| # | Demande | Statut |
|---|---------|--------|
| B1 | Bloquer l'accès au site sans connexion : écran connexion / création de compte avant d'entrer dans l'app | ❌ NON RETENU (décision Fred 2026-06-20 : on garde « explorer sans compte ») |
| B2 | Inscription : proposer le choix Gratuit / Mensuel / Annuel | ✅ sélecteur Mensuel (6,69€) / Annuel (69€) à l'étape plan Premium, transmis au checkout Stripe |
| B3 | Créer un compte Pro ne doit PAS créer un membre automatiquement | ✅ profils marqués `account_type='pro'` à l'inscription pro → exclus de l'annuaire Membres (migration 34) |

## C. Tarifs & contenu Premium
| # | Demande | Statut |
|---|---------|--------|
| C1 | Prix Premium harmonisés : **mensuel 6,69 €/mois** (correction Fred), **annuel 69 €/an** (≈ 5,75 €/mois). Montant Stripe mensuel mis à 669 + front aligné. | ✅ |
| C2 | « support prioritaire » et « filtres avancés » = inventions Bolt → **supprimés** des listes d'avantages (décision Fred). | ✅ |

## D. Thème (clair/sombre)
| # | Demande | Statut |
|---|---------|--------|
| D1 | Mode clair : corriger les textes peu lisibles (contraste) | 🟡 Audit front fait : **ProfilePublic** (entièrement conçu sombre, texte blanc invisible en clair) → fond sombre autonome (lisible 2 thèmes) ; **PremiumBanner** (titre blanc + gris clair invisibles en clair) → theme-aware. Autres `text-white`/gris clairs = boutons colorés ou modales sombres autonomes (OK). Si Kevin a un autre endroit précis, me l'indiquer. |
| D2 | Proposer le choix sombre/clair aussi sur Admin et Pro | ✅ Admin déjà OK. Pro : palette passée en variables CSS clair/sombre (`.partner-scope`), classes dark-only rendues theme-aware, **bouton bascule** ajouté au header Pro. ⚠️ À QA visuellement en mode clair : quelques contrastes à peaufiner (textes gris très clairs, certains boutons colorés multi-lignes). |

## E. Carte / Explore
| # | Demande | Statut |
|---|---------|--------|
| E1 | Recherche par ville KO + carte ne s'affiche pas (Paris) ; afficher la ville même sans établissement | ✅ La recherche géocode désormais la ville (Edge Function OSM) et centre la carte même sans résultat ; ne vole plus vers des coords (0,0). |
| E2 | Popup aperçu établissement sur le pin + highlight/zoom du pin au survol de la liste | ✅ popup au clic (déjà là) + le pin correspondant se met en surbrillance et zoome quand on survole sa carte dans la liste. |
| E3 | Établissement créé (Paris 02) n'apparaît pas sur la carte | ✅ **Cause racine** : clé Google restreinte par référent → géocodage refusé → établissements créés à (0,0). Corrigé : géocodage déplacé côté serveur (Edge Function `geocode` OSM, déployée) + tunnel pro branché dessus + les 2 établissements existants (Paris, Montpellier) recoordonnés en base. |

## F. Événements
| # | Demande | Statut |
|---|---------|--------|
| F1 | Bandeau « à ne pas manquer » : roulement (loop) de tous les événements, 4–5 cases en affichage PC, 0 impact mobile | ✅ bandeau montre tous les événements à venir (featured d'abord), auto‑défilement en boucle sur PC (pause au survol), cartes plus larges sur PC. **Bug corrigé** : le clic menait vers `/event/` (404) → `/events/`. |
| F2 | Onglet Événements : filtres Ville + Date (arrivée / départ) | ✅ filtres Ville + plage de dates ajoutés (app) |

## G. Promotions
| # | Demande | Statut |
|---|---------|--------|
| G1 | Onglet Promotions : ajouter filtre Ville | ✅ |

## H. Membres
| # | Demande | Statut |
|---|---------|--------|
| H1 | Free user : flouter les données membres + message « réservé aux membres Premium » (comme les promos) | ✅ liste membres floutée + overlay « Réservé aux membres Premium » + bouton Passer Premium pour les non-Premium |
| H2 | Filtres recherche membres : par ville, par type (il/elle/iel…) | ✅ Filtre type/pronoms + filtre Ville (colonne `city` ajoutée aux profils + champ dans les réglages profil + vue publique mise à jour). |

## I. Fiche établissement
| # | Demande | Statut |
|---|---------|--------|
| I1 | Horaires en bas de page (sous photos / événements / promotions) | ✅ bloc horaires déplacé sous événements + promotions (avant les avis) |
| I2 | Bug avis : étoiles + note + bouclier | 🟡 Étoiles **fonctionnent** quand il y a des avis (22 avis en base, code+couleur OK) → le « pas d'étoiles » vient d'établissements SANS avis (ex. Paris 02 de Kevin). Bouclier **ajouté** à la carte de listing + calcul moyenne sécurité. ⚠️ `safety_rating` vide partout (personne n'a noté la sécurité) → bouclier ne s'affiche que quand des notes sécurité existent. À confirmer avec Kevin. |

## J. Page profil
| # | Demande | Statut |
|---|---------|--------|
| J1 | Optimiser la page profil (argument de vente clé) | 🔵 (cadrer ce qu'on veut) |

## K. Espace Pro (partenaire)
| # | Demande | Statut |
|---|---------|--------|
| K1 | Dashboard Pro : KPI « Promos utilisées » + nb d'utilisations des promotions | ✅ carte « Promos utilisées » (total des validations) ajoutée au dashboard Pro |
| K2 | Gestion des avis côté partenaire : voir et répondre aux avis | ✅ page « Avis » dans l'espace Pro (liste + réponse via RPC sécurisée `set_review_reply`) ; réponses affichées sur la fiche publique (migration 36) |
| K3 | Remplacer la photo principale / bandeau par un **placeholder** (garder la galerie). (décision Fred 2026-06-20) | ✅ fiche établissement affiche toujours le placeholder (bandeau perso retiré) |
| K4 | Ajouter un **toggle** style « Même adresse que mon établissement » (capture) — périmètre exact à reconfirmer avec Kevin | ❓ Fred : « un truc du genre » |

## L. Admin
| # | Demande | Statut |
|---|---------|--------|
| L1 | Tableau de bord : Membres inscrits / Premium / promos actives / promos utilisées ; Établissements inscrits / Premium / Événements à venir / taux de conversion | ✅ KPI « Promos utilisées » ajouté (les autres existaient) ; comptage membres exclut désormais les comptes Pro |
| L2 | Admin peut gérer lui-même les filtres & catégories de pros (sur l'app et l'admin) | ✅ Catégories rendues dynamiques : contexte `CategoriesContext` (config en base `app_settings.categories_config`, fallback code), écran **Admin → Catégories** pour renommer les catégories + ajouter/supprimer/renommer les sous-catégories (types). 12 fichiers migrés (filtres, formulaires, affichage). NB : les 6 clés top-level restent fixes (icônes/colonne DB) ; ajout de nouvelles catégories top-level = évolution future. |
| L3 | Paramètres admin / changer le mot de passe | ⚠️ Note : l'accès admin est désormais un vrai compte Supabase (`is_admin`), il n'y a plus de mot de passe `admin2025`. À expliquer à Kevin. |
| L4 | Offrir une période Pro depuis l'admin (Kevin dit ne pas l'avoir) | ✅ existe déjà : Admin → Établissements → ✏️ Modifier → bouton « Offrir une période Pro ». (à montrer à Kevin) |

## M. Filtre Ville transversal
| # | Demande | Statut |
|---|---------|--------|
| M1 | Filtre par Ville PARTOUT : événements, promos, membres — sur l'app ET l'admin | ✅ App : events, promos, membres. Admin : établissements, membres, événements, promotions (events/promos filtrés via la ville de l'établissement). |

## N. Légal
| # | Demande | Statut |
|---|---------|--------|
| N1 | « Made in Bolt » : à retirer complètement (décision Fred) | ✅ Aucun badge « Made in Bolt » dans le code (ni index.html ni src) — il n'apparaît que sur l'aperçu bolt.new, PAS sur le site Netlify. Dossier `.bolt` supprimé du repo. Rien à afficher en prod. |

## O. Contenus éditables / wording
| # | Demande | Statut |
|---|---------|--------|
| O1 | Rendre éditable le message « Aucun établissement trouvé… » | ✅ champ éditable dans Admin → Paramètres (`explore_empty_text`), lu par la page Explorer (fallback au texte par défaut) |

## P. Questions / réponses (pas du dev)
| # | Question de Kevin | Réponse |
|---|---------|--------|
| P1 | « API ? » | Probablement Google Maps API — déjà en place (carte + géocodage). À confirmer ce qu'il vise. |
| P2 | Où trouver les paramètres administrateur ? | Voir L3 (compte Supabase `is_admin`). |

## Q. Audit sécurité et corrections du 24/11/2026 (agent CTO, validé par Kévin)
| # | Point | Statut |
|---|---------|--------|
| Q1 | C1 — un utilisateur pouvait se donner les droits admin / Premium à la création de sa fiche | ✅ migration 64 (appliquée en base) |
| Q2 | C2 — orientation, identité, nom complet de tous les membres lisibles sans connexion | ✅ migration 65 puis 66/69 |
| Q3 | C3 — clé Resend dans l'historique GitHub | ✅ clés remplacées (fonctions + SMTP Auth) |
| Q4 | E1 — code piégé possible dans les pages SEO des lieux | ✅ #1 |
| Q5 | E2 — établissement créé directement en Pro | ✅ migration 64 |
| Q6 | E3 — « Supprimer mon compte » incomplet (Stripe continuait de prélever) | ✅ #2, fonction delete-account |
| Q7 | Suggestions d'adresse en panne (inscription pro bloquée) | ✅ #3, Base Adresse Nationale |
| Q8 | E5 / M1 — emails de bienvenue et notifications push abusables | ✅ #4 |
| Q9 | M4 — webhook Stripe inopérant (aucune destination + vérification synchrone impossible sous Deno) | ✅ #5, destination créée — premier paiement réel à vérifier |
| Q10 | E4 — bloquer et signaler un membre | ✅ #6, #7, migration 66 |
| Q11 | M5 / M6 / M7 — messages modifiables, limite des promos, cadeaux sans fin | ✅ #8, migration 67 |
| Q12 | M8 / M9 — dépendances, en-têtes de sécurité | ✅ #9 |
| Q13 | M2 / M3 — connexion Meta sans « state », proxy photos Google public | ✅ #10, migration 68 |
| Q14 | RGPD — consentement aux données sensibles, durées de conservation | ✅ #11, migration 69 |
| Q15 | Points faibles — bandeau statistiques, redirection après connexion, mots de passe 8 caractères | ✅ #12 |
| Q16 | Double authentification admin, relecture juridique, AIPD, comptes inactifs | ⬜ à faire |


## R. Évolutions demandées par Kévin (25-26/11/2026)

| # | Évolution | État |
|---|-----------|------|
| R1 | Visuels promo / événement affichés en entier (plus rognés) | ✅ #16 |
| R2 | Pastilles de regroupement de la carte en bleu turquoise | ✅ #17 |
| R3 | La ville et la liste suivent la carte (centre à moins de 15 km d'une ville) | ✅ #18 |
| R4 | Inscription progressive : plus de prix à l'arrivée, 3 fiches libres puis invitation, prix devant les fonctions Premium | ✅ #19, #20, #21 |
| R5 | Icône de catégorie sur la carte | ✅ #22 + #24 (fichier oublié, build Netlify en échec 25 min) |
| R6 | Menu admin rangé par rubriques | ✅ #23 |
| R7 | Événements à valider : collecte hebdomadaire (tâche planifiée Claude, Hérault), import, validation avant publication | migration 71 + demande en cours |

Leçon R5 : toujours `git add -A` et vérifier la construction depuis une copie propre de la branche avant d'ouvrir une demande.

### R8 — Liens légaux pour tous + « Gérer mes cookies » (27/11/2026)
- Nouveau `src/components/layout/LiensLegaux.tsx` : Mentions légales · CGU · Confidentialité · Contact · Gérer mes cookies.
- Affiché en bas des onglets (`AppLayout`), au bas de la liste des lieux (`Explore`, page à hauteur fixe), pas dans une conversation.
- Pages légales : bouton « Gérer mes cookies » dans le menu ; « Retour » ramène à la page précédente (avant : toujours vers /pros).
- Pourquoi : mentions légales facilement accessibles (LCEN) ; retrait du consentement aussi simple que l'accord (CNIL).
- Tests : typecheck, lint (0 erreur), build, captures mobile (Lieux, Promos, bandeau rouvert). Aucun coût, poids négligeable.
- Retour arrière : annuler le commit de cette PR.

### R9 — Résiliation Premium en ligne + plus de double abonnement (27/11/2026)
- Problème : « Gérer mon abonnement Premium » menait à la page Tarifs, qui proposait « Souscrire Premium » (2e paiement) et aucune résiliation. Obligation légale (art. L215-1-1 Code conso, depuis le 01/06/2023) non respectée.
- `src/lib/abonnementPremium.ts` : ouvre l'espace Stripe du membre (fonction existante `create-portal-session`, client Stripe retrouvé côté serveur). Premium offert (sans paiement) : message explicatif.
- Profil : bouton « Gérer ou résilier mon abonnement Premium » + date de fin d'accès. Tarifs : « Tu es déjà Premium » + bouton de gestion à la place de « Souscrire ». Fenêtre Premium : ouvre la gestion si déjà Premium.
- Serveur `create-premium-checkout` : refuse (409) si le client Stripe du membre a déjà un abonnement en cours. Version autonome à coller dans Supabase : `audit/autonomes/create-premium-checkout.ts`.
- Tests : fonction serveur avec faux Stripe (abonnement actif → refus ; résilié / aucun / sans client → paiement) ; écrans Premium et gratuit (captures, clic → espace Stripe ou paiement) ; typecheck, lint, build.
- Retour arrière : annuler le commit ; recoller l'ancienne version de la fonction (historique Git).

### R10 — Cases légales à l'inscription et au paiement, prix TTC (27/11/2026)
- `src/components/ui/CaseConsentement.tsx` + `src/lib/conditions.ts` (version des textes).
- Inscription membres (`Register`) et pros (`RegisterStep1`) : case obligatoire « J'ai 18 ans ou plus et j'accepte les Conditions d'utilisation et la Politique de confidentialité ». Preuve : `majeur_declare`, `cgu_acceptees_le`, `cgu_version` dans les métadonnées du compte (aucune migration).
- Paiement Premium (Tarifs, fenêtre Premium, tunnel d'inscription Premium) : case « Je demande à profiter du Premium tout de suite. Si je me rétracte dans les 14 jours, je paierai seulement la période déjà utilisée. » (art. L221-25 : un service ne permet pas de « renoncer » à la rétractation).
- Paiement Pro (`PartnerSubscription`) : case « J'accepte les Conditions de vente ».
- Fonctions `create-premium-checkout` / `create-pro-checkout` : accord enregistré dans les métadonnées de l'abonnement Stripe (`execution_immediate_demandee` / `cgv_acceptees`, version, date). Non bloquant côté serveur (pas de risque de casser les paiements pendant la mise à jour).
- Prix affichés « TTC » (confirmé par Kévin).
- Projet de conditions de vente fourni à part (relecture juridique), à coller à la fin des CGU.
- Tests : fonctions avec faux Stripe (métadonnées envoyées) ; tunnel d'inscription Premium (bouton bloqué tant que les cases ne sont pas cochées) ; formulaire Pros ; typecheck, lint, build.
- Retour arrière : annuler le commit ; recoller la version précédente des deux fonctions.

### R11 — « Renoncer au contrat ici » pour le Premium (27/11/2026)
- Obligation : art. L221-21 Code conso (depuis le 19/06/2026), fonction de rétractation en ligne pendant 14 jours, accusé de réception sur support durable.
- Migration `76_retractations.sql` : table `retractations` (preuve, montants, statut), RLS (membre : lecture de ses demandes ; admin : lecture + mise à jour ; écriture par la fonction seulement), purge à 5 ans (`pn-purge-retractations`). Retour arrière : `audit/correctifs/76_retour_arriere.sql`.
- Fonction `retractation-premium` (autonome, JWT activé) : `statut` (éligible ? jusqu'à quand ?) / `confirmer` (preuve enregistrée, abonnement Stripe arrêté immédiatement, Premium coupé, accusé au membre, alerte à l'équipe avec le montant au prorata — art. L221-25). Remboursement manuel dans Stripe.
- `src/components/ui/RetractationPremium.tsx` dans Profil → Paramètres, sous « Gérer ou résilier ».
- Tests : SQL local (droits, doublon refusé, purge) ; fonction avec faux Stripe / Resend (5 jours : 69 € payés, 0,95 € dus, 68,05 € à rembourser ; 20 jours : refus, rien arrêté) ; écran (bouton, fenêtre, confirmation) ; typecheck, lint, build.

### R12 — Police hébergée sur le site, images différées, cache long (27/11/2026)
- Police Inter : `public/fonts/` (fichier variable latin 48 Ko + latin-ext chargé seulement si besoin, licence OFL jointe), `@font-face` dans `src/index.css`, préchargement dans `index.html`. Supprime les DEUX appels à Google Fonts (index.html + @import CSS bloquant) : l'IP des visiteurs ne part plus chez Google, et les gras (700-900) sont de vrais gras.
- Images : `loading="lazy" decoding="async"` sur 42 images de listes et de bas de page. Restent immédiates : logo, bandeaux et visuels principaux en haut de page, aperçus de téléversement, bandeau d'événements.
- `netlify.toml` : cache d'un an pour `/assets/*` (noms à empreinte) et `/fonts/*`.
- Tests : police chargée (Inter 100-900, 0 appel Google), rendu vérifié, typecheck, lint, build, netlify.toml valide.
- Retour arrière : annuler le commit.

### R13 — Premier chargement allégé, page Membres, favoris privés, contrôle GitHub (27/11/2026)
- Chargement : 14 pages courantes (Agenda, Promos, Membres, fiches, inscription, connexion…) sorties du premier téléchargement et préchargées en arrière-plan une fois la page affichée (`src/lib/prechargement.ts`, désactivé si économiseur de données). Questionnaire Premium chargé à l'ouverture. Premier téléchargement : 167 → 133 Ko compressés (−21 %). `lazyAvecRelance` accepte des composants avec propriétés.
- Membres : 30 profils par page + « Voir plus », recherche/filtres faits par la base, recherche nettoyée ; visiteur et gratuit : seulement le total (plus aucun profil téléchargé, et plus de liste des villes/pronoms dans les filtres).
- SÉCURITÉ — migration `77_favoris_prives.sql` : la règle « Anonymous users can view favorites count » (13/04/2026) permettait à tout visiteur de lire qui a mis quel lieu en favori. Supprimée. Fonction `member_favorites_counts` (nombres seulement). Retour arrière : `audit/correctifs/77_retour_arriere.sql` (recrée la faille).
- `.github/workflows/verification.yml` : typecheck, ESLint (erreurs), build sur chaque pull request et sur main.
- Tests : SQL local (visiteur 8 → 0 favori lisible, comptage refusé au visiteur, nombres corrects pour un membre) ; page Membres simulée (30 → 47 avec « Voir plus », recherche « Sète » → 16, visiteur : total seul) ; typecheck, lint --quiet, build.

### R14 — Comptes inactifs (3 ans), prix Stripe fixes, recherche robuste (27/11/2026)
- Migration `78_comptes_inactifs.sql` + fonction `comptes-inactifs` (JWT désactivé, appel nocturne pg_cron 4 h 10 UTC avec secret Vault) : e-mail 30 jours avant, suppression après 3 ans sans visite. Exclus : admins, Premium en cours, propriétaires Pro, abonnement Stripe actif. Fiches conservées sans propriétaire. Bilan anonyme à l'équipe. Repère privé de visite (`activite_comptes`, `pn_marquer_visite`, appelé par `AuthContext`).
- `create-premium-checkout` / `create-pro-checkout` : prix mensuel repéré par `lookup_key` (plus de recherche par nom ni de doublons), montant de chaque prix vérifié avant paiement (6,69 / 69 / 69 / 690 € TTC) ; refus 503 si incohérent.
- Recherche : `src/lib/recherche.ts` — valeurs entre guillemets (règle PostgREST pour virgules, points, parenthèses) sur Lieux et Membres. Conversation : identifiant de l'adresse vérifié avant usage.
- Tests : SQL local (8 comptes fictifs : prévenus, protégés, supprimables, retour qui annule ; droits) ; fonction de nuit avec faux Supabase/Resend (secret refusé/accepté, avertissement, suppression, bilan) ; prix avec faux Stripe (première fois → clé posée, ensuite → clé, annuel correct, annuel faux → refus) ; requête de recherche générée vérifiée ; typecheck, lint, build.
- Retour arrière : `audit/correctifs/78_retour_arriere.sql` ; recoller les versions précédentes des fonctions.

### R15 — Code sans avertissement ESLint (27/11/2026)
- 32 avertissements → 0. Aucun changement visible.
- Corrigés (22) : fonctions de chargement passées en `useCallback` avec leurs vraies dépendances (15 pages, dont 8 de l'admin) et effets placés après elles ; `isNew` ajouté (3 fenêtres d'édition admin) ; `catLabel` stable (Admin → Référencement) ; questionnaire Premium ; `fetchProfile` / `refreshProfile` stables dans `AuthContext` ; carte : gestionnaire de clic lu via une référence (version toujours à jour sans recréer les repères).
- Choix volontaires documentés dans le code (7) : rechargements de l'annuaire liés à l'intention et non au cadrage (optimisation du 26/11), retour de paiement lu une fois, sélection sur la carte, clés texte de la carte, vérification unique de l'espace pro (« navigate » change à chaque page).
- `eslint.config.js` : crochets `useAuth`, `useTheme`, `useCategories` autorisés à côté de leur fournisseur (motif standard).
- Contrôle GitHub : désormais tout nouvel avertissement se voit (0 au départ).
- Tests : 22 pages parcourues (membre Premium + administrateur) — aucune requête en boucle, aucune erreur JS ; recherche Admin → Établissements comparée à la version en ligne : identique ; typecheck, lint, build.

### R16 — Pied de page sur ordinateur (27/11/2026)
- `PiedDePageOrdinateur` (dans `LiensLegaux.tsx`) : bande fine pleine largeur sur écran ≥ 1024 px, « © année Pass Navigay » à gauche, liens légaux + « Gérer mes cookies » à droite.
- Page Lieux : placé dans la bande libre sous la carte et la liste (hauteur ajustée : rien ne défile). Autres pages : en bas de page. Téléphone : inchangé (ligne de liens en bas des listes).
- Tests : rendu ordinateur thème sombre et clair, pied de page collé au bas de l'écran sur Lieux sans défilement ; téléphone : pied de page ordinateur masqué, ligne de liens conservée ; typecheck, lint, build.

### R17 — Refonte des catégories (27/11/2026)
- 10 catégories (6 renommées + Communauté & santé, Pros safe, Sport & plein air, Coquin 18+), sous-catégories claires et accentuées. Clés inchangées (adresses, icônes, référencement).
- Migration `79_categories_lgbt.sql` : nouvelle liste dans `categories_config` (ancienne gardée dans `categories_config_avant_79`), reclassement des fiches et brouillons par table de correspondance (sex-shops → Coquin 18+, bars à vins → Sortir…), sauvegarde `categories_avant_79`, liste de contrôle finale (fiches à reclasser, saunas à vérifier). Retour arrière : `audit/correctifs/79_retour_arriere.sql`.
- Appli : `constants.ts` (secours), `types.ts`, icônes carte (cœur, ciseaux, haltère, flamme). Filtres téléphone : noms longs abrégés, « Tous types ».
- Fiches automatiques (`_shared/fiches.ts` → city-worker, fiches-search/enrich/publish/reviews) : nouvelles listes ; mêmes requêtes Google qu'avant + 2 pour Communauté ; « sex-shop » → Coquin 18+.
- Référencement (`seo.ts`) : libellés des 4 nouvelles catégories ; « Saunas gays » passe de Bien-être à Coquin 18+.
- Tests : migration sur base locale (11 fiches fictives avec/sans accents, nom inconnu signalé, sauna signalé, brouillons, 10 catégories) + retour arrière ; menus Catégorie et Type sur téléphone ; typecheck, lint, build.

### R18 — Une couleur par catégorie (27/11/2026)
- `pictosCategories.ts` : `COULEURS_CATEGORIES` + `couleurCategorie()` (bleu, orange, violet PassNavigay pour Sortir, rose, vert d'eau, ocre, rouge, ardoise, vert pomme, noir pour Coquin 18+). Turquoise (groupes) et doré (sponsors) évités. Catégorie inconnue : violet.
- Carte (pastilles et repère mis en avant) et liste (petite pastille devant la catégorie, liseré pour rester visible en mode sombre).
- Tests : liste avec 10 fiches de test (10 couleurs vérifiées), typecheck, lint, build. Pastilles de la carte non vues ici (pas de clé Google Maps en test) : même fonction de couleur que la liste.

### R19 — Boutons de la carte réduits sur téléphone (27/11/2026)
- `MapView.tsx` : sur écran < 1024 px, boutons Google à 28 px (au lieu de 40), sans Plan/Satellite, Street View ni boutons de zoom (pincement) ; plein écran conservé. Ordinateur inchangé.
- Tests : typecheck (options reconnues par la bibliothèque), lint, build. Rendu non visible en test (pas de clé Google Maps) : à vérifier sur téléphone après fusion.

### R20 — Admin : supprimer ou réinitialiser les avis d'une fiche (27/11/2026)
- Admin → Établissements → ✏️ : nouvelle section « Avis » (auteur, notes, date, commentaire). Corbeille sur chaque avis + bouton « Réinitialiser les avis » (il faut taper EFFACER). Fenêtre de confirmation dans les deux cas.
- Migration `80_admin_avis.sql` : fonctions `admin_supprimer_avis(id)` et `admin_reinitialiser_avis(fiche)` réservées aux admins (double authentification, refus strict si le contrôle ne répond pas). Chaque avis est d'abord copié dans `avis_supprimes` (lisible par les admins seulement, purgé après 1 an par la tâche `pn-purge-avis-supprimes`, 3 h 50 UTC). Retour arrière (et remise en ligne d'avis) : `audit/correctifs/80_retour_arriere.sql`.
- Composant `src/components/admin/AdminReviewsSection.tsx`, branché dans `EstablishmentEditSidebar.tsx`.
- Tests : migration sur base locale (non-admin refusé, suppression d'un avis, réinitialisation, copies gardées avec le motif) ; écran admin sur serveur simulé (liste, suppression d'un avis, bouton bloqué tant qu'EFFACER n'est pas tapé, réinitialisation, aucun message d'erreur) ; typecheck, lint.

### R21 — Réseaux sociaux : validation avant publication (28/11/2026)
- Connexion Meta refaite sur l'app de Kévin (« PassNavigay Publication », configuration Facebook Login for Business) : `VITE_META_APP_ID`, `VITE_META_CONFIG_ID` (Netlify), `META_APP_ID`, `META_APP_SECRET` (Supabase). L'ancien identifiant pointait vers l'app de l'ancien prestataire. Connecté : page Pass'NaviGay + Instagram @camilledupass.
- `social-daily` réécrite en fonction **autonome** avec trois actions : `preparer` (défaut, bouton ou tâche du matin → brouillon, rien n'est publié), `publier` (admin + double authentification, texte relu/modifié, réservation du brouillon pour éviter deux publications), `annuler`. La tâche planifiée (secret `SOCIAL_CRON_SECRET`) ne peut que préparer.
- Fiches Coquin 18+ (catégorie `adulte`) jamais proposées, ni leurs événements. Légendes au tutoiement (comme l'appli).
- Admin → Réseaux sociaux : bloc « À valider » (visuel, texte modifiable 2 000 caractères max, « Publier » avec confirmation, « Ne pas publier »), puis historique. Nouveaux statuts : `brouillon`, `publication`, `annule`.
- Tests : fonction sur serveurs simulés (préparation, événement 18+ écarté, publication avec texte modifié vers Facebook + Instagram, double publication refusée, annulation, texte vide refusé, non-admin et tâche planifiée refusés pour publier) ; écran admin (préparer, modifier, confirmer, publier) ; typecheck, lint.

### R22 — Réseaux sociaux : consignes pour l'IA (28/11/2026)
- Champ « Consignes pour l'IA » (500 caractères max) utilisé au prochain « Préparer le post du jour ».
- Sur chaque brouillon : champ de consignes + bouton « Régénérer le texte » (action `regenerer` de `social-daily`, admin seulement, brouillon uniquement).
- Les consignes sont transmises à l'IA comme « consignes de l'admin » ; elle ne doit ni inventer de faits ni retirer #PassNavigay. La tâche planifiée ne peut pas en donner.
- Tests : fonction sur serveurs simulés (consignes bien transmises à l'IA, régénération, refus pour non-admin et tâche planifiée) ; écran ordinateur et téléphone ; typecheck, lint.

### R23 — Statistiques : les visites de l'équipe ne sont plus comptées (28/11/2026)
- Dès qu'un compte admin se connecte sur un appareil, cet appareil n'envoie plus aucune mesure d'audience, y compris sur le site public et après déconnexion (repère `pn_ne_pas_compter` dans le navigateur).
- Les mesures attendent de savoir si la personne connectée est admin (4 s au plus) : même la toute première visite d'un admin n'est pas comptée.
- Admin → Statistiques : ligne « Vos visites sur cet appareil ne sont pas comptées · Les compter à nouveau » (choix gardé).
- Les statistiques déjà enregistrées ne sont pas modifiées. Aucune migration, aucune fonction à redéployer.
- Tests (serveur simulé) : visiteur compté, membre gratuit compté, admin non compté dès la première page, même appareil après déconnexion non compté, bascule « compter à nouveau » gardée après rechargement ; typecheck, lint.

### R24 — Lien automatique avec HubSpot (28/11/2026)
- Décisions de Kévin : seulement les **payants** (Premium et Pro), e-mails marketing autorisés avec désinscription (clients, offres similaires), pas de montants ni de transactions dans HubSpot.
- Migration `81_hubspot.sql` : file `hubspot_sync` alimentée par des déclencheurs sur `profiles` (Premium : statut, fin, formule, client Stripe) et `establishments` (Pro : statut, fin, formule, abonnement Stripe) ; les périodes offertes seules ne partent pas. Suppression d'un compte déjà envoyé → demande d'effacement HubSpot (RGPD). `admin_hubspot_rattrapage()` (admin). Tâche `pn-hubspot` toutes les 10 min, seulement s'il y a quelque chose à envoyer (secret Vault `pn_hubspot`). Retour arrière : `audit/correctifs/81_retour_arriere.sql`.
- Fonction `hubspot-sync` (autonome, JWT désactivé, secret `HUBSPOT_TOKEN`) : crée le groupe et les champs « PassNavigay – … » au besoin, contact par e-mail (sans doublon), entreprise par identifiant de fiche, lien gérant ↔ entreprise, statut Actif / Ancien client, formule, date de fin, base marketing. Valeurs vides jamais envoyées. 10 essais au plus, erreur gardée.
- Admin → Paramètres : carte HubSpot (envoyés / en attente / en erreur, dernière erreur, « Envoyer tous les payants actuels », « Envoyer les mises à jour maintenant »).
- Information sous les cases de paiement Premium (« tu ») et Pro (« vous ») : bons plans / actualités par e-mail, désinscription en un clic.
- Jamais envoyé : orientation, identité de genre, questionnaire, messages, montants.
- Tests : migration sur base locale (payant en file, période offerte ignorée, résiliation remise en file, changement sans rapport ignoré, rattrapage réservé aux admins, effacement à la suppression d'un compte payant seulement, tâche créée) ; fonction avec HubSpot simulé (contact, entreprise, lien, effacement, accès refusé sans secret, panne HubSpot notée et réessayée, jeton manquant) ; écrans admin et tarifs ; typecheck, lint.

### R25 — Charte Safe Place et Conditions de participation signées par les établissements (29/11/2026)
- Documents fournis par Kévin (« PassNavigay en une page » et « Charte Safe Place ») repris fidèlement dans `src/components/pros/DocumentsPros.tsx` (versions `charte-2026-11-29`, `conditions-2026-11-29`). Trous comblés avec Kévin : préavis annuel 30 jours, contact kevin.lion@passnavigay.com. Numéro de téléphone de Kévin volontairement non publié sur le site.
- Pages publiques `/legal/charte` et `/legal/conditions-pros` (onglets des pages légales + pied de page de la page Pros).
- Inscription par la page Pros : 4e étape « Engagements » (les deux textes dépliables, nom et fonction du signataire pré-remplis, deux cases) ; signature enregistrée juste après la création de la fiche.
- Espace partenaire : bandeau « Signez la Charte Safe Place » tant que la fiche n'est pas engagée (revendications, fiches créées par l'admin, anciens pros).
- Migration `82_charte_signatures.sql` : table de preuves `signatures_pros` (qui, fiche, date, version exacte, e-mail du compte, navigateur ; lecture gérant + admins), colonne `establishments.charte_signee_le` protégée (seule `signer_documents_pro()` ou un admin peut la remplir ; un admin peut la vider pour retirer l'engagement). Retour arrière : `audit/correctifs/82_retour_arriere.sql`.
- Badge public « Engagé par la charte Safe Place » sur la fiche (lien vers la charte, mention « engagement volontaire, pas un label officiel »).
- Case avant paiement Pro : « Conditions de participation (dont les règles de résiliation du Pass Pro mensuel et annuel) et Conditions de vente ».
- Admin → Partenaires : colonne « Charte » (signée le … / non signée).
- ⚠️ Toute modification du texte = nouvelle version dans `DocumentsPros.tsx` ET dans la liste acceptée par `signer_documents_pro()`.
- Tests : migration sur base locale (badge impossible à se donner soi-même à la création ou en modification, signature sans nom ou version périmée refusée, preuves enregistrées, autre compte refusé et sans accès aux preuves, retrait par admin seulement, pas de doublon) ; écrans (pages publiques ordinateur et téléphone, inscription complète jusqu'à l'écran du code, bouton bloqué tant que tout n'est pas rempli, bandeau et signature dans l'espace partenaire, badge sur la fiche) ; typecheck, lint, build.

### R26 — Parcours d'inscription Pro : plus court, sans doublons, conforme et orienté vente (29/11/2026)
- **Anti-doublons** (étape 2) : dès que le nom est tapé (et la ville connue), recherche des fiches au nom proche (3 max). Fiche sans gérant → « C'est le mien » → `/revendiquer/:id` ; fiche déjà gérée → « Écrivez-nous » ; « Non, c'est un autre établissement » masque l'encadré.
- **Intention d'achat** : « Démarrer avec le Pro » (carte de prix) mémorise la formule ; après l'inscription, arrivée directe sur `/pros/abonnement?formule=mensuel|annuel` avec la formule présélectionnée.
- **Textes alignés sur les Conditions signées** : Free Pass = fiche + bannière, avis + droit de réponse, badge charte ; Pass Pro = galerie, événements, promotions, visibilité, support. Bannière retirée des avantages Pro (page Abonnement et page Tarifs). Bandeau final : « Pass Pro mensuel sans engagement » (l'annuel engage 12 mois). Si la page Pros a été enregistrée dans l'admin : script `audit/83_textes_page_pros.sql` (ne touche que ces listes et cette phrase).
- **Formulaires allégés** (~20 → ~13 champs) : description et téléphone personnel facultatifs, plus de confirmation du mot de passe (l'œil suffit), bouton « Passer cette étape » sur les photos.
- Tests (serveur simulé) : parcours complet jusqu'au code e-mail puis connexion, signature de la charte enregistrée après le code, arrivée sur l'abonnement en formule mensuelle présélectionnée ; anti-doublons (encadré, « C'est le mien » → revendication, « autre » masque) ; script SQL sur base locale (titres personnalisés conservés) ; typecheck, lint, build.

### R27 — Inscription Pro : la fiche existante est reconnue automatiquement (29/11/2026)
- Migration `84_fiches_existantes.sql` : fonction `chercher_fiches_existantes()` (appelable sans compte, ne renvoie que nom, ville, adresse, « déjà gérée » oui/non, raison ; 3 max). Critères : domaine de l'e-mail pro = site de la fiche (messageries grand public ignorées), 9 derniers chiffres d'un téléphone (perso ou établissement), fiche à moins de ~40 m de l'adresse choisie, nom proche (+ ville). Pas de retour arrière nécessaire (fonction seule ; pour l'enlever : `DROP FUNCTION public.chercher_fiches_existantes(text,text[],text,text,double precision,double precision);`).
- Étape 2 : la recherche part dès l'arrivée (avec l'e-mail et le téléphone de l'étape 1), puis se met à jour avec le nom, le téléphone, l'adresse. Si le site ou le téléphone correspond : « Nous avons trouvé votre établissement dans l'annuaire », avec la raison (même site que votre e-mail, même téléphone, même adresse, nom proche). Sans la migration, repli sur la recherche par nom.
- Tests : fonction sur base locale (site trouvé et domaine voisin ignoré, gmail ignoré, téléphone au format +33, adresse avec voisin déjà géré, nom + ville, pas de doublon, caractères spéciaux) ; écran (ordinateur, téléphone, cas gmail sans faux positif) ; typecheck, lint, build.

### R28 — Texte « fiche créée automatiquement » (29/11/2026)
- Encadré de l'étape 2 et page de revendication : la fiche a été créée automatiquement par Pass Navigay à partir d'informations publiques ; en la reprenant, le gérant pourra la modifier et la personnaliser (textes, photos, horaires…) pour les membres. Choix explicite : « C'est le mien » ou « Non, ce n'est pas mon établissement ».

### R29 — Audit externe, lot 1 : discrétion des membres et des données internes (29/11/2026)
Suite au rapport « Rapport_Audit_Complet_Pass_Navigay » (constats A01, A02, A03, A05, A06). Migration `85_discretion_membres.sql`, retour arrière `85_retour_arriere.sql` (fourni à part).
- **A01** — un visiteur non connecté ne peut plus lire aucun profil (`public_profiles` réservée aux comptes connectés). Décision de Kévin : il est invité à créer son compte. Sur une fiche, les avis restent lisibles mais l'auteur s'affiche « Membre Pass Navigay » avec un lien « Crée ton compte ». Nombre de membres (page Membres, page /pros) : fonction `nombre_membres()` (un nombre, rien d'autre). Pseudo libre à l'inscription : `pseudo_disponible()` (oui / non).
- **A02** — les identifiants Stripe, l'e-mail et la date de prospection des fiches ne sont plus lisibles depuis le site (droits par colonne). Le site lit la vue `etablissements_publics` (toutes les autres colonnes). ⚠ Une nouvelle colonne ajoutée à `establishments` doit être autorisée : relancer le bloc 2 de la migration 85. Le bouton « Gérer mon abonnement » ne vérifie plus l'identifiant Stripe dans le navigateur : c'est le serveur qui répond.
- **A03** — un membre ne peut plus se donner le badge « vérifié » (`protect_profile_privileges`).
- **A05** — la date et la version du consentement aux données sensibles ne s'écrivent que par `give_sensitive_consent` / `withdraw_sensitive_consent` (déclencheur `trg_proteger_preuve_consentement`) ; version acceptée seulement au format `v1-2026-11`.
- **A06** — `is_blocked_between` ne répond qu'à l'un des deux comptes concernés (plus moyen de sonder qui a bloqué qui) ; plus appelable sans compte.
- Tests : 29 cas sur base locale (visiteur, membre tiers, membre qui bloque et propriétaire, admin, service), migration relancée deux fois sans erreur ; écrans visiteur / membre / admin sur copie locale (fiche, membres, /pros, carte, favoris, admin établissements) sans erreur ; typecheck, lint, build.

### R30 — Audit externe, lot 2 : effacements et fiabilité (29/11/2026)
Constats A12, A14, A15, A16, A17. Migration `86_effacements_charte.sql`, retour arrière `86_retour_arriere.sql` (fourni à part). Fonctions à redéployer : `hubspot-sync`, `report-alert`, `claim-approve`, `delete-account`, `comptes-inactifs`.
- **A12** — HubSpot : toute personne envoyée (membre ou gérant) est notée dans `hubspot_contacts` ; la suppression de son compte demande l'effacement HubSpot même si sa fiche a été détachée avant (c'est ce que fait la suppression de compte).
- **A14** — alerte de signalement : réservation en une seule opération (pas de double e-mail), 3 essais, et en cas d'échec le signalement redevient « non alerté » ; le navigateur réessaie à 10 s puis 60 s.
- **A15** — Charte : badge retiré quand la fiche change de gérant ou n'en a plus (fiches concernées nettoyées par la migration) ; chaque gérant peut signer en son nom (une signature par fiche, version et gérant).
- **A16** — e-mail « votre page est validée » : nom de la fiche neutralisé (pas de code HTML possible) ; `claim-approve` rendue autonome.
- **A17** — suppression de compte (volontaire ou inactivité) : fichiers lus page par page (plus de limite à 1 000), sous-dossiers traités après lecture, 3 essais par lot, fichiers restants signalés dans les journaux.
- Tests : migration et retour arrière sur base locale (signatures de deux gérants successifs, badge, effacement d'un gérant détaché) ; fonction HubSpot avec faux HubSpot ; suppression de fichiers sur faux stockage (2 503 fichiers, dossiers intercalés, panne) ; vérification des types des 5 fonctions ; typecheck, lint, build.

### R31 — Économie de crédits Netlify (29/11/2026)
- Constat (tableau Netlify, période du 25/11 au 24/12) : 1 116 crédits sur 3 000 consommés en 5 jours, dont 1 110 pour 74 mises en ligne (15 crédits chacune). Recharge automatique désactivée : pas de surfacturation possible, mais site mis en pause si les crédits tombent à zéro.
- `netlify.toml` : règle `ignore` — pas de reconstruction quand seuls `supabase/`, des fichiers `.md` ou `.github/` changent. Construit normalement si la comparaison est impossible ou en cas de redéploiement de la même version.
- Tests : commande rejouée sur l'historique (fusions des lots 1 et 2 → construites ; modification de documents + migration seulement → ignorée ; référence absente ou identique → construite).

### R32 — Audit externe, lot 3 : paiements (29/11/2026)
Constats A07, A08, A09. Migration `87_acceptations_paiement.sql`. Fonctions à redéployer : `create-premium-checkout`, `create-pro-checkout`, `create-portal-session`, `stripe-webhook` (garder « Verify JWT » désactivé), `hubspot-sync`.
- **A08** — la case obligatoire (Premium : « je demande à profiter du Premium tout de suite » ; Pro : Conditions de participation et de vente) est vérifiée par le serveur : sans elle, pas de paiement. Preuve gardée dans `acceptations_paiement` (membre, heure du serveur, texte exact, version, fiche, session Stripe), 5 ans (tâche `pn-purge-acceptations`, 3 h 55 UTC). Si la preuve ne peut pas être écrite, le paiement n'est pas ouvert.
- **A07** — un seul client Stripe par membre et par établissement, créé une fois (clé d'unicité Stripe) et réutilisé ; refus si un abonnement est déjà en cours (Pro : vérifié aussi sur la fiche) ; paiements laissés ouverts dans un autre onglet fermés avant d'en ouvrir un nouveau. Webhook : l'arrêt d'un abonnement ne coupe pas l'accès si un autre abonnement du même client est encore en cours ; doublon signalé dans les journaux (« DOUBLON »).
- **A09** — adresse de retour de l'espace de facturation limitée aux pages de passnavigay.com.
- `hubspot-sync` : « a déjà payé » = formule enregistrée par Stripe (le client Stripe existe désormais dès l'ouverture du paiement).
- `create-premium-checkout` et `create-portal-session` rendues autonomes.
- Tests : faux Stripe et fausse base (case absente ou mal formée refusée, client réutilisé, 2e onglet ferme le 1er paiement, déjà abonné, preuve impossible → refus, prix modifié → refus, fiche d'un autre → refus, 8 adresses de retour piégées) ; webhook (ancien abonnement arrêté avec un nouveau actif → accès gardé) ; migration relancée deux fois ; droits (membre voit seulement ses accords, écriture directe refusée).
- Retour arrière : redéployer les versions précédentes des fonctions (historique GitHub), puis éventuellement `DROP TABLE public.acceptations_paiement;`.

### R33 — Audit externe, lot 4 : vie privée sur l'appareil (29/11/2026)
Constats A10, A11. Migration `88_notifications_discretes.sql`. Fonctions à redéployer : `send-message-push`, `fiches-photo`.
- **A10** — notification de message neutre par défaut (« Pass Navigay — Tu as reçu un nouveau message. », ni nom ni texte, car visible sur l'écran verrouillé). Nouveau réglage dans le profil : « Montrer l'expéditeur et le début du message » (`profiles.notify_apercu`, non par défaut), avec un avertissement. `notify_messages` n'est plus « oui » par défaut ; remis à « non » pour les comptes sans appareil abonné (le réglage affiché correspond enfin à la réalité).
- **A11** — photos du proxy Google admin : plus aucun jeton dans l'adresse. Les images sont demandées avec l'en-tête Authorization puis affichées depuis la mémoire du navigateur (`src/lib/fichesPhoto.tsx`, composant `ImageAdmin`). `fiches-photo` n'accepte plus `?token=`.
- Tests : migration relancée deux fois sur base locale ; page Admin → Fiches auto sur copie locale (image reçue avec l'en-tête, adresse sans jeton) ; réglage d'aperçu dans le profil ; typecheck, lint, build.

### R34 — Audit externe, lot 5 : galeries Premium privées (29/11/2026)
Constat A04. Migration `89_galeries_privees.sql`, retour arrière `89_retour_arriere.sql`. Fonctions à redéployer : `delete-account`, `comptes-inactifs`.
- Nouveau dossier de stockage **privé** `galeries` (5 Mo par photo, JPEG/PNG/WebP). Ajout : membre Premium, dans son dossier. Lecture (adresses temporaires d'une heure) : le membre, les Premium non bloqués, les admins — même règle que `public_profiles`.
- `profiles.gallery_urls` contient désormais des chemins (`<id>/<fichier>`) ; affichage via `useGalerie()` (`src/lib/galerie.ts`). Toute autre adresse (externe) est ignorée.
- Anciennes photos (dossier public `avatars`) : déplacées automatiquement dans `galeries` à la prochaine visite du membre sur son profil, puis supprimées du dossier public. La vérification de la migration affiche combien il en reste.
- Suppression de compte (volontaire ou inactivité) : le dossier `galeries` du membre est aussi vidé.
- Tests : règles de stockage sur base locale (visiteur, gratuit, Premium, Premium bloqué, admin ; ajout dans le dossier d'un autre refusé) ; migration relancée deux fois ; écrans sur copie locale (profil d'un autre membre : 2 photos en adresses temporaires, adresse externe ignorée ; déplacement d'une ancienne photo) ; typecheck, lint, build.

### R35 — Audit externe, lot 6 : protection contre les abus et conservation (29/11/2026)
Constats A13, A18, A19, A20 + politique de sécurité du contenu (CSP) en mode « rapport seulement ». Migration `90_anti_abus_conservation.sql`, retour arrière `90_retour_arriere.sql`. Fonctions à redéployer : `geocode`, `track`.
- **Limites de débit** (`limites_debit` + `pn_limite`, adresse IP jamais stockée en clair, compteurs effacés après 24 h) :
  - recherche d'adresses (`geocode`) : 120 par IP / 10 min ; Google (payant) : 20 par IP / 10 min et 300 par jour pour tout le site ; Nominatim : 1 par seconde ; réponses récentes gardées en mémoire 24 h ;
  - statistiques (`track`) : 300 événements par IP et 150 par session / 10 min ; requête ≤ 8 Ko, détails ≤ 2 Ko ; lien avec un compte seulement s'il correspond au compte réellement connecté (jeton vérifié ; `src/lib/analytics.ts` envoie le jeton quand le membre a accepté les statistiques) ;
  - recherche de fiches existantes (`chercher_fiches_existantes`) : 30 par IP / 10 min.
- **Conservation** : `docs/CONSERVATION-DONNEES.md` (finalité, base légale proposée, durée, mécanisme de chaque donnée). Signatures de la Charte gardées 5 ans après la suppression de la fiche (avant : effacées avec la fiche), avec le nom de la fiche ; effacements HubSpot terminés supprimés après 30 jours ; tâche `pn-purge-conservation` (3 h 58 UTC).
- **CSP** : `Content-Security-Policy-Report-Only` complète dans `netlify.toml` (ne bloque rien ; à vérifier dans la console avant de la rendre active).
- `track` rendue autonome.
- Tests : base locale (31e recherche d'une même IP sans résultat, autre IP servie, compteurs et fonction inaccessibles aux visiteurs, IP non stockée en clair, signature gardée après suppression de la fiche, purges) ; `track` avec faux services (compte d'un autre refusé, compte connecté accepté, 10 Ko refusé, détails trop gros vidés, rafale bloquée) ; migration et retour arrière relancés ; typecheck, lint, build.

### R36 — Optimisations du rapport d'audit : surveillance et contrôles automatiques (29/11/2026)
Rapport d'audit, sections 7 (CI/CD) et 9 (observabilité). Migration `91_sante_technique.sql`. Fonction à redéployer : `stripe-webhook` (garder « Verify JWT » désactivé).
- **Admin → Santé technique** (`src/pages/admin/AdminSante.tsx`, fonction `admin_sante()` réservée aux admins) : tâches planifiées (dernière exécution, échecs sur 7 jours), appels de fonctions faits par les tâches (erreurs sur 24 h), événements Stripe (nouveau journal `evenements_stripe`, 90 jours), file HubSpot, signalements sans alerte. Uniquement des nombres, des heures et des messages techniques.
- `stripe-webhook` note chaque événement reçu (ok / erreur / ignoré) ; jamais bloquant.
- **GitHub** (`.github/workflows/verification.yml`) : failles connues dans les dépendances du site (bloquant si élevée ou critique ; outils de développement pour information) ; détecteur de mots de passe et de clés (gitleaks) sur les nouvelles modifications.
- Note : deux migrations portent le préfixe 58 (`58_…`). Sans conséquence (les migrations sont lancées à la main, dans l'ordre de SUIVI-MODIFS) ; ne pas les renommer.
- Tests : `admin_sante()` sur base locale (admin : résumé complet ; non-admin : refusé) ; migration relancée deux fois ; page affichée sur copie locale ; typecheck, lint, build.

### R37 — Fichiers envoyés : limites et images plus légères (29/11/2026)
Rapport d'audit, section 7 (stockage et téléversements). Migration `92_limites_fichiers.sql`. Aucune fonction à redéployer.
- **Limites des dossiers publics** : images seulement (JPEG, PNG, WebP) ; 5 Mo (photos de profil, logos, bannières, photos d'établissement, d'événement, de promo) ; 10 Mo (`site-assets`, `place-photos`, alimentés par l'admin).
- **Images plus légères** : recadrages enregistrés en JPEG qualité 0,82 au lieu de 0,9 (≈ 30 % plus légers) ; nouvelle fonction `reduireImage()` (`src/lib/recadrage.ts`) pour les photos envoyées sans recadrage — galerie Premium (1 600 px max) et logo du formulaire d'établissement (600 px, types limités).
- Tests : migration sur base locale ; `reduireImage` dans Chrome (photo 4 000 × 3 000 → 1 600 × 1 200 en JPEG ; petite photo gardée telle quelle) ; typecheck, lint, build.

### R38 — Fiche : bouton « Réserver » déplacé, « Bon à savoir » personnalisable, « Toilettes » (09/12/2026)
Demande de Kévin (exemple : fiche Velours d'âme). Migration `97_bon_a_savoir_perso.sql` (retour arrière en tête du fichier). Aucune fonction à redéployer.
- **Bouton « Réserver »** (`EstablishmentDetail.tsx`) : placé sous la ligne téléphone / site web / Instagram / Facebook (avant : sous l'adresse, au-dessus de la description).
- **« Toilettes »** ajouté à la liste `EQUIPEMENTS` (`src/lib/importFiche.ts`), icône baignoire (pas d'icône « toilettes » dans la version de lucide utilisée).
- **Infos personnalisées** (`BonASavoir.tsx`) : champ « Ajouter une info » + bouton Ajouter (ou Entrée), pastilles retirables d'une croix ; 10 au plus, 40 caractères chacune ; texte égal à une info de la liste = la case est cochée. Disponible pour le gérant (Mon établissement), l'admin (fiche dans Établissements) et l'inscription Pros. Sur la fiche publique, icône « i ».
- `normaliserEquipements()` garde désormais les infos personnalisées (avant : seules celles de la liste, le reste était effacé à l'enregistrement). L'import de fiche (`fiche.json`) n'accepte toujours que la liste.
- Base (migration 97) : déclencheur `trg_bon_a_savoir_sur` qui nettoie `establishments.amenities` (textes seulement, caractères invisibles retirés, 40 caractères, sans doublon, 40 infos au plus). Le texte est affiché par React (jamais interprété comme du HTML).
- Tests : migration sur base locale (lancée deux fois ; nettoyage d'espaces, doublons, nombre, texte trop long, retour à la ligne, valeur non texte ; fiches existantes inchangées : 0 à nettoyer) ; logique de `normaliserEquipements` ; typecheck, lint, build. Non testé dans le navigateur.

### R39 — Politique de sécurité du contenu rendue active (09/12/2026)
- `netlify.toml` : la politique complète testée en « rapport seulement » depuis le 29/11 (lot 6) devient active (`Content-Security-Policy`), avec `frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'self'` conservés.
- Vérifications : sur la version de test du 29/11, seule la barre d'outils Netlify des versions de test était signalée (absente du vrai site) ; depuis, aucun nouveau service externe chargé par le site (les ajouts concernent des liens Instagram / Facebook / réservation, qui ne sont pas concernés). Vérification dans la console du vrai site non faite (navigateur intégré indisponible ce jour-là).
- Retour arrière : remettre la ligne en `Content-Security-Policy-Report-Only` et rétablir `Content-Security-Policy = "frame-ancestors 'none'; object-src 'none'; base-uri 'self'"`.

### R40 — Galerie de l'espace pro : suppression d'une photo impossible (09/12/2026)
Retour d'un gérant (Kévin a supprimé la photo à sa place depuis l'admin).
- **Cause** : dans Mon établissement, la galerie est à l'intérieur du formulaire. Le bouton « corbeille » n'avait pas de `type="button"` : le toucher **envoyait le formulaire** (enregistrement de toute la fiche) au lieu d'ouvrir la confirmation. Les boutons de la fenêtre de confirmation (`ConfirmModal`) avaient le même défaut. De plus, la corbeille n'apparaissait qu'au survol de la souris (invisible sur téléphone).
- **Correctifs** : `type="button"` sur la corbeille, le retrait d'une photo en attente, les boutons de `ConfirmModal` (utilisé partout) et la croix de `RecadrageModal` ; corbeille toujours visible sur écran tactile (`@media (hover: hover)`) ; la suppression vérifie qu'une ligne a vraiment été supprimée (sinon message d'erreur) et retire aussi le fichier du stockage.
- Tests : copie locale en mode téléphone (avant : la confirmation ne s'ouvrait pas ; après : confirmation, suppression de la ligne et du fichier) ; typecheck, lint, build.

### R41 — Événements passés masqués puis effacés après 30 jours (09/12/2026)
Choix de Kévin : cacher les événements passés et les effacer 30 jours après leur fin, avec un bouton pour les revoir dans l'admin. Migration `98_purge_evenements.sql`. Nouvelle fonction à créer : `purge-evenements` (JWT désactivé).
- Site public : déjà filtré (rien à changer). Admin → Événements : passés masqués par défaut, bouton « Afficher les événements passés ». Espace pro → Mes événements : seulement les événements à venir ou en cours.
- Chaque nuit (4 h 25 UTC, tâche `pn-purge-evenements`) : effacement des événements terminés depuis plus de 30 jours (date de fin, ou de début s'il n'y en a pas) et de leur image, sauf si un événement restant (duplicata) utilise la même image. Les brouillons d'événements publiés gardent leur trace (lien remis à vide).
- Tests : fonction avec fausse base (mauvais secret refusé ; vieux événements effacés ; événement commencé il y a 40 jours mais terminé il y a 5 jours gardé ; image partagée par un duplicata gardée) ; migration relancée deux fois ; typecheck, lint, build.

### R42 — Consentement aux données sensibles : avertissement sur les captures d'écran (09/12/2026)
Mesure n°1 du plan d'action de l'analyse d'impact (AIPD). Texte seulement, aucune migration, aucune fonction.
- `src/lib/consent.ts` : nouveau point dans `CONSENT_POINTS` (un membre peut faire une capture d'écran ; ne rendre visible que ce qu'on est à l'aise de partager ; bloquer et signaler depuis le profil). Affiché avant la case du questionnaire Premium et dans la fenêtre de rattrapage (`SensitiveConsentPrompt`).
- `CONSENT_VERSION` passe à `v2-2026-12` (format accepté par `give_sensitive_consent`, migration 85) : les nouveaux accords sont enregistrés avec cette version, les anciens gardent `v1-2026-11`.
- Tests : typecheck, lint, build.
- Retour arrière : remettre le fichier `src/lib/consent.ts` de la version précédente.

### R43 — Premier chargement plus léger (09/12/2026)
Aucune migration, aucune fonction. Aucun changement visible, sauf un fond gris animé pendant le chargement de la carte.
- `src/pages/Explore.tsx` : la carte (`MapView`, Google Maps + regroupement des repères) est chargée à part (`lazyAvecRelance`), avec un emplacement gris de même taille en attendant : la liste des lieux s'affiche sans attendre la carte.
- `vite.config.ts` : `manualChunks` range React / React Router (`socle-react`) et Supabase (`socle-supabase`) dans des fichiers séparés. Ils changent rarement : les navigateurs les gardent d'une mise en ligne à l'autre et ne retéléchargent que le code du site.
- Mesure (fichiers compressés) : avant, un seul fichier de départ de 134 Ko ; après, 33 Ko de code du site + 60 Ko React + 34 Ko Supabase (127 Ko au premier passage, environ 33 Ko seulement après une mise en ligne pour un visiteur déjà venu) ; la carte (8 Ko) arrive en parallèle.
- Tests : typecheck, lint, build ; page d'accueil sur mobile et ordinateur avec le serveur de test (liste affichée, carte à sa place, aucune erreur dans la console).
- Retour arrière : remettre `vite.config.ts` et `src/pages/Explore.tsx` de la version précédente.

### R44 — Référencement : événements, page d'accueil, type précis des fiches (09/12/2026)
Aucune migration, aucune fonction Supabase. Fonction Netlify `seo` (edge) et `index.html`.
- **Événements** : nouvelle route edge `/agenda/*` (`netlify.toml`) → `evenementMeta()` injecte titre, description, balises de partage, adresse canonique et JSON-LD `Event` (dates, lieu, organisateur, tarif / gratuit, billetterie) pour le bloc « Événements » de Google. Identifiant non conforme (pas un uuid) = page normale. Les événements à venir sont ajoutés au `sitemap.xml` (requête `or=(event_date.gte…,end_date.gte…)`).
- **Fiches** : `@type` schema.org précis selon la sous-catégorie (`typeSchema()` : BarOrPub, NightClub, Restaurant, Hotel, DaySpa, Museum…), repli par catégorie puis `LocalBusiness` ; type général pour les fiches Coquin 18+.
- **Page d'accueil** (`index.html`) : description avec accents, titre, balises de partage génériques (bloc `<!--pn-partage-->`, retiré par `injecter()` sur les fiches et les événements pour éviter les doublons), JSON-LD `Organization` + `WebSite`. Pas d'adresse canonique dans `index.html` (elle s'appliquerait à toutes les pages).
- Pas de date de mise à jour (`lastmod`) dans le plan du site : la table `establishments` n'a pas de colonne `updated_at`.
- Tests : `deno check` ; fonction exécutée localement avec des données factices (événement, fiche, identifiant invalide, sitemap ; nom contenant `</script>` bien neutralisé) ; build.
- Retour arrière : remettre `netlify/edge-functions/seo.ts`, `netlify.toml` et `index.html` de la version précédente.

### R45 — Tests automatiques des parcours clés (09/12/2026)
Aucune migration, aucune fonction, aucun changement du site (outil de développement seulement : aucun effet sur le poids ou la vitesse).
- Outil : Playwright (`@playwright/test`, dépendance de développement), `playwright.config.ts`, commande `npm run test:parcours`.
- `tests/parcours/faux-supabase.ts` : faux Supabase intercepté dans le navigateur de test (3 lieux, 1 promotion, profils visiteur / gratuit / Premium / admin). Il note les lectures interdites : visiteur qui lit `public_profiles`, `select=*` sur `establishments`, non-Premium qui lit la table `promotions`.
- `tests/parcours/parcours.spec.ts` : 10 parcours, joués sur mobile et ordinateur (20 tests) — accueil, fiche, promotion visiteur / Premium, administration (visiteur → connexion, gratuit → refus, admin → double authentification), page partenaires (sans « Montpellier »), CGU, page Membres réservée aux Premium ; échec aussi en cas d'erreur JavaScript.
- `.github/workflows/verification.yml` : nouveau contrôle « Parcours clés (navigateur) » sur chaque demande de modification ; rapport téléchargeable 7 jours en cas d'échec.
- Vérification de l'efficacité : une faille volontaire (promotion lue dans la table complète par un visiteur) fait bien échouer le test, puis a été retirée.
- Ajouter un test à chaque nouvelle fonction importante. Retour arrière : supprimer le job `parcours` du workflow.

### R46 — E-mails ciblés aux établissements, avec désinscription (09/12/2026)
Demande de Kévin. Migration `99_prospection.sql`, nouvelle fonction autonome `prospection` (**JWT activé**), Admin → Partenaires.
- **Admin → Partenaires** : l'ancien bloc « Envoyer un message aux établissements inscrits » (fonction `pros-message`, plus appelée) est remplacé par `ProspectionEmails` : cible par statut (Pro / inscrits gratuits / non inscrits avec adresse trouvée), catégories, sous-catégories, villes ; nombre de destinataires calculé par le serveur (jamais les adresses dans le navigateur) ; aperçu ; « M'envoyer un test » (adresse du compte admin) ; envoi après confirmation.
- **Fonction `prospection`** (admin aal2) : adresse du compte du gérant, sinon adresse de contact de la fiche ; dédoublonnage par adresse ; désinscrits écartés ; envoi par lots de 100 (API batch de Resend) ; pied d'e-mail « IDKL (SASU), 47 rue Vivienne… » + lien « Ne plus recevoir nos e-mails » + en-tête `List-Unsubscribe` ; version texte ; aucun pixel de suivi ; journal `envois_prospection` ; 2 000 destinataires au plus par envoi.
- **Désinscription** : page publique `/desinscription?h=<empreinte>&t=<jeton>` → `desinscrire_email()` (jeton HMAC signé avec le secret Vault `pn_desinscription`). La base ne garde que l'empreinte sha256 de l'adresse (`desinscriptions_emails`). Une adresse désinscrite ne reçoit plus non plus l'e-mail « Revendiquez votre page » (`outreach_sent_at` rempli, déclencheur `trg_contact_desinscrit` pour une adresse trouvée plus tard). `/desinscription` exclue de Google (robots.txt).
- Conservation : liste des désinscrits sans limite (preuve de l'opposition) ; journal 3 ans (`pn-purge-envois-prospection`, le 1er du mois 4 h 45 UTC, ajoutée à Admin → Santé). `docs/CONSERVATION-DONNEES.md` mis à jour (et une ligne en double retirée).
- Tests : migration sur base locale (deux passages ; bon / mauvais jeton ; nouvelle adresse désinscrite bloquée ; droits anon) ; fonction exécutée avec faux Supabase et faux Resend (403 sans double authentification, dédoublonnage, désinscrits et fiches sans adresse écartés, texte échappé, journal) ; tests des parcours : page de désinscription (lien valide / abîmé) et module admin (26 tests) ; typecheck, lint, build.
- Retour arrière : `audit/correctifs/99_prospection_retour.sql` (garde la liste des désinscrits) ; remettre `AdminPartners.tsx` de la version précédente.

### R47 — Invitation à revendiquer sa fiche, conforme, et limite d'envoi Resend (09/12/2026)
Demande de Kévin (fiches non revendiquées). Aucune migration. Fonction `prospection` à **redéployer**.
- `prospection` : nouveau paramètre `type` — `revendication` : fiches non inscrites seulement, jamais relancées (`outreach_sent_at` vide), bouton « Revendiquer ma page » vers `/revendiquer/<id>` de chaque fiche, `outreach_sent_at` rempli après l'envoi (toutes les fiches de la même adresse) ; `presentation` (par défaut) inchangé.
- Plafond par envoi : 60 (secret facultatif `PROSPECTION_MAX_PAR_ENVOI`), car le forfait gratuit de Resend est limité à 100 e-mails par jour, codes de vérification des inscriptions compris. Revendication : les fiches au-delà partent à l'envoi suivant ; présentation : refus au-delà, il faut affiner la cible.
- `ProspectionEmails` : choix du type d'e-mail, texte proposé pour la revendication (modifiable), avertissement sur la limite, ouverture directe en mode revendication par `/admin/partenaires?type=revendication`.
- Admin → Revendications : le bouton « Envoyer la relance » (ancien e-mail sans identité d'IDKL ni désinscription) est remplacé par un lien vers ce module ; la recherche d'adresses reste. La fonction `pros-outreach` n'est plus appelée pour l'envoi.
- Tests : fonction avec faux services (fiche déjà relancée écartée, même adresse = un e-mail et deux fiches marquées, bouton vers la bonne fiche, refus au-delà du plafond en présentation) ; parcours (28 tests) ; typecheck, lint, build.

### R48 — Parcours d'inscription mesuré et robots écartés des statistiques (10/12/2026)
Constat de Kévin : les visites augmentent mais personne ne s'inscrit. Migration `100_parcours_inscription.sql`, aucune fonction à redéployer.
- **Robots** (`src/lib/analytics.ts`, `estUnRobot()`) : aucune mesure envoyée par un navigateur piloté (`navigator.webdriver`) ou un robot de rendu (GoogleOther, Google-InspectionTool, Lighthouse, Headless…), en plus du filtre existant de la fonction `track` (en-tête User-Agent). Le pic du 9/12 (≈ 250 « visiteurs » à une page, sans recherche ni clic, le jour de l'envoi du plan du site à Google) ressemble à un robot.
- **Étapes d'inscription** (`trackEtapeInscription`, événement `register_start` avec `payload.etape`, déjà autorisé par `track`) : `invitation_vue` (InscriptionGateModal), `ouverture`, `pseudo`, `email`, `code_envoye`, `code_erreur`, `erreur_creation` (Register.tsx) ; `register_complete` inchangé.
- **Admin → Statistiques** : carte « Parcours d'inscription » (`ParcoursInscription.tsx`, fonction de base `admin_parcours_inscription(jours)`, admin aal2) : visites de personnes / de robots, visites à une seule page, chaque étape en nombre et en % des visites, comptes créés jamais confirmés (code e-mail non saisi).
- Tests : fonction de base sur base locale (sessions robots exclues, étapes comptées une fois par visite, refus hors admin) ; parcours (28 tests) ; typecheck, lint, build.

### R49 — E-mail de revendication plus commercial, personnalisé (10/12/2026)
Demande de Kévin (e-mail jugé pas assez attractif). Fonction `prospection` à redéployer, aucune migration.
- Personnalisation par fiche dans l'objet et le message : `{nom}`, `{ville}`, `{categorie}` (sous-catégorie en minuscules ; valeurs par défaut « votre ville », « établissement »). Retours à la ligne retirés de l'objet.
- `**texte**` = gras (après échappement, donc sans risque d'injection HTML) ; une ligne `{bouton}` place le bouton à cet endroit, sinon il reste à la fin (version texte : le lien à la même place).
- Bouton de revendication : « Revendiquer ma fiche gratuitement ». Réponses vers `kevin.lion@passnavigay.com` (`reply_to`, secret facultatif `PROSPECTION_REPONSE`).
- Texte proposé réécrit avec Kévin (accroche « vos clients vous ont repéré », Free Pass / Pass Pro, appel à l'action, signature et téléphone), sans « label » ni « vérifié » ni mention de la mairie.
- Pas d'informations sur les gérants ou dirigeants : seules les données de la fiche sont utilisées (voir explication à Kévin, RGPD).
- Tests : fonction avec faux services (objet et message personnalisés, gras, HTML saisi échappé, `reply_to`, bouton placé) ; rendu de l'e-mail vérifié en image ; parcours (28) ; typecheck, lint, build.

### R50 — Logo dans l'en-tête des e-mails aux établissements (10/12/2026)
Demande de Kévin. Fonction `prospection` à redéployer ; aucune mise en ligne du site (image déjà publiée : `public/icon-192.png`).
- En-tête violet : logo (boussole) dans un rond blanc au-dessus de « Pass Navigay », image `https://passnavigay.com/icon-192.png` (24 Ko), 88 px, texte de remplacement « PassNavigay ».
- Test : rendu de l'e-mail vérifié en image.

### R51 — Événements : champs conseillés par Google (10/12/2026)
Alerte Search Console « Données structurées Événements » (non critique) : `performer` et `offers.validFrom` manquants.
- `netlify/edge-functions/seo.ts` : `performer` = établissement organisateur (sinon Pass Navigay), la base ne connaissant pas l'artiste ; `offers.validFrom` = date de création de l'événement (sinon sa date). `created_at` ajouté à la lecture.
- Tests : `deno check` ; fonction exécutée avec données factices (JSON-LD contient `performer` et `validFrom`).

### R52 — Codes promo au paiement Premium (10/12/2026)
Partenariats associations (offre « premier mois de Premium offert aux adhérents »). Fonction `create-premium-checkout` à redéployer, aucune migration, aucune mise en ligne du site.
- `allow_promotion_codes: true` sur la session Stripe Checkout Premium : la page de paiement Stripe affiche « Ajouter un code promotionnel ». Rien côté Pass Pro.
- Codes créés dans Stripe : coupon de 6,69 € « une fois » (premier mois offert en mensuel ; 6,69 € de réduction en annuel), codes promotionnels par association, limités aux premières commandes.
- Rétractation : `retractation-premium` calcule déjà d'après `amount_paid`, donc réduction comprise.

### R53 — Réponses sensibles lisibles une fiche à la fois, limite de 50 profils par jour (10/12/2026)
Mesure de l'analyse d'impact (consultation anormale de profils). Décisions de Kévin : 50 profils / jour, pronoms retirés de la liste des membres. Migration `101_reponses_sensibles.sql` (s'arrête sans rien changer si la vue en production n'a pas les colonnes attendues), aucune fonction à redéployer.
- Constat : un compte Premium pouvait lire en masse, par la vue `public_profiles`, l'identité de genre, les pronoms, l'orientation et « ce que je recherche » de tous les membres consentants qui les rendaient visibles.
- Vue `public_profiles` : ces quatre colonnes ne sont plus remplies que pour le membre lui-même et les admins (mêmes colonnes, même ordre : rien ne casse côté site).
- `profil_reponses_sensibles(id)` : mêmes règles qu'avant (lecteur Premium, consentement, visibilité par question, blocage) ; chaque profil consulté est noté (`consultations_profils`, une ligne par jour) ; au-delà de 50 profils différents par jour, `{limite: true}` et une ligne dans `consultations_anormales` ; rouvrir un profil déjà vu ne compte pas.
- Site : `ProfilePublic` lit ces réponses par la fonction et affiche un message si la limite est atteinte ; `Members` : filtre « Pronoms » retiré ; Admin → Signalements → **Consultations anormales** (`admin_consultations_anormales`, `admin_traiter_consultation_anormale`).
- Conservation : journal 90 jours, alertes traitées 1 an (`pn-purge-consultations`, 4 h 50 UTC, ajoutée à Admin → Santé). `docs/CONSERVATION-DONNEES.md` mis à jour.
- Tests : base locale (vue vide en liste pour un Premium, fonction : Premium / gratuit / sans consentement / bloqué / soi-même / admin, 50 profils puis refus, profil déjà vu toujours lisible, alerte et traitement, droits anon) ; parcours (30 tests, dont l'ouverture d'un profil par un Premium) ; typecheck, lint, build.
- Retour arrière : `audit/correctifs/101_reponses_sensibles_retour.sql` (remet la vue de la migration 69).

### R54 — Admin → Membres : membres utilisateurs et pros distingués (10/12/2026)
Demande de Kévin. Aucune migration, aucune fonction à redéployer (site seulement, environ 15 crédits Netlify).
- Un « pro » = un compte qui gère au moins une fiche (`establishments.owner_id`, même lecture qu'Admin → Partenaires).
- Nouvelle colonne **Type** : « Membre », ou « Pro payant » / « Pro gratuit » avec le nom de la ou des fiches gérées (aussi sur mobile).
- Nouveau filtre : Membres et pros / Membres utilisateurs / Pros ; compteur « X comptes pro » dans l'encadré.
- Au passage : la recherche utilise `motifRecherche` (une virgule ou une parenthèse tapée ne casse plus la liste) et une erreur de chargement affiche un message.
- Tests : typecheck, lint, build ; parcours (32 tests, dont le nouveau « la liste des membres distingue les membres utilisateurs des pros »).
- Retour arrière : annuler la demande GitHub (bouton « Revert »).
