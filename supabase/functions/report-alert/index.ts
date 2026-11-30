import { createClient } from "npm:@supabase/supabase-js@2.57.4";

// Alerte email à l'équipe quand un membre en signale un autre (E4, 24/11/2026),
// ou quand un gérant signale un avis (30/11/2026, migration 93 : { avisReportId }).
// Appelée par le navigateur du signaleur juste après report_member() / signaler_avis().
// Garde-fous : seul l'auteur du signalement peut déclencher l'alerte, une seule
// fois par signalement ; l'email ne contient ni message ni donnée sensible, juste
// le motif et un lien vers l'admin.
// Secret requis : ADMIN_ALERT_EMAIL (adresse qui reçoit les alertes) + RESEND_API_KEY.
// Fichier autonome : peut être déployé depuis l'éditeur du tableau de bord Supabase.

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

const MOTIFS_AVIS: Record<string, string> = {
  faux_avis: "Faux avis ou avis malveillant",
  haine: "Propos haineux ou discriminatoires",
  harcelement: "Harcèlement ou menaces",
  contenu_sexuel: "Contenu sexuel explicite",
  donnees_personnelles: "Informations personnelles divulguées",
  hors_sujet: "Hors sujet ou publicité",
  autre: "Autre",
};

const REASONS: Record<string, string> = {
  harcelement: "Harcèlement ou intimidation",
  contenu_sexuel: "Contenu sexuel non sollicité",
  faux_profil: "Faux profil ou arnaque",
  haine: "Propos haineux ou discriminatoires",
  mineur: "Personne possiblement mineure",
  autre: "Autre",
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 200, headers: corsHeaders });

  try {
    const authHeader = req.headers.get("Authorization") ?? "";
    if (!authHeader.startsWith("Bearer ")) return json({ error: "Non authentifié" }, 401);
    const url = Deno.env.get("SUPABASE_URL")!;
    const userClient = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: auth } = await userClient.auth.getUser();
    if (!auth?.user) return json({ error: "Non authentifié" }, 401);

    const corps = await req.json().catch(() => ({}));
    const estAvis = typeof corps.avisReportId === "string";
    const reportId = estAvis ? corps.avisReportId : corps.reportId;
    if (typeof reportId !== "string") return json({ error: "reportId requis" }, 400);
    const table = estAvis ? "signalements_avis" : "user_reports";

    const svc = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { data: report } = estAvis
      ? await svc.from(table).select("id, reporter_id, reason:motif, alerted_at, created_at").eq("id", reportId).maybeSingle()
      : await svc.from(table).select("id, reporter_id, reason, context, alerted_at, created_at").eq("id", reportId).maybeSingle();
    if (!report || report.reporter_id !== auth.user.id) return json({ error: "Signalement introuvable" }, 404);
    if (report.alerted_at) return json({ success: true, skipped: "already_alerted" });

    const to = Deno.env.get("ADMIN_ALERT_EMAIL");
    const resendKey = Deno.env.get("RESEND_API_KEY");
    if (!to || !resendKey) {
      console.error("report-alert: ADMIN_ALERT_EMAIL ou RESEND_API_KEY manquant");
      return json({ success: true, skipped: "not_configured" });
    }

    // Réservé avant l'envoi, en une seule opération : si deux appels arrivent en même temps,
    // un seul obtient la ligne (l'autre ne trouve plus alerted_at vide) — pas de double e-mail.
    const { data: reserve } = await svc.from(table)
      .update({ alerted_at: new Date().toISOString() })
      .eq("id", report.id).is("alerted_at", null)
      .select("id");
    if (!reserve?.length) return json({ success: true, skipped: "already_alerted" });

    const site = Deno.env.get("PUBLIC_SITE_URL") || "https://passnavigay.com";
    const reason = (estAvis ? MOTIFS_AVIS[report.reason] : REASONS[report.reason]) ?? report.reason;
    const where = report.context === "conversation" ? "depuis une conversation" : "depuis un profil";
    const urgent = report.reason === "mineur" || report.reason === "harcelement";
    const phrase = estAvis
      ? "Un établissement vient de signaler un avis laissé sur sa fiche."
      : `Un membre vient d'en signaler un autre ${where}.`;
    // Jusqu'à 3 essais (panne passagère de Resend). En cas d'échec définitif, le signalement
    // est remis « non alerté » pour qu'un nouvel appel puisse renvoyer l'alerte
    // (audit externe A14 : avant, il était marqué alerté même si l'e-mail n'était jamais parti).
    const envoyer = () => fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${resendKey}` },
      body: JSON.stringify({
        from: "Pass Navigay <bonjour@passnavigay.com>",
        to: [to],
        subject: `${urgent ? "[URGENT] " : ""}${estAvis ? "Avis signalé" : "Nouveau signalement"} : ${reason}`,
        html: `<p>${phrase}</p>
<p><strong>Motif :</strong> ${reason}</p>
<p><a href="${site}/admin/signalements${estAvis ? "?onglet=avis" : ""}">Ouvrir les signalements dans l'administration</a></p>
<p style="color:#888;font-size:12px">Par discrétion, cet email ne contient ni nom ni message.</p>`,
      }),
    });
    let res: Response | null = null;
    for (let essai = 0; essai < 3; essai++) {
      if (essai) await new Promise((r) => setTimeout(r, 800 * essai));
      try {
        res = await envoyer();
        if (res.ok || (res.status >= 400 && res.status < 500 && res.status !== 429)) break;
      } catch (e) {
        console.error("report-alert: réseau", e);
        res = null;
      }
    }
    if (!res?.ok) {
      console.error("report-alert: Resend", res?.status ?? "réseau");
      await svc.from(table).update({ alerted_at: null }).eq("id", report.id);
      return json({ error: "Envoi impossible" }, 502);
    }
    return json({ success: true });
  } catch (err) {
    console.error("report-alert:", err);
    return json({ error: "Erreur" }, 500);
  }
});
