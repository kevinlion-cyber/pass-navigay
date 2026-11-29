import { useEffect, useState } from 'react';
import { supabase } from './supabase';

// Galeries des membres Premium (audit externe A04, migration 89, 29/11/2026).
// Les photos sont dans le dossier PRIVÉ « galeries ». profiles.gallery_urls contient
// leur chemin (« <id du membre>/<fichier> »), jamais une adresse publique. Pour les
// afficher, on demande des adresses temporaires (1 heure) : la base ne les accorde
// qu'au membre lui-même, aux Premium qu'il n'a pas bloqués, et aux admins.
// Les anciennes entrées (adresse publique du dossier « avatars ») restent affichées
// telles quelles jusqu'à leur déplacement.

export const BUCKET_GALERIE = 'galeries';
const DUREE_SECONDES = 3600;
const CHEMIN_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[A-Za-z0-9._-]+$/;
const ANCIEN_PREFIXE = `${import.meta.env.VITE_SUPABASE_URL}/storage/v1/object/public/avatars/`;

export const estAncienneAdresse = (e: string) => e.startsWith(ANCIEN_PREFIXE);
export const estChemin = (e: string) => CHEMIN_RE.test(e);

// Adresses déjà obtenues pendant la visite (valables 1 h ; renouvelées après 50 min).
const cache = new Map<string, { url: string; expire: number }>();

async function adressesTemporaires(chemins: string[]): Promise<Record<string, string>> {
  const maintenant = Date.now();
  const res: Record<string, string> = {};
  const manquants: string[] = [];
  for (const c of chemins) {
    const k = cache.get(c);
    if (k && k.expire > maintenant) res[c] = k.url; else manquants.push(c);
  }
  if (manquants.length) {
    const { data } = await supabase.storage.from(BUCKET_GALERIE).createSignedUrls(manquants, DUREE_SECONDES);
    for (const d of data ?? []) {
      if (d.path && d.signedUrl && !d.error) {
        res[d.path] = d.signedUrl;
        cache.set(d.path, { url: d.signedUrl, expire: maintenant + 50 * 60 * 1000 });
      }
    }
  }
  return res;
}

/** Transforme les entrées d'une galerie en adresses affichables (dans le même ordre). */
export function useGalerie(entrees: string[] | null | undefined): { entree: string; url: string }[] {
  const cle = (entrees ?? []).join('|');
  const [photos, setPhotos] = useState<{ entree: string; url: string }[]>([]);
  useEffect(() => {
    const liste = cle ? cle.split('|') : [];
    let annule = false;
    const chemins = liste.filter(estChemin);
    adressesTemporaires(chemins).then((adr) => {
      if (annule) return;
      setPhotos(liste.flatMap((e) => {
        if (estAncienneAdresse(e)) return [{ entree: e, url: e }];
        if (adr[e]) return [{ entree: e, url: adr[e] }];
        return []; // pas le droit, photo supprimée, ou entrée inconnue : rien n'est affiché
      }));
    }).catch(() => { if (!annule) setPhotos([]); });
    return () => { annule = true; };
  }, [cle]);
  return photos;
}
