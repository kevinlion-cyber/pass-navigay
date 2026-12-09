// prospection — e-mails commerciaux aux établissements, ciblés par catégorie, sous-catégorie,
// ville et statut (demande de Kévin, 09/12/2026). Admin → Partenaires.
//
// Vérification JWT : ACTIVÉE. Réservée aux administrateurs en double authentification (aal2).
// Fichier autonome : déployable depuis l'éditeur du tableau de bord Supabase.
//
// Règles (CNIL, prospection B2B par e-mail) : expéditeur identifié (IDKL – Pass Navigay) et
// lien « Ne plus recevoir nos e-mails » dans chaque message (page /desinscription, migration 99).
// Les adresses désinscrites sont toujours écartées. Aucun pixel de suivi d'ouverture.
// Les adresses ne sont jamais renvoyées au navigateur : seulement des nombres.
//
// Modes :
//   - count : { filtres } → nombre de fiches, d'adresses, de désinscrits écartés
//   - test  : { filtres, sujet, message } → un seul e-mail, à l'adresse de l'admin connecté
//   - send  : { filtres, sujet, message } → envoi réel, journalisé dans envois_prospection
import { createClient } from "npm:@supabase/supabase-js@2.57.4";

const SITE = "https://passnavigay.com";
const EXPEDITEUR = "Pass Navigay <bonjour@passnavigay.com>";
const MAX_DESTINATAIRES = 2000;

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

function aal2(req: Request): boolean {
  const h = req.headers.get("Authorization") ?? "";
  if (!h.startsWith("Bearer ")) return false;
  try {
    const p = h.slice(7).split(".")[1];
    const b64 = p.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(p.length / 4) * 4, "=");
    return JSON.parse(atob(b64)).aal === "aal2";
  } catch { return false; }
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

type Statut = "pro" | "gratuit" | "non_inscrit";
interface Filtres { categories?: string[]; sous_categories?: string[]; villes?: string[]; statuts?: Statut[] }

function nettoyer(f: unknown): Required<Filtres> {
  const o = (f && typeof f === "object" ? f : {}) as Record<string, unknown>;
  const liste = (v: unknown, max = 60) => Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.length > 0 && x.length <= 80).slice(0, max) : [];
  const statuts = liste(o.statuts, 3).filter((s): s is Statut => s === "pro" || s === "gratuit" || s === "non_inscrit");
  return { categories: liste(o.categories), sous_categories: liste(o.sous_categories, 200), villes: liste(o.villes, 200), statuts };
}

function corpsHtml(nom: string, message: string, lienDesinscription: string): string {
  const paragraphes = message.split(/\n{2,}|\n/).map((p) => p.trim()).filter(Boolean)
    .map((p) => `<p style="margin:0 0 14px">${esc(p)}</p>`).join("");
  return `<div style="background:#f4f4f7;padding:32px 12px;font-family:-apple-system,'Segoe UI',Roboto,Arial,sans-serif;">
  <div style="max-width:520px;margin:0 auto;background:#fff;border-radius:16px;overflow:hidden;border:1px solid #ececf1;">
    <div style="background:#7B2D8B;padding:26px 32px;text-align:center;"><div style="font-size:21px;font-weight:700;color:#fff;">Pass&nbsp;Navigay</div><div style="font-size:12px;color:#e9d4f0;margin-top:3px;">L'annuaire des lieux LGBT-friendly</div></div>
    <div style="padding:32px;color:#1a1a2e;font-size:15px;line-height:1.6;">
      <p style="margin:0 0 14px">Bonjour <strong>${esc(nom)}</strong>,</p>
      ${paragraphes}
      <div style="text-align:center;margin:26px 0;"><a href="${SITE}/pros" style="display:inline-block;background:#7B2D8B;color:#fff;text-decoration:none;padding:13px 30px;border-radius:10px;font-weight:600;">Découvrir Pass Navigay Pro</a></div>
    </div>
    <div style="padding:16px 32px;border-top:1px solid #f0f0f4;color:#9090a0;font-size:12px;line-height:1.5;text-align:center;">
      Cet e-mail vous est envoyé par IDKL (SASU), 47 rue Vivienne, 75002 Paris, éditeur de Pass Navigay, parce que votre établissement est référencé sur passnavigay.com.<br>
      <a href="${lienDesinscription}" style="color:#7B2D8B;">Ne plus recevoir nos e-mails</a>
    </div>
  </div>
</div>`;
}

function corpsTexte(nom: string, message: string, lienDesinscription: string): string {
  return `Bonjour ${nom},\n\n${message.trim()}\n\nDécouvrir Pass Navigay Pro : ${SITE}/pros\n\n--\nCet e-mail vous est envoyé par IDKL (SASU), 47 rue Vivienne, 75002 Paris, éditeur de Pass Navigay, parce que votre établissement est référencé sur passnavigay.com.\nNe plus recevoir nos e-mails : ${lienDesinscription}`;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 200, headers: cors });
  if (req.method !== "POST") return json({ error: "Méthode non autorisée" }, 405);
  try {
    const svc = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const jeton = (req.headers.get("Authorization") ?? "").replace(/^Bearer /, "");
    const { data: u } = await svc.auth.getUser(jeton);
    if (!u?.user) return json({ error: "Non authentifié" }, 401);
    const { data: moi } = await svc.from("profiles").select("is_admin, email").eq("id", u.user.id).maybeSingle();
    if (!moi?.is_admin || !aal2(req)) return json({ error: "Accès refusé" }, 403);

    const corps = await req.json().catch(() => ({}));
    const mode = corps.mode as string;
    const f = nettoyer(corps.filtres);
    if (!f.statuts.length) return json({ error: "Choisissez au moins un statut" }, 400);

    // Fiches ciblées.
    let q = svc.from("establishments").select("id, name, category, subcategory, city_slug, is_pro, owner_id, contact_email");
    if (f.categories.length) q = q.in("category", f.categories);
    if (f.sous_categories.length) q = q.in("subcategory", f.sous_categories);
    if (f.villes.length) q = q.in("city_slug", f.villes);
    const { data: fiches, error: eF } = await q.limit(5000);
    if (eF) throw eF;
    const retenues = (fiches ?? []).filter((e) => {
      const s: Statut = e.is_pro ? "pro" : e.owner_id ? "gratuit" : "non_inscrit";
      return f.statuts.includes(s);
    });

    // Adresse : celle du compte du gérant, sinon l'adresse de contact de la fiche.
    const proprietaires = [...new Set(retenues.map((e) => e.owner_id).filter(Boolean))] as string[];
    const adresseCompte: Record<string, string> = {};
    for (let i = 0; i < proprietaires.length; i += 200) {
      const { data: p } = await svc.from("profiles").select("id, email").in("id", proprietaires.slice(i, i + 200));
      (p ?? []).forEach((x: { id: string; email: string | null }) => { if (x.email) adresseCompte[x.id] = x.email; });
    }
    const brut = retenues
      .map((e) => ({ nom: e.name as string, email: ((e.owner_id && adresseCompte[e.owner_id]) || e.contact_email || "").trim().toLowerCase() }))
      .filter((d) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email));

    // Dédoublonnage (une adresse = un e-mail, au nom de la première fiche) et désinscriptions.
    const parAdresse = new Map<string, string>();
    for (const d of brut) if (!parAdresse.has(d.email)) parAdresse.set(d.email, d.nom);
    const { data: prep, error: eP } = await svc.rpc("pn_preparer_destinataires", { p_emails: [...parAdresse.keys()] });
    if (eP) throw eP;
    const lignes = (prep ?? []) as { email: string; empreinte: string; jeton: string; desinscrit: boolean }[];
    const destinataires = lignes.filter((l) => !l.desinscrit);
    const resume = { fiches: retenues.length, adresses: lignes.length, desinscrits: lignes.length - destinataires.length, destinataires: destinataires.length };

    if (mode === "count") return json(resume);

    const sujet = typeof corps.sujet === "string" ? corps.sujet.trim().slice(0, 150) : "";
    const message = typeof corps.message === "string" ? corps.message.trim().slice(0, 5000) : "";
    if (!sujet || !message) return json({ error: "Objet et message requis" }, 400);
    const cleResend = Deno.env.get("RESEND_API_KEY");
    if (!cleResend) return json({ error: "RESEND_API_KEY manquante" }, 500);

    const lien = (l: { empreinte: string; jeton: string }) => `${SITE}/desinscription?h=${l.empreinte}&t=${l.jeton}`;
    const courriel = (to: string, nom: string, l: { empreinte: string; jeton: string }) => ({
      from: EXPEDITEUR, to: [to], subject: sujet,
      html: corpsHtml(nom, message, lien(l)), text: corpsTexte(nom, message, lien(l)),
      headers: { "List-Unsubscribe": `<${lien(l)}>` },
    });

    if (mode === "test") {
      if (!moi.email) return json({ error: "Votre compte n'a pas d'adresse e-mail" }, 400);
      const { data: p } = await svc.rpc("pn_preparer_destinataires", { p_emails: [moi.email] });
      const l = (p ?? [])[0];
      const exemple = destinataires[0] ? parAdresse.get(destinataires[0].email)! : "Nom de l'établissement";
      const r = await fetch("https://api.resend.com/emails", {
        method: "POST", headers: { Authorization: `Bearer ${cleResend}`, "Content-Type": "application/json" },
        body: JSON.stringify(courriel(moi.email, exemple, l)),
      });
      if (!r.ok) return json({ error: `Envoi refusé par Resend : ${(await r.text()).slice(0, 120)}` }, 502);
      return json({ ok: true, ...resume });
    }

    if (mode !== "send") return json({ error: "mode requis (count | test | send)" }, 400);
    if (!destinataires.length) return json({ error: "Aucun destinataire" }, 400);
    if (destinataires.length > MAX_DESTINATAIRES) return json({ error: `Plus de ${MAX_DESTINATAIRES} destinataires : affinez la cible` }, 400);

    // Envoi par lots de 100 (API « batch » de Resend), une pause entre deux lots.
    let envoyes = 0;
    const erreurs: string[] = [];
    for (let i = 0; i < destinataires.length; i += 100) {
      const lot = destinataires.slice(i, i + 100).map((l) => courriel(l.email, parAdresse.get(l.email)!, l));
      const r = await fetch("https://api.resend.com/emails/batch", {
        method: "POST", headers: { Authorization: `Bearer ${cleResend}`, "Content-Type": "application/json" },
        body: JSON.stringify(lot),
      });
      if (r.ok) envoyes += lot.length;
      else erreurs.push(`Lot ${i / 100 + 1} : ${(await r.text()).slice(0, 120)}`);
      if (i + 100 < destinataires.length) await new Promise((ok) => setTimeout(ok, 700));
    }

    await svc.from("envois_prospection").insert({
      envoye_par: u.user.id, filtres: f, sujet, nb_destinataires: destinataires.length, nb_envoyes: envoyes,
    });
    return json({ ...resume, envoyes, erreurs: erreurs.slice(0, 5) });
  } catch (err) {
    console.error("prospection:", err instanceof Error ? err.message : err);
    return json({ error: "Erreur interne" }, 500);
  }
});
