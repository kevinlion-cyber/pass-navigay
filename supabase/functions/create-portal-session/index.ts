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

// Adresse de retour après l'espace de facturation Stripe (audit externe A09) : seules les
// pages de Pass Navigay sont acceptées. Toute autre adresse (autre site, adresse mal formée,
// domaine ressemblant) est remplacée par la page d'accueil du site.
function adresseDeRetour(demandee: unknown, appUrl: string): string {
  const site = new URL(appUrl);
  const autorises = new Set([site.origin, "https://passnavigay.com", "https://www.passnavigay.com"]);
  if (typeof demandee !== "string" || demandee.length > 500) return site.origin;
  try {
    const u = new URL(demandee, site.origin);
    if (u.protocol !== "https:" || !autorises.has(u.origin) || u.username || u.password) return site.origin;
    return `${site.origin}${u.pathname}${u.search}`;
  } catch {
    return site.origin;
  }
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

    const user = await getAuthenticatedUser(req);
    if (!user) {
      return jsonResponse({ error: "Unauthorized" }, 401);
    }

    const { establishmentId, returnUrl } = await req.json().catch(() => ({}));

    // Le customerId n'est JAMAIS lu du body : on le dérive de la base pour
    // l'appelant (son profil, ou un établissement dont il est propriétaire).
    const admin = serviceClient();
    let customerId: string | null = null;

    if (establishmentId) {
      const { data: est } = await admin
        .from("establishments")
        .select("owner_id, stripe_customer_id")
        .eq("id", establishmentId)
        .maybeSingle();
      if (!est || est.owner_id !== user.id) {
        return jsonResponse({ error: "Forbidden" }, 403);
      }
      customerId = est.stripe_customer_id;
    } else {
      const { data: profile } = await admin
        .from("profiles")
        .select("stripe_customer_id")
        .eq("id", user.id)
        .maybeSingle();
      customerId = profile?.stripe_customer_id ?? null;
    }

    if (!customerId) {
      return jsonResponse({ error: "Aucun abonnement Stripe trouvé" }, 404);
    }

    const stripe = new Stripe(stripeKey, { apiVersion: "2023-10-16" });
    const appUrl = Deno.env.get("APP_URL") || "https://passnavigay.com";

    const session = await stripe.billingPortal.sessions.create({
      customer: customerId,
      return_url: adresseDeRetour(returnUrl, appUrl),
    });

    return jsonResponse({ url: session.url });
  } catch (err) {
    console.error("create-portal-session:", err instanceof Error ? err.message : err);
    return jsonResponse({ error: "L'espace de facturation n'a pas pu être ouvert. Réessayez dans un instant." }, 500);
  }
});
