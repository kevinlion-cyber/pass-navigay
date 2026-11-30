import { createClient } from "npm:@supabase/supabase-js@2.57.4";

// Fonction autonome (30/11/2026, migration 95) — annonce des nouvelles CGU par e-mail,
// au moins 30 jours avant leur entrée en vigueur (CGU, article 10).
//
// Lancée par un admin (double authentification) depuis Admin → Contenu légal, avec
// { version: "AAAA-MM-JJ" (date d'entrée en vigueur), test?: true }.
//   - test : un seul e-mail, à l'adresse de l'admin, pour vérifier le rendu ;
//   - sinon : jusqu'à 90 comptes par appel (l'admin relance jusqu'à ce qu'il n'en reste plus).
// Un seul e-mail par compte et par version (annonces_cgu_envois). Tutoiement pour les
// membres, vouvoiement pour les comptes pros. Vérification JWT : ACTIVÉE.
// Secret utilisé : RESEND_API_KEY (déjà en place).

const SITE = "https://passnavigay.com";
const CONTACT = "kevin.lion@passnavigay.com";
const PAR_APPEL = 90;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
const echapper = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

function aal2(authHeader: string): boolean {
  try {
    const part = authHeader.slice(7).split(".")[1];
    const b64 = part.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(part.length / 4) * 4, "=");
    return JSON.parse(atob(b64)).aal === "aal2";
  } catch {
    return false;
  }
}

function contenu(pro: boolean, prenom: string | null, date: string) {
  const bonjour = `Bonjour${prenom ? " " + echapper(prenom) : ""},`;
  const lien = `<a href="${SITE}/legal/cgu">${pro ? "Consulter" : "Lire"} les nouvelles conditions d'utilisation</a>`;
  const points = `<ul>
<li>les règles sur les avis : modération, signalement par l'établissement, et avis publiés sans pseudo ni photo sur les fiches Coquin 18+ ;</li>
<li>le droit de rétractation de 14 jours, le rappel par e-mail avant le renouvellement d'un abonnement annuel et la résiliation en quelques clics ;</li>
<li>les étapes en cas de manquement (avertissement, puis suspension ou suppression, avec possibilité de contester) ;</li>
<li>la médiation de la consommation et le règlement des litiges.</li>
</ul>`;
  const html = pro
    ? `<p>${bonjour}</p>
<p>Nous mettons à jour les conditions générales d'utilisation de Pass Navigay. Elles s'appliqueront à partir du <strong>${date}</strong>.</p>
<p>Les principaux changements portent sur :</p>${points}
<p>${lien}</p>
<p>Si vous n'acceptez pas ces nouvelles conditions, vous pouvez supprimer votre compte et résilier votre abonnement sans frais avant cette date. Si vous continuez à utiliser le service après le ${date}, les nouvelles conditions s'appliqueront.</p>
<p>Une question ? Écrivez-nous à <a href="mailto:${CONTACT}">${CONTACT}</a>.</p>`
    : `<p>${bonjour}</p>
<p>On met à jour les conditions d'utilisation de Pass Navigay. Elles s'appliqueront à partir du <strong>${date}</strong>.</p>
<p>Les principaux changements portent sur :</p>${points}
<p>${lien}</p>
<p>Si tu n'acceptes pas ces nouvelles conditions, tu peux supprimer ton compte et résilier ton abonnement sans frais avant cette date. Si tu continues à utiliser le service après le ${date}, les nouvelles conditions s'appliqueront.</p>
<p>Une question ? Écris-nous à <a href="mailto:${CONTACT}">${CONTACT}</a>.</p>`;
  return { sujet: `Nos conditions d'utilisation évoluent le ${date}`, html };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 200, headers: corsHeaders });
  try {
    const authHeader = req.headers.get("Authorization") ?? "";
    if (!authHeader.startsWith("Bearer ")) return json({ error: "Non authentifié" }, 401);
    const url = Deno.env.get("SUPABASE_URL")!;
    const userClient = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: authHeader } } });
    const { data: auth } = await userClient.auth.getUser();
    if (!auth?.user) return json({ error: "Non authentifié" }, 401);
    const svc = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { data: me } = await svc.from("profiles").select("is_admin, email, prenom").eq("id", auth.user.id).maybeSingle();
    if (!me?.is_admin || !aal2(authHeader)) return json({ error: "Accès refusé" }, 403);

    const body = await req.json().catch(() => ({}));
    const version = typeof body.version === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.version) ? body.version : null;
    if (!version) return json({ error: "Date d'entrée en vigueur invalide" }, 400);
    const dateFr = new Date(`${version}T12:00:00Z`).toLocaleDateString("fr-FR", { timeZone: "Europe/Paris", dateStyle: "long" });

    const resendKey = Deno.env.get("RESEND_API_KEY");
    if (!resendKey) return json({ error: "RESEND_API_KEY manquant" }, 500);
    const envoyer = async (emails: { to: string[]; subject: string; html: string }[]) => {
      const r = await fetch("https://api.resend.com/emails/batch", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${resendKey}` },
        body: JSON.stringify(emails.map((e) => ({ from: "Pass Navigay <bonjour@passnavigay.com>", ...e }))),
      });
      if (!r.ok) console.error("annonce-cgu: Resend", r.status, (await r.text()).slice(0, 200));
      return r.ok;
    };

    // Essai : un seul e-mail, à l'admin.
    if (body.test === true) {
      const adresse = me.email || auth.user.email;
      if (!adresse) return json({ error: "Pas d'adresse e-mail sur votre compte" }, 400);
      const { sujet, html } = contenu(false, me.prenom, dateFr);
      const ok = await envoyer([{ to: [adresse], subject: `[ESSAI] ${sujet}`, html }]);
      return json({ success: ok, test: true }, ok ? 200 : 502);
    }

    // Comptes pas encore prévenus pour cette version.
    const { data: deja } = await svc.from("annonces_cgu_envois").select("profile_id").eq("version", version);
    const exclus = new Set((deja ?? []).map((d) => d.profile_id as string));
    const { data: profils, error } = await svc.from("profiles")
      .select("id, email, prenom, account_type")
      .not("email", "is", null)
      .order("created_at", { ascending: true })
      .limit(5000);
    if (error) throw error;
    const restantsTous = (profils ?? []).filter((p) => !exclus.has(p.id) && p.email);
    const lot = restantsTous.slice(0, PAR_APPEL);
    if (!lot.length) return json({ success: true, envoyes: 0, restants: 0 });

    const ok = await envoyer(lot.map((p) => {
      const { sujet, html } = contenu(p.account_type === "pro", p.prenom, dateFr);
      return { to: [p.email as string], subject: sujet, html };
    }));
    if (!ok) return json({ error: "Envoi impossible pour ce lot, réessayez." }, 502);
    await svc.from("annonces_cgu_envois").insert(lot.map((p) => ({ profile_id: p.id, version })));
    return json({ success: true, envoyes: lot.length, restants: restantsTous.length - lot.length });
  } catch (err) {
    console.error("annonce-cgu:", err instanceof Error ? err.message : err);
    return json({ error: "Erreur" }, 500);
  }
});
