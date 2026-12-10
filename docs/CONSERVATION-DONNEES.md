# Durées de conservation des données — Pass Navigay

Mis à jour le 10/12/2026 (consultations de profils, migration 101) ; créé le 29/11/2026 (audit externe, constat A13). Document de travail technique : il décrit
ce que fait réellement le site. **Il ne remplace pas une relecture juridique** (politique de
confidentialité, registre des traitements, analyse d'impact), qui reste à faire.

Responsable de traitement : IDKL (SASU). Hébergement des données : Supabase (base, fichiers),
Netlify (site), Stripe (paiements), Resend (e-mails), HubSpot (fichier clients payants).

| Données | Finalité | Base légale (proposée) | Durée | Point de départ | Mécanisme |
|---|---|---|---|---|---|
| Compte membre (profil, photo, favoris, avis, messages, utilisations de promos) | Fournir le service | Contrat | Jusqu'à la suppression du compte, ou **3 ans sans visite** (e-mail 30 jours avant) | Dernière visite | `delete-account` ; `comptes-inactifs` chaque nuit (migration 78) |
| Réponses sensibles du questionnaire (orientation, genre, pronoms, attirance, recherche) | Profil enrichi Premium | Consentement explicite (art. 9 RGPD) | Jusqu'au retrait du consentement ou à la suppression du compte | Consentement | `withdraw_sensitive_consent` = effacement immédiat (migration 69) |
| Preuve du consentement aux données sensibles | Prouver l'accord | Obligation légale (art. 7 RGPD) | Tant que le consentement est actif | Consentement | Protégée en écriture (migration 85) |
| Galerie photos Premium | Profil enrichi | Contrat | Comme le compte | — | Dossier privé `galeries`, vidé à la suppression (migrations 89) |
| Statistiques de visite | Mesure d'audience | Anonymes : intérêt légitime ; reliées au compte : consentement | **13 mois** | Événement / dernière visite | `purge_old_data` chaque nuit (migration 69) |
| Questionnaire de satisfaction (`survey_responses`) | Améliorer le service | Intérêt légitime | **2 ans** | Réponse | `purge_old_data` |
| Signalements traités | Modération, sécurité | Intérêt légitime | **1 an** après traitement | Traitement | `purge_old_data` |
| Avis signalés par les gérants (`signalements_avis` : motif, précisions, copie de l'avis, auteur) | Modération des avis | Intérêt légitime | Tant qu'il est à traiter, puis **1 an** après traitement | Traitement | `pn-purge-signalements-avis` (migration 93) |
| Traces des rappels de renouvellement annuel (`rappels_renouvellement` : membre, échéance, date d'envoi, montant) | Prouver l'information avant renouvellement (art. L215-1) | Obligation légale / défense en justice | **5 ans** | Envoi | `pn-purge-rappels-renouvellement` (migration 94) |
| Copies des avis supprimés par un admin (avec motif et date d'information de l'auteur, migration 94) | Justifier la modération | Intérêt légitime | **1 an** | Suppression | `pn-purge-avis-supprimes` (migration 80) |
| Messages du formulaire de contact | Répondre | Intérêt légitime | **12 mois** | Envoi | Migration 75 |
| Preuve d'accord avant paiement (case cochée, texte, version) | Prouver le contrat | Obligation légale / défense en justice | **5 ans** | Accord | `pn-purge-acceptations` (migration 87) |
| Renonciations (rétractation Premium) | Prouver la demande et le remboursement | Obligation légale | **5 ans** | Demande | Migration 76 |
| Signatures de la Charte et des Conditions de participation (établissements) | Prouver l'engagement | Contrat / défense en justice | Tant que la fiche existe, puis **5 ans** après sa suppression | Suppression de la fiche | `pn-purge-conservation` (migration 90) |
| Fichier HubSpot (membres Premium et établissements Pro payants : nom, e-mail, formule, dates) | Relation client | Intérêt légitime (clients) | Tant que la personne a un compte | — | Effacement HubSpot demandé à la suppression du compte (migrations 81, 86) |
| File d'envoi HubSpot (`hubspot_sync`) | Technique | Intérêt légitime | Lignes d'effacement terminées : **30 jours** | Effacement fait | `pn-purge-conservation` (migration 90) |
| Événements (publiés par les établissements ou l'admin) | Agenda | Intérêt légitime | **30 jours** après la fin de l'événement (masqués dès la fin) | Fin de l'événement | `purge-evenements` chaque nuit (migration 98) |
| Journal des consultations de profils (`consultations_profils` : membre, profil consulté, jour) | Limiter la collecte des réponses sensibles (50 profils / jour) | Intérêt légitime (sécurité des membres) | **90 jours** | Jour de consultation | `pn-purge-consultations` (migration 101) |
| Consultations anormales (`consultations_anormales`) | Alerte et modération | Intérêt légitime | **1 an** après traitement | Traitement par un admin | `pn-purge-consultations` (migration 101) |
| Liste des désinscrits des e-mails aux établissements (`desinscriptions_emails` : **empreinte** sha256 de l'adresse, jamais l'adresse) | Respecter l'opposition à la prospection | Obligation légale (art. L34-5 CPCE, art. 21 RGPD) | Sans limite (preuve de l'opposition) | Désinscription | Migration 99 |
| Journal des e-mails aux établissements (`envois_prospection` : admin, cible, objet, nombre) | Traçabilité de la prospection | Intérêt légitime | **3 ans** | Envoi | `pn-purge-envois-prospection` (migration 99) |
| Compteurs anti-abus (`limites_debit`, empreinte de l'adresse IP, jamais en clair) | Sécurité, protection des services | Intérêt légitime | **24 heures** | Création | `pn_limite` et `pn-purge-conservation` (migration 90) |
| Jetons de connexion Meta (`oauth_states`) | Technique | Intérêt légitime | **1 jour** | Création | `purge_old_data` |
| Abonnements aux notifications (`push_subscriptions`) | Notifier les messages | Consentement (autorisation du navigateur) | Jusqu'à la désactivation ou la suppression du compte | — | — |
| Paiements, factures (chez Stripe) | Facturation, comptabilité | Obligation légale | **10 ans** (Code de commerce, art. L123-22) | Facture | Conservés par Stripe ; pas de copie dans la base |

## À faire (hors code)

* Faire relire ce tableau par un juriste et l'intégrer à la politique de confidentialité.
* Tenir le registre des traitements et faire l'analyse d'impact (AIPD) : données sensibles + communauté exposée.
* Vérifier la durée de conservation chez chaque sous-traitant (Stripe, Resend, HubSpot, Netlify, Supabase) et les contrats (DPA).
