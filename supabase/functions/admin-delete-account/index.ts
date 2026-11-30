import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient, type User } from "npm:@supabase/supabase-js@2.57.4";
import Stripe from "npm:stripe@14.14.0";

// Suppression complète d'un compte (admin uniquement) : supprime l'utilisateur
// d'authentification, ce qui cascade sur le profil et tout ce qui lui est rattaché
// (établissements, avis, favoris, messages, usages de promo).
//
// 30/11/2026 (décision Kévin) : AVANT la suppression, les abonnements Stripe en cours
// sont arrêtés IMMÉDIATEMENT, sans remboursement automatique (comme delete-account) :
//   - abonnements Premium du membre (son client Stripe) ;
//   - abonnements Pro des établissements qu'il possède (supprimés avec lui).
// Si Stripe échoue, RIEN n'est supprimé : l'admin voit l'erreur et peut réessayer.
// Un remboursement éventuel reste à faire à la main dans Stripe.
//
// 30/11/2026 (CGU, article 4) : si l'admin indique un motif (suppression pour manquement,
// ex. depuis Admin → Signalements → Avis signalés), le membre est prévenu par e-mail, avec
// le motif, après la suppression. Sans motif (demande du membre, compte de test) : pas d'e-mail.
//
// Fonction autonome (pas d'import ../_shared) : redéployable depuis le tableau de bord.

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

// Abonnements qui peuvent encore donner lieu à un prélèvement.
const LIVE_STATUSES = new Set(["active", "trialing", "past_due", "unpaid"]);

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

async function getAuthenticatedUser(req: Request): Promise<User | null> {
  const authHeader = req.headers.get("Authorization");
  if (!authHeader || !authHeader.startsWith("Bearer ")) return null;
  const client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data, error } = await client.auth.getUser();
  if (error || !data.user) return null;
  return data.user;
}

// Double authentification : la session de l'appelant doit être de niveau « aal2 ».
// À appeler APRÈS getAuthenticatedUser (qui vérifie la signature du jeton).
function hasAal2(req: Request): boolean {
  const authHeader = req.headers.get("Authorization") ?? "";
  if (!authHeader.startsWith("Bearer ")) return false;
  try {
    const part = authHeader.slice(7).split(".")[1];
    const b64 = part.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(part.length / 4) * 4, "=");
    return JSON.parse(atob(b64)).aal === "aal2";
  } catch {
    return false;
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    const user = await getAuthenticatedUser(req);
    if (!user) return jsonResponse({ error: "Non authentifié" }, 401);

    const svc = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

    // Vérifie que l'appelant est admin (côté serveur, jamais côté client).
    const { data: me } = await svc.from("profiles").select("is_admin").eq("id", user.id).maybeSingle();
    if (!me?.is_admin || !hasAal2(req)) return jsonResponse({ error: "Accès refusé" }, 403);

    const { userId, motif } = await req.json().catch(() => ({}));
    if (!userId || typeof userId !== "string") {
      return jsonResponse({ error: "userId requis" }, 400);
    }
    if (userId === user.id) {
      return jsonResponse({ error: "Vous ne pouvez pas supprimer votre propre compte." }, 400);
    }

    // 1. Abonnements Stripe à arrêter (membre + établissements possédés).
    const { data: profile } = await svc
      .from("profiles").select("stripe_customer_id").eq("id", userId).maybeSingle();
    const { data: ests } = await svc
      .from("establishments").select("stripe_subscription_id").eq("owner_id", userId);
    const estSubIds = (ests ?? [])
      .map((e) => e.stripe_subscription_id as string | null)
      .filter((id): id is string => !!id);

    const needsStripe = !!profile?.stripe_customer_id || estSubIds.length > 0;
    if (needsStripe) {
      const stripeKey = Deno.env.get("STRIPE_SECRET_KEY");
      if (!stripeKey) {
        return jsonResponse({ error: "Paiements non configurés (STRIPE_SECRET_KEY) : rien n'a été supprimé." }, 500);
      }
      const stripe = new Stripe(stripeKey, { apiVersion: "2023-10-16" });

      try {
        const toCancel = new Set<string>();
        for (const id of estSubIds) {
          try {
            const s = await stripe.subscriptions.retrieve(id);
            if (LIVE_STATUSES.has(s.status)) toCancel.add(s.id);
          } catch { /* abonnement introuvable chez Stripe : rien à arrêter */ }
        }
        if (profile?.stripe_customer_id) {
          const list = await stripe.subscriptions.list({ customer: profile.stripe_customer_id, status: "all", limit: 100 });
          for (const s of list.data) if (LIVE_STATUSES.has(s.status)) toCancel.add(s.id);
        }
        // Arrêt immédiat, sans prorata ni facture finale.
        for (const id of toCancel) {
          await stripe.subscriptions.cancel(id, { prorate: false, invoice_now: false });
        }
      } catch (e) {
        console.error("admin-delete-account: échec arrêt abonnement", e);
        return jsonResponse({
          error: "Impossible d'arrêter l'abonnement Stripe de ce membre : rien n'a été supprimé. Réessayez plus tard.",
        }, 502);
      }
    }

    // Adresse e-mail lue AVANT la suppression (pour prévenir le membre d'une sanction).
    const motifTexte = typeof motif === "string" ? motif.trim().slice(0, 300) : "";
    const { data: cible } = motifTexte
      ? await svc.from("profiles").select("email, prenom").eq("id", userId).maybeSingle()
      : { data: null };

    // 2. Suppression du compte (cascade sur le profil et ses données).
    const { error } = await svc.auth.admin.deleteUser(userId);
    if (error) return jsonResponse({ error: error.message }, 500);

    // 3. Information du membre (suppression pour manquement uniquement).
    let informe = false;
    const resendKey = Deno.env.get("RESEND_API_KEY");
    if (motifTexte && cible?.email && resendKey) {
      const esc = (t: string) => t.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
      try {
        const r = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${resendKey}` },
          body: JSON.stringify({
            from: "Pass Navigay <bonjour@passnavigay.com>",
            to: [cible.email],
            subject: "Ton compte Pass Navigay a été supprimé",
            html: `<p>Bonjour${cible.prenom ? " " + esc(cible.prenom) : ""},</p>
<p>Ton compte Pass Navigay a été supprimé par l'équipe, pour le motif suivant : <strong>${esc(motifTexte)}</strong>.</p>
<p>Conformément à nos <a href="https://passnavigay.com/legal/cgu">conditions d'utilisation</a> (articles 4 et 6),
cette suppression pour manquement grave intervient sans remboursement de la période d'abonnement en cours ;
ton abonnement éventuel a été arrêté et aucun nouveau paiement ne sera prélevé.</p>
<p>Tu peux contester cette décision en écrivant à <a href="mailto:kevin.lion@passnavigay.com">kevin.lion@passnavigay.com</a>.</p>`,
          }),
        });
        informe = r.ok;
        if (!r.ok) console.error("admin-delete-account: Resend", r.status);
      } catch (e) {
        console.error("admin-delete-account: e-mail", e instanceof Error ? e.message : e);
      }
    }

    return jsonResponse({ success: true, informe });
  } catch (err) {
    return jsonResponse({ error: err instanceof Error ? err.message : "Erreur" }, 500);
  }
});
