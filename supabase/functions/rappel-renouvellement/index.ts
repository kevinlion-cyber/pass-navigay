import Stripe from "npm:stripe@14.14.0";
import { createClient } from "npm:@supabase/supabase-js@2.57.4";

// Fonction autonome (30/11/2026, migration 94) — rappel avant renouvellement d'un abonnement
// Premium ANNUEL (Code de la consommation, art. L215-1) : e-mail envoyé entre 3 mois et
// 1 mois avant l'échéance, avec la date, le prix et le moyen de ne pas renouveler.
//
// Appelée chaque matin par pg_cron (pn-rappel-renouvellement) avec l'en-tête x-pn-cron,
// vérifié par pn_verifier_secret_rappels. Vérification JWT : DÉSACTIVÉE (pas d'utilisateur).
// Pour chaque candidat, l'abonnement est relu chez Stripe : pas d'e-mail si une résiliation
// est déjà programmée. Une trace de chaque envoi est gardée 5 ans (rappels_renouvellement).
// Secrets utilisés : RESEND_API_KEY, STRIPE_SECRET_KEY (déjà en place).

const SITE = "https://passnavigay.com";
const CONTACT = "kevin.lion@passnavigay.com";

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

function echapper(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
}

const dateLongue = (d: Date) => d.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris", dateStyle: "long" });
const euros = (c: number) => (c / 100).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

async function envoyerEmail(cle: string, to: string, sujet: string, html: string): Promise<boolean> {
  try {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${cle}` },
      body: JSON.stringify({ from: "Pass Navigay <bonjour@passnavigay.com>", to: [to], subject: sujet, html }),
    });
    if (!r.ok) console.error("rappel-renouvellement: Resend", r.status);
    return r.ok;
  } catch (e) {
    console.error("rappel-renouvellement: Resend", e instanceof Error ? e.message : e);
    return false;
  }
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ error: "Méthode non autorisée" }, 405);
  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const svc = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { data: ok } = await svc.rpc("pn_verifier_secret_rappels", { p_secret: req.headers.get("x-pn-cron") ?? "" });
    if (ok !== true) return json({ error: "Accès refusé" }, 403);

    const resendKey = Deno.env.get("RESEND_API_KEY");
    const stripeKey = Deno.env.get("STRIPE_SECRET_KEY");
    if (!resendKey || !stripeKey) return json({ error: "RESEND_API_KEY ou STRIPE_SECRET_KEY manquant" }, 500);
    const stripe = new Stripe(stripeKey, { apiVersion: "2023-10-16" });

    const { data: candidats, error } = await svc.rpc("pn_rappels_renouvellement_candidats", { p_max: 100 });
    if (error) throw error;

    let envoyes = 0, ignores = 0, echecs = 0;
    for (const c of (candidats ?? []) as { profile_id: string; email: string; prenom: string | null; stripe_customer_id: string; periode_fin: string }[]) {
      // Abonnement annuel actif, qui sera bien renouvelé (pas de résiliation programmée).
      const subs = await stripe.subscriptions.list({ customer: c.stripe_customer_id, status: "active", limit: 10 });
      const sub = subs.data.find((s) =>
        !s.cancel_at_period_end && !s.cancel_at &&
        s.items.data[0]?.price?.recurring?.interval === "year");
      if (!sub) { ignores++; continue; }
      const fin = new Date(sub.current_period_end * 1000);
      const jours = (fin.getTime() - Date.now()) / 86_400_000;
      if (jours < 31 || jours > 92) { ignores++; continue; }   // hors de la fenêtre légale (1 à 3 mois)
      const montant = sub.items.data[0]?.price?.unit_amount ?? null;

      // Réservation avant l'envoi : jamais deux e-mails pour la même échéance.
      const { data: reserve, error: e1 } = await svc.from("rappels_renouvellement")
        .insert({ profile_id: c.profile_id, periode_fin: fin.toISOString(), montant_centimes: montant })
        .select("profile_id");
      if (e1 || !reserve?.length) { ignores++; continue; }

      const prenom = c.prenom ? ` ${echapper(c.prenom)}` : "";
      const prix = montant != null ? `${euros(montant)} € TTC` : "le tarif annuel en vigueur";
      const html = `<p>Bonjour${prenom},</p>
<p>Ton abonnement <strong>Pass Navigay Premium annuel</strong> sera renouvelé automatiquement le
<strong>${dateLongue(fin)}</strong>, pour <strong>${prix}</strong>.</p>
<p>Tu souhaites continuer ? Tu n'as rien à faire.</p>
<p>Tu ne souhaites pas le renouveler ? Tu peux le résilier en quelques clics depuis ton profil avant cette date :
tu gardes ton accès Premium jusqu'au ${dateLongue(fin)}, et aucun nouveau paiement ne sera prélevé.</p>
<p><a href="${SITE}/profil/parametres">Gérer mon abonnement</a></p>
<p>Une question ? Écris-nous à <a href="mailto:${CONTACT}">${CONTACT}</a>.</p>
<p style="color:#888;font-size:12px">Cet e-mail t'est envoyé en application de l'article L215-1 du Code de la consommation.</p>`;
      const envoye = await envoyerEmail(resendKey, c.email, `Ton abonnement Premium sera renouvelé le ${dateLongue(fin)}`, html);
      if (envoye) {
        envoyes++;
      } else {
        echecs++;
        // Échec : on libère la réservation pour que l'envoi soit retenté le lendemain.
        await svc.from("rappels_renouvellement").delete().eq("profile_id", c.profile_id).eq("periode_fin", fin.toISOString());
      }
    }
    console.log(`rappel-renouvellement: ${envoyes} envoyé(s), ${ignores} ignoré(s), ${echecs} échec(s)`);
    return json({ success: true, envoyes, ignores, echecs });
  } catch (err) {
    console.error("rappel-renouvellement:", err instanceof Error ? err.message : err);
    return json({ error: "Erreur" }, 500);
  }
});
