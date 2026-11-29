import { useEffect, useState, type ImgHTMLAttributes } from 'react';
import { supabase } from './supabase';

// Proxy photos Google « fiches-photo », réservé aux admins (M3).
// Audit externe A11 (29/11/2026) : avant, le jeton de connexion de l'admin était mis
// dans l'adresse des images (?token=…), donc visible dans les journaux et l'historique.
// Désormais l'adresse ne contient plus aucun jeton : l'image est demandée avec l'en-tête
// Authorization, reçue en mémoire, puis affichée depuis une adresse locale (blob:).
const BASE = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/fiches-photo`;
const ANON = import.meta.env.VITE_SUPABASE_ANON_KEY as string;

export function fichesPhotoUrl(params: Record<string, string | number>): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) q.set(k, String(v));
  return `${BASE}?${q.toString()}`;
}

const estProxy = (url: string) => url.startsWith(BASE);

async function entetes(): Promise<HeadersInit> {
  const { data } = await supabase.auth.getSession();
  return { apikey: ANON, Authorization: `Bearer ${data.session?.access_token ?? ''}` };
}

/** Appel du proxy avec l'en-tête de connexion (liste de photos en JSON, par exemple). */
export async function fetchFichesPhoto(url: string): Promise<Response> {
  return fetch(url, { headers: await entetes() });
}

// Images déjà reçues pendant cette visite de l'admin (évite de les redemander).
const cache = new Map<string, Promise<string>>();
function imageLocale(url: string): Promise<string> {
  let p = cache.get(url);
  if (!p) {
    p = fetchFichesPhoto(url).then(async (r) => {
      if (!r.ok) throw new Error(String(r.status));
      return URL.createObjectURL(await r.blob());
    });
    p.catch(() => cache.delete(url));
    cache.set(url, p);
  }
  return p;
}

/** Comme <img>, mais charge les photos du proxy admin sans mettre le jeton dans l'adresse. */
export function ImageAdmin({ src, onError, ...reste }: ImgHTMLAttributes<HTMLImageElement> & { src: string }) {
  const proxy = estProxy(src);
  const [locale, setLocale] = useState<string | null>(proxy ? null : src);
  const [echec, setEchec] = useState(false);

  useEffect(() => {
    if (!proxy) { setLocale(src); return; }
    let annule = false;
    setLocale(null); setEchec(false);
    imageLocale(src).then((u) => { if (!annule) setLocale(u); }).catch(() => { if (!annule) setEchec(true); });
    return () => { annule = true; };
  }, [src, proxy]);

  if (echec || !locale) {
    // Même comportement qu'une image introuvable : l'appelant peut la masquer.
    return echec && onError ? null : <span aria-hidden className={reste.className} />;
  }
  return <img src={locale} onError={onError} {...reste} />;
}
