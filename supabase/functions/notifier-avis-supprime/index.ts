import { createClient } from "npm:@supabase/supabase-js@2.57.4";

// Fonction autonome (30/11/2026, migration 94) — prévient l'auteur d'un avis supprimé par
// un admin, avec le motif (Code de la consommation, art. L111-7-2 et D111-18).
//
// Appelée par le navigateur de l'admin juste après admin_supprimer_avis ou
// admin_reinitialiser_avis, avec { avisIds: string[], motif: string }.
// Garde-fous : admin avec double authentification uniquement ; un seul e-mail par avis
// (date gardée dans avis_supprimes.auteur_informe_le) ; le texte de l'avis n'est pas renvoyé
// en entier (début seulement). Vérification JWT : ACTIVÉE.
// Secret utilisé : RESEND_API_KEY (déjà en place).

const SITE = "https://passnavigay.com";
const CONTACT = "kevin.lion@passnavigay.com";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}

function echapper(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
}

function aal2(authHeader: string): boolean {
  try {
    const part = authHeader.slice(7).split(".")[1];
    const b64 = part.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(part.length / 4) * 4, "=");
    return JSON.parse(atob(b64)).aal === "aal2";
  } catch {
    return false;
  }
}

// Motifs proposés dans l'admin (mêmes clés que src/lib/avis.ts).
const MOTIFS: Record<string, string> = {
  faux_avis: "faux avis ou avis malveillant",
  haine: "propos haineux ou discriminatoires",
  harcelement: "harcèlement ou menaces",
  contenu_sexuel: "contenu sexuel explicite",
  donnees_personnelles: "divulgation d'informations personnelles",
  hors_sujet: "avis hors sujet ou publicitaire",
  autre: "non-respect des conditions d'utilisation",
  reinitialisation: "remise à zéro des avis de l'établissement (par exemple après un changement de gérant ou d'activité)",
};

const dateLongue = (d: Date) => d.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris", dateStyle: "long" });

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
    const { data: me } = await svc.from("profiles").select("is_admin").eq("id", auth.user.id).maybeSingle();
    if (!me?.is_admin || !aal2(authHeader)) return json({ error: "Accès refusé" }, 403);

    const body = await req.json().catch(() => ({}));
    const ids: string[] = Array.isArray(body.avisIds) ? body.avisIds.filter((x: unknown) => typeof x === "string").slice(0, 200) : [];
    const motifCle = typeof body.motif === "string" && MOTIFS[body.motif] ? body.motif : "autre";
    if (!ids.length) return json({ error: "avisIds requis" }, 400);

    const resendKey = Deno.env.get("RESEND_API_KEY");
    if (!resendKey) return json({ error: "RESEND_API_KEY manquant" }, 500);

    let envoyes = 0, ignores = 0, echecs = 0;
    for (const id of ids) {
      // Réservation : un seul e-mail par avis, même si la fonction est appelée deux fois.
      const { data: lignes } = await svc.from("avis_supprimes")
        .update({ auteur_informe_le: new Date().toISOString(), motif_detail: motifCle })
        .eq("id", id).is("auteur_informe_le", null)
        .select("id, user_id, establishment_id, comment, created_at");
      const avis = lignes?.[0];
      if (!avis?.user_id) { ignores++; continue; }
      const [{ data: profil }, { data: fiche }] = await Promise.all([
        svc.from("profiles").select("email, prenom").eq("id", avis.user_id).maybeSingle(),
        avis.establishment_id
          ? svc.from("establishments").select("name").eq("id", avis.establishment_id).maybeSingle()
          : Promise.resolve({ data: null }),
      ]);
      if (!profil?.email) { ignores++; continue; }   // compte supprimé entre-temps

      const nomFiche = fiche?.name ? echapper(fiche.name) : "un établissement";
      const extrait = (avis.comment || "").trim();
      const html = `<p>Bonjour${profil.prenom ? " " + echapper(profil.prenom) : ""},</p>
<p>Ton avis sur <strong>${nomFiche}</strong>${avis.created_at ? `, publié le ${dateLongue(new Date(avis.created_at))},` : ""}
a été retiré par l'équipe Pass Navigay.</p>
<p><strong>Motif :</strong> ${MOTIFS[motifCle]}.</p>
${extrait ? `<p style="color:#666">Début de ton avis : « ${echapper(extrait.slice(0, 200))}${extrait.length > 200 ? "…" : ""} »</p>` : ""}
<p>Les règles applicables aux avis figurent dans nos <a href="${SITE}/legal/cgu">conditions d'utilisation</a>.
Si tu penses qu'il s'agit d'une erreur, réponds-nous à <a href="mailto:${CONTACT}">${CONTACT}</a>.</p>`;
      let ok = false;
      try {
        const r = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${resendKey}` },
          body: JSON.stringify({ from: "Pass Navigay <bonjour@passnavigay.com>", to: [profil.email], subject: "Ton avis a été retiré", html }),
        });
        ok = r.ok;
        if (!r.ok) console.error("notifier-avis-supprime: Resend", r.status);
      } catch (e) {
        console.error("notifier-avis-supprime: réseau", e instanceof Error ? e.message : e);
      }
      if (ok) {
        envoyes++;
      } else {
        echecs++;
        await svc.from("avis_supprimes").update({ auteur_informe_le: null }).eq("id", id);
      }
    }
    return json({ success: echecs === 0, envoyes, ignores, echecs }, echecs ? 502 : 200);
  } catch (err) {
    console.error("notifier-avis-supprime:", err instanceof Error ? err.message : err);
    return json({ error: "Erreur" }, 500);
  }
});
