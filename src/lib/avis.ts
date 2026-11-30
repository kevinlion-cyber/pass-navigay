import { supabase } from './supabase';

// Avis anonymes sur les fiches Coquin 18+ et signalement d'avis par les gérants
// (décision de Kévin du 30/11/2026, migration 93).

export const CATEGORIE_ANONYME = 'adulte';

// Textes affichés aux membres (tutoiement) et aux gérants (vouvoiement).
export const TEXTE_AVIS_ANONYMES =
  "Sur les fiches Coquin 18+, les avis sont publiés sans pseudo ni photo pour protéger la vie privée de chacun·e. " +
  "L'équipe Pass Navigay sait toujours qui a écrit chaque avis : en cas d'abus (faux avis, propos haineux, " +
  "harcèlement, informations personnelles), l'avis peut être supprimé et le compte fermé, sans remboursement de l'abonnement.";

export const TEXTE_AVANT_AVIS_ANONYME =
  "Ton avis sera publié anonymement (sans pseudo ni photo). L'anonymat te protège, il ne protège pas les abus : " +
  "l'équipe Pass Navigay sait qui écrit chaque avis. Le gérant peut signaler un avis ; en cas d'abus (faux avis, " +
  "propos haineux, harcèlement, informations personnelles), l'avis peut être supprimé et ton compte fermé, " +
  "sans remboursement de l'abonnement.";

export const MOTIFS_AVIS: { value: string; label: string }[] = [
  { value: 'faux_avis', label: 'Faux avis ou avis malveillant' },
  { value: 'haine', label: 'Propos haineux ou discriminatoires' },
  { value: 'harcelement', label: 'Harcèlement ou menaces' },
  { value: 'contenu_sexuel', label: 'Contenu sexuel explicite' },
  { value: 'donnees_personnelles', label: 'Informations personnelles divulguées' },
  { value: 'hors_sujet', label: 'Hors sujet ou publicité' },
  { value: 'autre', label: 'Autre' },
];

export const motifAvisLabel = (m: string) => MOTIFS_AVIS.find((x) => x.value === m)?.label ?? m;

// Prévient l'auteur d'un ou plusieurs avis supprimés par un admin, avec le motif
// (Code de la consommation, art. L111-7-2 ; migration 94). Au mieux : 2 nouveaux essais.
export function notifierAvisSupprimes(avisIds: string[], motif: string): void {
  if (!avisIds.length) return;
  const envoyer = (reste: number[]) => {
    supabase.functions.invoke('notifier-avis-supprime', { body: { avisIds, motif } })
      .then(({ error }) => { if (error && reste.length) setTimeout(() => envoyer(reste.slice(1)), reste[0]); })
      .catch(() => { if (reste.length) setTimeout(() => envoyer(reste.slice(1)), reste[0]); });
  };
  envoyer([10_000, 60_000]);
}

// Signalement par le gérant : la base vérifie qu'il gère bien la fiche de l'avis.
export async function signalerAvis(reviewId: string, motif: string, details: string): Promise<void> {
  const { data, error } = await supabase.rpc('signaler_avis', {
    p_review_id: reviewId,
    p_motif: motif,
    p_details: details || null,
  });
  if (error) {
    throw new Error(error.message?.includes('Trop de signalements')
      ? error.message
      : "Le signalement n'a pas pu être envoyé. Veuillez réessayer.");
  }
  // Alerte e-mail à l'équipe, au mieux (le signalement est déjà enregistré et visible dans l'admin).
  if (data) {
    const alerter = (reste: number[]) => {
      supabase.functions.invoke('report-alert', { body: { avisReportId: data } })
        .then(({ error: e }) => { if (e && reste.length) setTimeout(() => alerter(reste.slice(1)), reste[0]); })
        .catch(() => { if (reste.length) setTimeout(() => alerter(reste.slice(1)), reste[0]); });
    };
    alerter([10_000, 60_000]);
  }
}
