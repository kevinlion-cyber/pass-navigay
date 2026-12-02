/**
 * Liens vers l'extérieur saisis par les gérants ou les admins (site web, billetterie…).
 *
 * Test d'intrusion du 01/12/2026 : un gérant pouvait enregistrer comme « site web » un
 * lien « javascript:… », qui lance du code au clic au lieu d'ouvrir une page. La base
 * refuse désormais ces liens (migration 95) ; ici, on ne les affiche jamais non plus,
 * même pour d'anciennes fiches.
 */

/** Renvoie une adresse http(s) affichable, sinon undefined (pas de lien du tout). */
export function lienExterne(url: string | null | undefined): string | undefined {
  let v = (url || '').trim();
  // Anciennes fiches saisies sans « https:// » (ex. www.site.fr) : on complète.
  if (!/^https?:\/\//i.test(v) && /^[a-z0-9][a-z0-9.-]*\.[a-z]{2,}([/?#].*)?$/i.test(v)) v = `https://${v}`;
  return /^https?:\/\/[^\s/?#]+\.[^\s/?#]+/i.test(v) && !/\s/.test(v) ? v : undefined;
}

/**
 * Prépare un site web avant enregistrement : vide → null, « www.site.fr » → « https://www.site.fr ».
 * Renvoie { erreur } si l'adresse n'est pas un site web valable.
 */
export function normaliserSiteWeb(saisie: string | null | undefined): { valeur: string | null; erreur?: string } {
  let v = (saisie || '').trim();
  if (!v) return { valeur: null };
  if (!/^https?:\/\//i.test(v) && /^[a-z0-9][a-z0-9.-]*\.[a-z]{2,}([/?#].*)?$/i.test(v)) v = `https://${v}`;
  if (!lienExterne(v)) {
    return { valeur: null, erreur: "L'adresse du site web n'est pas valable. Exemple : https://www.mon-site.fr" };
  }
  return { valeur: v };
}
