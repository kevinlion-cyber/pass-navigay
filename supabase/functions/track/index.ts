import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.57.4";

// Fichier autonome (29/11/2026) : déployable depuis l'éditeur du tableau de bord Supabase.
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};
function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}
function serviceClient() {
  return createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
}

// Audit externe A19 (29/11/2026) :
//   - taille limitée (requête 8 Ko, détails de l'événement 2 Ko) ;
//   - débit limité : 300 événements par adresse IP et 150 par session, par 10 minutes ;
//   - le lien avec un compte (user_id) n'est retenu que s'il correspond au compte réellement
//     connecté (jeton vérifié) : on ne peut plus attribuer des visites à quelqu'un d'autre.
async function compteConnecte(req: Request): Promise<string | null> {
  const h = req.headers.get("Authorization") || "";
  if (!h.startsWith("Bearer ")) return null;
  const client = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: h } },
  });
  const { data } = await client.auth.getUser();
  return data.user?.id ?? null;
}
async function permis(svc: ReturnType<typeof serviceClient>, cle: string, max: number, secondes: number) {
  const { data, error } = await svc.rpc("pn_limite", { p_cle: cle, p_max: max, p_secondes: secondes });
  return error ? true : data === true;
}

// Module 5 : capture analytics first-party (PUBLIC, --no-verify-jwt).
// Le client anon envoie un événement ; on l'insère + on met à jour l'agrégat
// de session (identity). Écriture via service role (les tables sont RLS-locked).
// Best-effort : ne jamais faire échouer côté client (renvoie toujours 200).

// Liste blanche des noms d'événements (refuse tout le reste = anti-pollution).
const ALLOWED = new Set<string>([
  "page_view",
  "search",
  "establishment_view",
  "event_view",
  "promo_view",
  "claim_start",
  "claim_submit",
  "register_start",
  "register_complete",
  "premium_view",
  "pro_view",
  "outbound_click",
]);

function host(url: string | null | undefined): string | null {
  if (!url) return null;
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return null; }
}

// Robots & aperçus de liens : exclus des analytics (sinon audience gonflée sur un annuaire public).
const BOT_RE = /bot|crawl|spider|slurp|bingpreview|facebookexternalhit|facebot|embedly|quora|pinterest|redditbot|vkshare|whatsapp|telegram|slackbot|discordbot|linkedinbot|twitterbot|preview|headless|phantom|lighthouse|gtmetrix|pingdom|uptime|semrush|ahrefs|dataforseo|mj12|dotbot|petalbot|yandex|baiduspider|python-requests|axios\/|curl\/|wget|node-fetch|go-http|okhttp|java\//i;

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 200, headers: corsHeaders });
  try {
    const taille = Number(req.headers.get("content-length") || 0);
    if (taille > 8192) return jsonResponse({ ok: false }, 200);
    const brut = await req.text();
    if (brut.length > 8192) return jsonResponse({ ok: false }, 200);
    let body: Record<string, any> = {};
    try { body = JSON.parse(brut); } catch { body = {}; }
    const sid = typeof body.session_id === "string" ? body.session_id.slice(0, 64) : "";
    const name = typeof body.name === "string" ? body.name : "";
    if (!sid || !ALLOWED.has(name)) return jsonResponse({ ok: false }, 200);

    const svc = serviceClient();
    const ip = (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "inconnue";
    if (!(await permis(svc, `track-ip:${ip}`, 300, 600)) || !(await permis(svc, `track-session:${sid}`, 150, 600))) {
      return jsonResponse({ ok: false, limite: true }, 200);
    }
    const now = new Date().toISOString();
    const isPV = name === "page_view";

    // UUID d'établissement seulement si ça ressemble à un UUID (sinon null).
    const estId = typeof body.establishment_id === "string" && /^[0-9a-f-]{36}$/i.test(body.establishment_id)
      ? body.establishment_id : null;
    // Le navigateur n'envoie user_id que si le membre a accepté les statistiques ;
    // on ne le garde que s'il correspond au compte connecté.
    const demande = typeof body.user_id === "string" && /^[0-9a-f-]{36}$/i.test(body.user_id) ? body.user_id : null;
    const userId = demande && (await compteConnecte(req)) === demande ? demande : null;
    const details = body.payload && typeof body.payload === "object" && !Array.isArray(body.payload)
      && JSON.stringify(body.payload).length <= 2048 ? body.payload : {};

    const utm = {
      source: typeof body.utm_source === "string" ? body.utm_source.slice(0, 120) : null,
      medium: typeof body.utm_medium === "string" ? body.utm_medium.slice(0, 120) : null,
      campaign: typeof body.utm_campaign === "string" ? body.utm_campaign.slice(0, 120) : null,
    };
    const referrer = typeof body.referrer === "string" ? body.referrer.slice(0, 300) : null;
    const country = req.headers.get("x-country") || req.headers.get("cf-ipcountry") || null;
    const ua = (req.headers.get("user-agent") || "").slice(0, 300);
    if (!ua || BOT_RE.test(ua)) return jsonResponse({ ok: false, bot: true }, 200);

    // 1) Événement brut.
    await svc.from("analytics_events").insert({
      session_id: sid,
      name,
      path: typeof body.path === "string" ? body.path.slice(0, 300) : null,
      establishment_id: estId,
      user_id: userId,
      payload: details,
      referrer,
      utm_source: utm.source,
      utm_medium: utm.medium,
      utm_campaign: utm.campaign,
      created_at: now,
    });

    // 2) Agrégat de session (attribution 1er contact : referrer/utm posés à l'insert seulement).
    const { data: existing } = await svc.from("analytics_identities")
      .select("session_id, page_views").eq("session_id", sid).maybeSingle();
    if (existing) {
      await svc.from("analytics_identities").update({
        last_seen: now,
        page_views: (existing.page_views || 0) + (isPV ? 1 : 0),
        ...(userId ? { user_id: userId } : {}),
      }).eq("session_id", sid);
    } else {
      await svc.from("analytics_identities").insert({
        session_id: sid,
        user_id: userId,
        first_seen: now,
        last_seen: now,
        referrer,
        utm_source: utm.source,
        utm_medium: utm.medium,
        utm_campaign: utm.campaign,
        country,
        user_agent: ua,
        page_views: isPV ? 1 : 0,
      });
    }

    return jsonResponse({ ok: true, source: host(referrer) }, 200);
  } catch {
    // Best-effort : ne jamais casser le client.
    return jsonResponse({ ok: false }, 200);
  }
});
