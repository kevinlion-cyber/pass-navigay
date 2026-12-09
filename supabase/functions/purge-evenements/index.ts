// purge-evenements — efface chaque nuit les événements terminés depuis plus de 30 jours,
// avec leur image (choix de Kévin, 09/12/2026).
//
// Appelée par pg_cron (tâche pn-purge-evenements, migration 98) avec l'en-tête x-pn-cron,
// vérifié par pn_verifier_secret_evenements. Vérification JWT : DÉSACTIVÉE (pas d'utilisateur).
// Fichier autonome : déployable depuis l'éditeur du tableau de bord Supabase.
//
// Une image n'est effacée que si plus aucun événement restant ne l'utilise (un événement
// dupliqué réutilise l'image de l'original).
import { createClient } from "npm:@supabase/supabase-js@2.57.4";

const JOURS = 30;
const LOT = 300;
const REPERE = "/storage/v1/object/public/event-images/";

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ error: "Méthode non autorisée" }, 405);
  const svc = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  const secret = req.headers.get("x-pn-cron") ?? "";
  const { data: ok } = await svc.rpc("pn_verifier_secret_evenements", { p_secret: secret });
  if (ok !== true) return json({ error: "Non autorisé" }, 401);

  const limite = new Date(Date.now() - JOURS * 24 * 3600 * 1000).toISOString();
  let evenements = 0, images = 0, imagesRestantes = 0;

  try {
    for (let tour = 0; tour < 10; tour++) {
      // Terminé = date de fin (ou de début s'il n'y a pas de fin) dépassée depuis 30 jours.
      const { data: anciens, error } = await svc.from("events")
        .select("id, image_url")
        .lt("event_date", limite)
        .or(`end_date.is.null,end_date.lt.${limite}`)
        .limit(LOT);
      if (error) throw error;
      if (!anciens?.length) break;

      const ids = anciens.map((e) => e.id);
      const { error: eDel } = await svc.from("events").delete().in("id", ids);
      if (eDel) throw eDel;
      evenements += ids.length;

      const urls = [...new Set(anciens.map((e) => e.image_url).filter((u): u is string => !!u && u.includes(REPERE)))];
      if (urls.length) {
        const { data: encore } = await svc.from("events").select("image_url").in("image_url", urls);
        const utilisees = new Set((encore ?? []).map((e) => e.image_url));
        const chemins = urls.filter((u) => !utilisees.has(u))
          .map((u) => decodeURIComponent(u.slice(u.indexOf(REPERE) + REPERE.length).split("?")[0]));
        for (let i = 0; i < chemins.length; i += 100) {
          const lot = chemins.slice(i, i + 100);
          const { error: eSto } = await svc.storage.from("event-images").remove(lot);
          if (eSto) { console.error("purge-evenements: stockage", eSto.message); imagesRestantes += lot.length; }
          else images += lot.length;
        }
      }
      if (anciens.length < LOT) break;
    }
  } catch (e) {
    console.error("purge-evenements:", e instanceof Error ? e.message : e);
    return json({ error: "Échec de l'effacement", evenements, images }, 500);
  }

  console.log(`purge-evenements: ${evenements} événement(s), ${images} image(s) effacé(s)` +
    (imagesRestantes ? `, ${imagesRestantes} image(s) à nettoyer dans Storage` : ""));
  return json({ ok: true, evenements, images, imagesRestantes });
});
