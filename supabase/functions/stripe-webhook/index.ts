import Stripe from "npm:stripe@14.14.0";
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.57.4";

// Réception des événements Stripe (abonnements Premium membres et Pro établissements).
//
// Revu le 24/11/2026 (faille M4 de l'audit) :
//  - la date de fin d'accès vient de Stripe (fin de la période payée), au lieu
//    d'un calcul maison qui prolongeait un Pro mensuel d'un an et un Premium
//    annuel d'un mois ;
//  - si l'écriture en base échoue, on répond une erreur : Stripe réessaie
//    automatiquement (avant, il recevait « OK » et le client payait sans accès) ;
//  - nouvel événement géré : customer.subscription.updated (résiliation en fin
//    de période, impayé définitif, changement de formule).
//
// Événements à cocher dans Stripe : checkout.session.completed, invoice.paid,
// customer.subscription.updated, customer.subscription.deleted.
// Cette fonction doit être déployée SANS vérification JWT (Stripe n'en envoie
// pas) : la sécurité repose sur la signature Stripe, vérifiée ci-dessous.

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey, Stripe-Signature",
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

// Statuts pour lesquels l'accès reste ouvert (past_due = paiement en cours de relance).
const ACCESS_STATUSES = new Set(["active", "trialing", "past_due"]);

function periodEndIso(sub: Stripe.Subscription): string {
  // Selon la version d'API Stripe, la fin de période est sur l'abonnement ou sur sa ligne.
  const end = sub.current_period_end
    ?? (sub.items?.data?.[0] as unknown as { current_period_end?: number } | undefined)?.current_period_end;
  if (!end) throw new Error(`fin de période introuvable pour ${sub.id}`);
  return new Date(end * 1000).toISOString();
}

function intervalOf(sub: Stripe.Subscription): "monthly" | "yearly" {
  return sub.items.data[0]?.price?.recurring?.interval === "month" ? "monthly" : "yearly";
}

// Lève une erreur si l'écriture échoue : la réponse sera 500 et Stripe réessaiera.
function check(label: string, error: { message: string } | null) {
  if (error) throw new Error(`${label}: ${error.message}`);
}

// Applique l'état d'un abonnement à l'établissement ou au profil concerné.
// Page Admin → Santé (migration 91) : chaque événement reçu est noté (type, résultat,
// message d'erreur technique). Jamais bloquant : si le journal échoue, le paiement reste traité.
const EVENEMENTS_TRAITES = new Set([
  "checkout.session.completed", "invoice.paid", "customer.subscription.updated", "customer.subscription.deleted",
]);
async function journal(db: SupabaseClient, event: Stripe.Event, statut: "ok" | "erreur" | "ignore", erreur?: string) {
  try {
    const { error } = await db.from("evenements_stripe").upsert({
      id: event.id, type: event.type, statut, erreur: erreur ? erreur.slice(0, 500) : null,
      recu_le: new Date().toISOString(),
    });
    if (error) console.warn("stripe-webhook: journal", error.message);
  } catch (e) {
    console.warn("stripe-webhook: journal", e instanceof Error ? e.message : e);
  }
}

async function applySubscription(
  db: SupabaseClient,
  sub: Stripe.Subscription,
  hint: { establishmentId?: string | null; userId?: string | null } = {},
  stripe?: Stripe,
) {
  const customerId = typeof sub.customer === "string" ? sub.customer : sub.customer.id;
  let active = ACCESS_STATUSES.has(sub.status);

  // 1. Établissement : par l'id fourni au paiement, sinon par l'id d'abonnement enregistré.
  let estId = hint.establishmentId ?? null;
  if (!estId) {
    const { data: est, error } = await db
      .from("establishments").select("id").eq("stripe_subscription_id", sub.id).maybeSingle();
    check("lecture établissement", error);
    estId = est?.id ?? null;
  }
  // (Le destinataire est trouvé avec l'abonnement reçu ; l'éventuel remplaçant est choisi ensuite.)
  // Audit externe A07 (29/11/2026) : si cet abonnement s'arrête mais qu'un AUTRE abonnement
  // du même client est encore en cours (doublon, changement de formule…), c'est l'autre qui
  // compte : on ne coupe pas un accès encore payé.
  if (!active && stripe) {
    const autres = await stripe.subscriptions.list({ customer: customerId, status: "all", limit: 20 });
    const enCours = autres.data.find((x) => x.id !== sub.id && ACCESS_STATUSES.has(x.status));
    if (enCours) {
      console.warn(`stripe-webhook: ${sub.id} arrêté, mais ${enCours.id} est encore en cours pour ${customerId}`);
      sub = enCours;
      active = true;
    }
  }

  if (estId) {
    const update = active
      ? {
        is_pro: true,
        pro_expires_at: periodEndIso(sub),
        pro_billing_interval: intervalOf(sub),
        stripe_subscription_id: sub.id,
        stripe_customer_id: customerId,
      }
      : { is_pro: false, pro_expires_at: null, stripe_subscription_id: null };
    const { error } = await db.from("establishments").update(update).eq("id", estId);
    check("mise à jour établissement", error);
    return;
  }

  // 2. Membre Premium : par l'id fourni au paiement, sinon par le client Stripe enregistré.
  let query = db.from("profiles").update(
    active
      ? {
        is_premium: true,
        premium_expires_at: periodEndIso(sub),
        premium_billing_interval: intervalOf(sub),
        stripe_customer_id: customerId,
      }
      : { is_premium: false, premium_expires_at: null },
  );
  query = hint.userId ? query.eq("id", hint.userId) : query.eq("stripe_customer_id", customerId);
  const { error } = await query;
  check("mise à jour profil", error);
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  const stripeKey = Deno.env.get("STRIPE_SECRET_KEY");
  const webhookSecret = Deno.env.get("STRIPE_WEBHOOK_SECRET");
  if (!stripeKey || !webhookSecret) {
    console.error("stripe-webhook: STRIPE_SECRET_KEY ou STRIPE_WEBHOOK_SECRET manquant");
    return json({ error: "Stripe not configured" }, 500);
  }

  const stripe = new Stripe(stripeKey, { apiVersion: "2023-10-16" });
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  // Signature : seule protection de cette adresse publique. Version asynchrone,
  // celle prévue par Stripe pour l'environnement Deno des fonctions Supabase.
  const body = await req.text();
  const sig = req.headers.get("stripe-signature");
  if (!sig) return json({ error: "No signature" }, 400);

  let event: Stripe.Event;
  try {
    event = await stripe.webhooks.constructEventAsync(
      body, sig, webhookSecret, undefined, Stripe.createSubtleCryptoProvider(),
    );
  } catch (err) {
    console.error("stripe-webhook: signature invalide", err instanceof Error ? err.message : err);
    return json({ error: "Signature verification failed" }, 400);
  }

  try {
    switch (event.type) {
      case "checkout.session.completed": {
        const session = event.data.object as Stripe.Checkout.Session;
        if (!session.subscription) break;
        const sub = await stripe.subscriptions.retrieve(session.subscription as string);
        await applySubscription(db, sub, {
          establishmentId: session.metadata?.establishmentId ?? null,
          userId: session.metadata?.userId ?? null,
        }, stripe);
        // Deux abonnements en cours pour le même client = paiement en double : signalé dans
        // les journaux (le remboursement se décide à la main dans Stripe).
        const cust = typeof sub.customer === "string" ? sub.customer : sub.customer.id;
        const tous = await stripe.subscriptions.list({ customer: cust, status: "all", limit: 20 });
        const enCours = tous.data.filter((x) => ACCESS_STATUSES.has(x.status));
        if (enCours.length > 1) {
          console.error(`stripe-webhook: DOUBLON — ${enCours.length} abonnements en cours pour ${cust} : ${enCours.map((x) => x.id).join(", ")}`);
        }
        break;
      }

      case "invoice.paid": {
        // Renouvellement : on relit l'abonnement pour la nouvelle date de fin.
        // Selon la version d'API du webhook, l'abonnement est sur la facture
        // (anciennes versions) ou dans invoice.parent.subscription_details (2025+).
        const invoice = event.data.object as Stripe.Invoice & {
          parent?: { subscription_details?: { subscription?: string | { id: string } } };
        };
        const ref = invoice.subscription ?? invoice.parent?.subscription_details?.subscription;
        const subId = typeof ref === "string" ? ref : ref?.id;
        if (!subId) break;
        const sub = await stripe.subscriptions.retrieve(subId);
        await applySubscription(db, sub, {}, stripe);
        break;
      }

      case "customer.subscription.updated":
      case "customer.subscription.deleted": {
        // On relit l'abonnement avec la version d'API de ce code (le contenu de
        // l'événement dépend de la version choisie dans Stripe pour le webhook).
        const obj = event.data.object as Stripe.Subscription;
        const sub = await stripe.subscriptions.retrieve(obj.id);
        await applySubscription(db, sub, {}, stripe);
        break;
      }
    }
  } catch (err) {
    // Abonnement introuvable chez Stripe (supprimé, ou mauvais compte) : réessayer ne
    // changera rien. On note l'événement comme ignoré et on répond 200, sinon Stripe
    // le renvoie pendant 3 jours pour rien (test d'intrusion du 01/12/2026).
    if ((err as { code?: string })?.code === "resource_missing") {
      console.warn("stripe-webhook: objet introuvable chez Stripe, événement ignoré", event.type, event.id);
      await journal(db, event, "ignore", "resource_missing");
      return json({ received: true, ignored: "resource_missing" });
    }
    // Erreur → 500 : Stripe renverra l'événement plus tard (jusqu'à 3 jours).
    const msg = err instanceof Error ? err.message : String(err);
    console.error("stripe-webhook:", event.type, event.id, msg);
    await journal(db, event, "erreur", msg);
    return json({ error: "Processing failed" }, 500);
  }

  await journal(db, event, EVENEMENTS_TRAITES.has(event.type) ? "ok" : "ignore");
  return json({ received: true });
});
