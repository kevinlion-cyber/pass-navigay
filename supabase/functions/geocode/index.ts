// Géocodage côté serveur.
// 1) Géoplateforme IGN / Base Adresse Nationale (service public, gratuit, sans clé,
//    fait pour les adresses françaises) — source principale depuis le 24/11/2026.
//    Nominatim (OpenStreetMap) seul ne répondait plus : sa règle d'usage est d'une
//    requête par seconde, et le site en envoyait une à chaque lettre tapée.
// 2) Google, si une clé serveur est fournie (GOOGLE_GEOCODING_KEY).
// 3) Nominatim en dernier recours.
// Fichier autonome : peut être redéployé depuis l'éditeur du tableau de bord Supabase.
//
// Audit externe A18 (29/11/2026) : limites de débit (base, fonction pn_limite) et
// mémoire des réponses récentes, pour ne pas épuiser les services gratuits ni la clé Google :
//   - 120 recherches par adresse IP et par 10 minutes ;
//   - Google (payant) : 20 par adresse IP / 10 min et 300 par jour pour tout le site ;
//   - Nominatim : 1 par seconde pour tout le site (sa règle d'usage).
import { createClient } from "npm:@supabase/supabase-js@2.57.4";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
async function permis(cle: string, max: number, secondes: number): Promise<boolean> {
  const { data, error } = await db.rpc("pn_limite", { p_cle: cle, p_max: max, p_secondes: secondes });
  if (error) { console.error("geocode: limite indisponible", error.message); return true; } // pas de blocage si la base hésite
  return data === true;
}
function ipAppelant(req: Request): string {
  return (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || req.headers.get("cf-connecting-ip") || "inconnue";
}
// Réponses récentes gardées 24 h dans cette instance (même adresse tapée = pas de nouvel appel).
const memoire = new Map<string, { r: unknown; t: number }>();

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

type Suggestion = {
  place_name: string;
  center: [number, number]; // [lng, lat]
  city: string;
  postcode: string;
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

async function viaGeoplateforme(query: string, limit: number): Promise<Suggestion[]> {
  const url = `https://data.geopf.fr/geocodage/search?q=${encodeURIComponent(query)}&limit=${limit}&index=address`;
  const r = await fetch(url, { headers: { Accept: "application/json" } });
  if (!r.ok) {
    console.error("geocode: Géoplateforme a répondu", r.status);
    return [];
  }
  const d = await r.json();
  return (d.features || []).map((f: any) => ({
    place_name: f.properties?.label || "",
    center: [f.geometry.coordinates[0], f.geometry.coordinates[1]] as [number, number],
    city: f.properties?.city || "",
    postcode: f.properties?.postcode || "",
  })).filter((x: Suggestion) => x.place_name);
}

async function viaGoogle(query: string, key: string, limit: number): Promise<Suggestion[]> {
  const url = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(query)}&components=country:FR&language=fr&key=${key}`;
  const r = await fetch(url);
  const d = await r.json();
  if (d.status !== "OK") return [];
  return (d.results || []).slice(0, limit).map((res: any) => {
    const comp = (res.address_components || []) as any[];
    const city = comp.find((c) => c.types.includes("locality"))?.long_name
      || comp.find((c) => c.types.includes("postal_town"))?.long_name || "";
    const postcode = comp.find((c) => c.types.includes("postal_code"))?.long_name || "";
    return {
      place_name: res.formatted_address,
      center: [res.geometry.location.lng, res.geometry.location.lat] as [number, number],
      city, postcode,
    };
  });
}

async function viaNominatim(query: string, limit: number): Promise<Suggestion[]> {
  const url = `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&countrycodes=fr&limit=${limit}&q=${encodeURIComponent(query)}`;
  const r = await fetch(url, {
    headers: { "User-Agent": "PassNavigay/1.0 (bonjour@passnavigay.com)", "Accept-Language": "fr" },
  });
  if (!r.ok) return [];
  const d = await r.json();
  return (d || []).map((res: any) => {
    const a = res.address || {};
    const city = a.city || a.town || a.village || a.municipality || "";
    return {
      place_name: res.display_name,
      center: [parseFloat(res.lon), parseFloat(res.lat)] as [number, number],
      city,
      postcode: a.postcode || "",
    };
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 200, headers: corsHeaders });

  try {
    const { query, limit } = await req.json().catch(() => ({}));
    if (typeof query !== "string" || query.trim().length < 2 || query.length > 200) {
      return json({ results: [] });
    }
    const max = Math.min(Math.max(Number(limit) || 5, 1), 8);
    const googleKey = Deno.env.get("GOOGLE_GEOCODING_KEY");
    const q = query.trim();

    const cleMemoire = `${max}|${q.toLowerCase()}`;
    const deja = memoire.get(cleMemoire);
    if (deja && Date.now() - deja.t < 24 * 3600 * 1000) return json({ results: deja.r });

    const ip = ipAppelant(req);
    if (!(await permis(`geocode:${ip}`, 120, 600))) {
      return json({ error: "Trop de recherches d'adresse. Réessayez dans quelques minutes.", results: [] }, 429);
    }

    let results: Suggestion[] = [];
    try { results = await viaGeoplateforme(q, max); } catch (e) { console.error("geocode: Géoplateforme", e); }
    if (results.length === 0 && googleKey
        && await permis(`geocode-google:${ip}`, 20, 600) && await permis("geocode-google:site", 300, 86400)) {
      results = await viaGoogle(q, googleKey, max);
    }
    if (results.length === 0 && await permis("geocode-nominatim:site", 1, 1)) results = await viaNominatim(q, max);

    if (results.length) {
      if (memoire.size > 2000) memoire.clear();
      memoire.set(cleMemoire, { r: results, t: Date.now() });
    }
    return json({ results });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return json({ error: message, results: [] }, 500);
  }
});
