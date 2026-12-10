import Stripe from "npm:stripe@14.14.0";
import { createClient, type User } from "npm:@supabase/supabase-js@2.57.4";

// Fichier autonome (29/11/2026) : les aides de ../_shared/auth.ts sont recopiées
// ici pour pouvoir redéployer la fonction depuis le tableau de bord Supabase.
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};
function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}
function serviceClient() {
  return createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
}
async function getAuthenticatedUser(req: Request): Promise<User | null> {
  const authHeader = req.headers.get("Authorization");
  if (!authHeader || !authHeader.startsWith("Bearer ")) return null;
  const client = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data, error } = await client.auth.getUser();
  if (error || !data.user) return null;
  return data.user;
}

const PREMIUM_YEARLY_PRICE_ID = "price_1Th1iL18e2LOhPJqAlgcaEJ9";
const MONTHLY_AMOUNT = 669;
const YEARLY_AMOUNT = 6900;

// ----- Prix fixes (27/11/2026) -----
// Grille validée par Kévin : Premium 6,69 €/mois ou 69 €/an ; Pro 69 €/mois ou 690 €/an.
// Avant, le prix mensuel était cherché par le NOM du produit et recréé s'il n'était pas
// trouvé : un produit renommé ou un prix modifié dans Stripe pouvait créer des doublons.
// Désormais chaque prix porte une clé fixe (lookup_key) chez Stripe, et son montant est
// VÉRIFIÉ avant chaque paiement : si le prix Stripe ne correspond pas au prix affiché sur
// le site, le paiement est refusé (on ne facture jamais un autre montant que celui annoncé).
type Intervalle = "month" | "year";

async function prixVerifie(stripe: Stripe, priceId: string, montant: number, intervalle: Intervalle): Promise<string> {
  const p = await stripe.prices.retrieve(priceId);
  if (!p.active || p.currency !== "eur" || p.unit_amount !== montant || p.recurring?.interval !== intervalle) {
    console.error(`Prix Stripe incohérent ${priceId} : ${p.unit_amount} ${p.currency} / ${p.recurring?.interval} (attendu ${montant} eur / ${intervalle})`);
    throw new Error("prix_incoherent");
  }
  return p.id;
}

async function prixMensuelFixe(stripe: Stripe, lookupKey: string, ancienNomProduit: string, montant: number): Promise<string> {
  // 1. Le prix déjà repéré par sa clé fixe.
  const parCle = await stripe.prices.list({ lookup_keys: [lookupKey], active: true, limit: 1 });
  if (parCle.data[0]) return prixVerifie(stripe, parCle.data[0].id, montant, "month");

  // 2. Première fois : on reprend le prix mensuel existant (ancienne méthode) et on lui
  //    attribue la clé fixe, pour ne plus jamais avoir à le chercher par son nom.
  const produits = await stripe.products.search({ query: `name:'${ancienNomProduit}'` });
  for (const produit of produits.data.filter((x) => x.active)) {
    const prix = await stripe.prices.list({ product: produit.id, active: true, type: "recurring", limit: 100 });
    const bon = prix.data.find((x) => x.recurring?.interval === "month" && x.unit_amount === montant && x.currency === "eur");
    if (bon) {
      await stripe.prices.update(bon.id, { lookup_key: lookupKey, transfer_lookup_key: true });
      return bon.id;
    }
  }

  // 3. Aucun prix mensuel n'existe encore : création unique, avec sa clé fixe.
  const produit = produits.data.find((x) => x.active) ?? await stripe.products.create({ name: ancienNomProduit });
  const cree = await stripe.prices.create({
    product: produit.id, currency: "eur", unit_amount: montant,
    recurring: { interval: "month" }, lookup_key: lookupKey,
  });
  return cree.id;
}

// ----- Audit externe, lot 3 (29/11/2026) -----
// A08 : la case « je demande à profiter du Premium tout de suite » est OBLIGATOIRE côté
//       serveur (avant, une requête directe pouvait l'ignorer). La preuve est gardée en base
//       (table acceptations_paiement : qui, quand, quel texte exact, quelle version).
// A07 : un seul client Stripe par membre (réutilisé à chaque paiement, au lieu d'un nouveau
//       client à chaque fois) ; les paiements laissés ouverts dans un autre onglet sont
//       annulés avant d'en ouvrir un nouveau, pour éviter deux abonnements.
const VERSION_CASE = "paiement-premium-2026-11-27";
const TEXTE_CASE = "Je demande à profiter du Premium tout de suite. Si je me rétracte dans les 14 jours, je paierai seulement la période déjà utilisée. J'ai lu les Conditions de vente.";
const STATUTS_EN_COURS = ["active", "trialing", "past_due", "unpaid", "incomplete"];

async function clientStripeDuMembre(stripe: Stripe, user: User, actuel: string | null): Promise<string> {
  if (actuel) {
    try {
      const c = await stripe.customers.retrieve(actuel);
      if (!("deleted" in c && c.deleted)) return actuel;
    } catch (e) {
      console.warn("Client Stripe enregistré introuvable :", e instanceof Error ? e.message : e);
    }
  }
  // Clé d'unicité : deux demandes simultanées obtiennent le même client.
  const c = await stripe.customers.create(
    { email: user.email!, metadata: { pn_user_id: user.id } },
    { idempotencyKey: `pn-membre-${user.id}` },
  );
  const { error } = await serviceClient().from("profiles").update({ stripe_customer_id: c.id }).eq("id", user.id);
  if (error) console.error("Enregistrement du client Stripe impossible :", error.message);
  return c.id;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    const stripeKey = Deno.env.get("STRIPE_SECRET_KEY");
    if (!stripeKey) {
      return jsonResponse({ error: "Stripe is not configured" }, 500);
    }

    // Identité dérivée du JWT, jamais du body.
    const user = await getAuthenticatedUser(req);
    if (!user || !user.email) {
      return jsonResponse({ error: "Unauthorized" }, 401);
    }

    const { billingInterval, executionImmediate, navigateur } = await req.json().catch(() => ({}));
    if (executionImmediate !== true) {
      return jsonResponse({
        error: "Coche la case « Je demande à profiter du Premium tout de suite » pour continuer.",
        code: "conditions_requises",
      }, 400);
    }
    const intervalle = billingInterval === "monthly" ? "monthly" : "yearly";

    const stripe = new Stripe(stripeKey, { apiVersion: "2023-10-16" });
    const db = serviceClient();

    const { data: profil } = await db
      .from("profiles").select("stripe_customer_id").eq("id", user.id).maybeSingle();
    const customerId = await clientStripeDuMembre(stripe, user, profil?.stripe_customer_id ?? null);

    // Jamais deux abonnements Premium pour le même membre : vérifié ici, pas seulement à l'écran.
    const subs = await stripe.subscriptions.list({ customer: customerId, status: "all", limit: 20 });
    if (subs.data.some((x) => STATUTS_EN_COURS.includes(x.status))) {
      return jsonResponse({
        error: "Tu as déjà un abonnement Premium. Tu peux le gérer ou le résilier depuis ton profil.",
        code: "deja_abonne",
      }, 409);
    }

    // Paiement déjà ouvert dans un autre onglet : on le ferme avant d'en ouvrir un nouveau.
    const ouverts = await stripe.checkout.sessions.list({ customer: customerId, status: "open", limit: 10 });
    for (const o of ouverts.data) {
      try { await stripe.checkout.sessions.expire(o.id); } catch { /* déjà terminé entre-temps */ }
    }

    let priceId: string;
    try {
      priceId = intervalle === "monthly"
        ? await prixMensuelFixe(stripe, "pn_premium_mensuel", "Pass Premium Mensuel", MONTHLY_AMOUNT)
        : await prixVerifie(stripe, PREMIUM_YEARLY_PRICE_ID, YEARLY_AMOUNT, "year");
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      console.error("prix:", msg);
      return jsonResponse({ error: "Le paiement est momentanément indisponible. Réessaie dans quelques minutes." }, 503);
    }

    // Preuve de l'accord, horodatée par le serveur, AVANT d'ouvrir le paiement.
    const { data: preuve, error: ePreuve } = await db.from("acceptations_paiement").insert({
      user_id: user.id, objet: "premium", formule: intervalle,
      version: VERSION_CASE, texte: TEXTE_CASE, email: user.email,
      navigateur: typeof navigateur === "string" ? navigateur.slice(0, 300) : (req.headers.get("user-agent") ?? "").slice(0, 300),
    }).select("id, accepte_le").single();
    if (ePreuve || !preuve) {
      console.error("Preuve d'accord non enregistrée :", ePreuve?.message);
      return jsonResponse({ error: "Le paiement est momentanément indisponible. Réessaie dans quelques minutes." }, 503);
    }

    const appUrl = Deno.env.get("APP_URL") || "https://passnavigay.com";
    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      payment_method_types: ["card"],
      customer: customerId,
      client_reference_id: user.id,
      line_items: [{ price: priceId, quantity: 1 }],
      // Codes promo (10/12/2026, partenariats associations) : champ « Ajouter un code promotionnel »
      // sur la page de paiement Stripe. Les codes se créent dans Stripe (coupon 6,69 € « une fois »
      // = premier mois offert ; sur la formule annuelle, 6,69 € de réduction). La rétractation
      // rembourse d'après le montant réellement payé (amount_paid), réduction comprise.
      allow_promotion_codes: true,
      success_url: `${appUrl}/explorer?premium=success`,
      cancel_url: `${appUrl}/explorer?premium=cancelled`,
      metadata: { userId: user.id, billingInterval: intervalle, acceptation_id: preuve.id },
      // En cas de rétractation sous 14 jours, seule la période utilisée est due
      // (art. L221-25 Code conso). Repères recopiés sur l'abonnement Stripe.
      subscription_data: {
        metadata: {
          userId: user.id,
          execution_immediate_demandee: "oui",
          conditions_version: VERSION_CASE,
          accord_le: preuve.accepte_le,
          acceptation_id: preuve.id,
        },
      },
    });

    await db.from("acceptations_paiement").update({ stripe_session_id: session.id }).eq("id", preuve.id);
    return jsonResponse({ url: session.url });
  } catch (err) {
    console.error("create-premium-checkout:", err instanceof Error ? err.message : err);
    return jsonResponse({ error: "Le paiement n'a pas pu être préparé. Réessaie dans quelques instants." }, 500);
  }
});
