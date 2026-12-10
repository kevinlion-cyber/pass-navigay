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
//
// Deux types d'e-mail (paramètre `type`) :
//   - presentation (par défaut) : bouton « Découvrir Pass Navigay Pro » ;
//   - revendication : fiches NON inscrites seulement, jamais relancées (outreach_sent_at), bouton
//     « Revendiquer ma page » vers la page de revendication de CHAQUE fiche ; outreach_sent_at rempli
//     après l'envoi. Au-delà du plafond par envoi, les suivantes partent à l'envoi suivant.
// Plafond par envoi : secret PROSPECTION_MAX_PAR_ENVOI (60 par défaut : le forfait gratuit de Resend
// limite à 100 e-mails par jour, codes de vérification des inscriptions compris).
import { createClient } from "npm:@supabase/supabase-js@2.57.4";

const SITE = "https://passnavigay.com";
const EXPEDITEUR = "Pass Navigay <bonjour@passnavigay.com>";
// Les réponses des établissements arrivent directement chez Kévin (secret facultatif PROSPECTION_REPONSE).
const REPONSE = Deno.env.get("PROSPECTION_REPONSE") || "kevin.lion@passnavigay.com";
const MAX_PAR_ENVOI = Math.max(1, Math.min(2000, Number(Deno.env.get("PROSPECTION_MAX_PAR_ENVOI")) || 60));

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

interface Bouton { url: string; libelle: string }
interface Fiche { nom: string; id: string; ids: string[]; ville: string; sousCategorie: string }

// Personnalisation (10/12/2026) : {nom}, {ville} et {categorie} sont remplacés pour chaque fiche,
// dans l'objet comme dans le message. **texte** = texte en gras.
function personnaliser(texte: string, f: Fiche): string {
  return texte
    .replace(/\{nom\}/gi, f.nom)
    .replace(/\{ville\}/gi, f.ville || "votre ville")
    .replace(/\{categorie\}/gi, (f.sousCategorie || "établissement").toLowerCase());
}
const enGras = (htmlEchappe: string) => htmlEchappe.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
const sansGras = (texte: string) => texte.replace(/\*\*(.+?)\*\*/g, "$1");

function corpsHtml(nom: string, message: string, bouton: Bouton, lienDesinscription: string): string {
  const boutonHtml = `<div style="text-align:center;margin:22px 0 24px;"><a href="${bouton.url}" style="display:inline-block;background:#7B2D8B;color:#fff;text-decoration:none;padding:13px 30px;border-radius:10px;font-weight:600;">${esc(bouton.libelle)}</a></div>`;
  // Une ligne {bouton} place le bouton à cet endroit du message ; sinon il vient à la fin.
  const avecPlace = /^\s*\{bouton\}\s*$/im.test(message);
  const paragraphes = message.split(/\n{2,}|\n/).map((p) => p.trim()).filter(Boolean)
    .map((p) => (/^\{bouton\}$/i.test(p) ? boutonHtml : `<p style="margin:0 0 14px">${enGras(esc(p))}</p>`)).join("");
  return `<div style="background:#f4f4f7;padding:32px 12px;font-family:-apple-system,'Segoe UI',Roboto,Arial,sans-serif;">
  <div style="max-width:520px;margin:0 auto;background:#fff;border-radius:16px;overflow:hidden;border:1px solid #ececf1;">
    <div style="background:#7B2D8B;padding:24px 32px;text-align:center;"><div style="display:inline-block;background:#ffffff;border-radius:50%;padding:2px;line-height:0;margin-bottom:10px;"><img src="${SITE}/icon-192.png" width="88" height="88" alt="PassNavigay" style="display:block;width:88px;height:88px;border:0;border-radius:50%;"></div><div style="font-size:21px;font-weight:700;color:#fff;">Pass&nbsp;Navigay</div><div style="font-size:12px;color:#e9d4f0;margin-top:3px;">L'annuaire des lieux LGBT-friendly</div></div>
    <div style="padding:32px;color:#1a1a2e;font-size:15px;line-height:1.6;">
      <p style="margin:0 0 14px">Bonjour <strong>${esc(nom)}</strong>,</p>
      ${paragraphes}
      ${avecPlace ? "" : boutonHtml}
    </div>
    <div style="padding:16px 32px;border-top:1px solid #f0f0f4;color:#9090a0;font-size:12px;line-height:1.5;text-align:center;">
      Cet e-mail vous est envoyé par IDKL (SASU), 47 rue Vivienne, 75002 Paris, éditeur de Pass Navigay, parce que votre établissement est référencé sur passnavigay.com.<br>
      <a href="${lienDesinscription}" style="color:#7B2D8B;">Ne plus recevoir nos e-mails</a>
    </div>
  </div>
</div>`;
}

function corpsTexte(nom: string, message: string, bouton: Bouton, lienDesinscription: string): string {
  const lienTexte = `${bouton.libelle} : ${bouton.url}`;
  const corps = /^\s*\{bouton\}\s*$/im.test(message)
    ? sansGras(message.trim()).replace(/^\s*\{bouton\}\s*$/gim, lienTexte)
    : `${sansGras(message.trim())}\n\n${lienTexte}`;
  return `Bonjour ${nom},\n\n${corps}\n\n--\nCet e-mail vous est envoyé par IDKL (SASU), 47 rue Vivienne, 75002 Paris, éditeur de Pass Navigay, parce que votre établissement est référencé sur passnavigay.com.\nNe plus recevoir nos e-mails : ${lienDesinscription}`;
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
    const revendication = corps.type === "revendication";
    const f = nettoyer(corps.filtres);
    if (revendication) f.statuts = ["non_inscrit"];
    if (!f.statuts.length) return json({ error: "Choisissez au moins un statut" }, 400);

    // Fiches ciblées.
    let q = svc.from("establishments").select("id, name, category, subcategory, city, city_slug, is_pro, owner_id, contact_email, outreach_sent_at");
    if (f.categories.length) q = q.in("category", f.categories);
    if (f.sous_categories.length) q = q.in("subcategory", f.sous_categories);
    if (f.villes.length) q = q.in("city_slug", f.villes);
    const { data: fiches, error: eF } = await q.limit(5000);
    if (eF) throw eF;
    const retenues = (fiches ?? []).filter((e) => {
      const s: Statut = e.is_pro ? "pro" : e.owner_id ? "gratuit" : "non_inscrit";
      if (revendication && e.outreach_sent_at) return false; // déjà relancée (ou adresse désinscrite)
      return f.statuts.includes(s);
    }).sort((a, b) => String(a.name).localeCompare(String(b.name), "fr"));

    // Adresse : celle du compte du gérant, sinon l'adresse de contact de la fiche.
    const proprietaires = [...new Set(retenues.map((e) => e.owner_id).filter(Boolean))] as string[];
    const adresseCompte: Record<string, string> = {};
    for (let i = 0; i < proprietaires.length; i += 200) {
      const { data: p } = await svc.from("profiles").select("id, email").in("id", proprietaires.slice(i, i + 200));
      (p ?? []).forEach((x: { id: string; email: string | null }) => { if (x.email) adresseCompte[x.id] = x.email; });
    }
    const brut = retenues
      .map((e) => ({ id: e.id as string, nom: e.name as string, ville: (e.city as string | null) ?? "", sousCategorie: (e.subcategory as string | null) ?? "", email: ((e.owner_id && adresseCompte[e.owner_id]) || e.contact_email || "").trim().toLowerCase() }))
      .filter((d) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email));

    // Dédoublonnage (une adresse = un e-mail, au nom de la première fiche) et désinscriptions.
    const parAdresse = new Map<string, Fiche>();
    for (const d of brut) {
      const deja = parAdresse.get(d.email);
      if (deja) deja.ids.push(d.id);
      else parAdresse.set(d.email, { nom: d.nom, id: d.id, ids: [d.id], ville: d.ville, sousCategorie: d.sousCategorie });
    }
    const { data: prep, error: eP } = await svc.rpc("pn_preparer_destinataires", { p_emails: [...parAdresse.keys()] });
    if (eP) throw eP;
    const lignes = (prep ?? []) as { email: string; empreinte: string; jeton: string; desinscrit: boolean }[];
    const destinataires = lignes.filter((l) => !l.desinscrit);
    const resume = {
      fiches: retenues.length, adresses: lignes.length, desinscrits: lignes.length - destinataires.length,
      destinataires: destinataires.length, max_par_envoi: MAX_PAR_ENVOI,
      a_envoyer: revendication ? Math.min(destinataires.length, MAX_PAR_ENVOI) : destinataires.length,
    };

    if (mode === "count") return json(resume);

    const sujet = typeof corps.sujet === "string" ? corps.sujet.trim().slice(0, 150) : "";
    const message = typeof corps.message === "string" ? corps.message.trim().slice(0, 5000) : "";
    if (!sujet || !message) return json({ error: "Objet et message requis" }, 400);
    const cleResend = Deno.env.get("RESEND_API_KEY");
    if (!cleResend) return json({ error: "RESEND_API_KEY manquante" }, 500);

    const lien = (l: { empreinte: string; jeton: string }) => `${SITE}/desinscription?h=${l.empreinte}&t=${l.jeton}`;
    const bouton = (idFiche: string): Bouton => revendication
      ? { url: `${SITE}/revendiquer/${idFiche}`, libelle: "Revendiquer ma fiche gratuitement" }
      : { url: `${SITE}/pros`, libelle: "Découvrir Pass Navigay Pro" };
    const courriel = (to: string, fiche: Fiche, l: { empreinte: string; jeton: string }) => ({
      from: EXPEDITEUR, to: [to], reply_to: REPONSE, subject: personnaliser(sujet, fiche).replace(/[\r\n]+/g, " ").slice(0, 200),
      html: corpsHtml(fiche.nom, personnaliser(message, fiche), bouton(fiche.id), lien(l)),
      text: corpsTexte(fiche.nom, personnaliser(message, fiche), bouton(fiche.id), lien(l)),
      headers: { "List-Unsubscribe": `<${lien(l)}>` },
    });

    if (mode === "test") {
      if (!moi.email) return json({ error: "Votre compte n'a pas d'adresse e-mail" }, 400);
      const { data: p } = await svc.rpc("pn_preparer_destinataires", { p_emails: [moi.email] });
      const l = (p ?? [])[0];
      const exemple = destinataires[0] ? parAdresse.get(destinataires[0].email)! : { nom: "Nom de l'établissement", id: "exemple", ids: [], ville: "", sousCategorie: "" };
      const r = await fetch("https://api.resend.com/emails", {
        method: "POST", headers: { Authorization: `Bearer ${cleResend}`, "Content-Type": "application/json" },
        body: JSON.stringify(courriel(moi.email, exemple, l)),
      });
      if (!r.ok) return json({ error: `Envoi refusé par Resend : ${(await r.text()).slice(0, 120)}` }, 502);
      return json({ ok: true, ...resume });
    }

    if (mode !== "send") return json({ error: "mode requis (count | test | send)" }, 400);
    if (!destinataires.length) return json({ error: "Aucun destinataire" }, 400);
    if (!revendication && destinataires.length > MAX_PAR_ENVOI) {
      return json({ error: `Plus de ${MAX_PAR_ENVOI} destinataires : affinez la cible (limite par envoi)` }, 400);
    }
    const aEnvoyer = destinataires.slice(0, MAX_PAR_ENVOI);

    // Envoi par lots de 100 (API « batch » de Resend), une pause entre deux lots.
    let envoyes = 0;
    const erreurs: string[] = [];
    for (let i = 0; i < aEnvoyer.length; i += 100) {
      const tranche = aEnvoyer.slice(i, i + 100);
      const lot = tranche.map((l) => courriel(l.email, parAdresse.get(l.email)!, l));
      const r = await fetch("https://api.resend.com/emails/batch", {
        method: "POST", headers: { Authorization: `Bearer ${cleResend}`, "Content-Type": "application/json" },
        body: JSON.stringify(lot),
      });
      if (r.ok) {
        envoyes += lot.length;
        if (revendication) {
          // Fiches relancées : plus de seconde relance (toutes les fiches de la même adresse).
          const ids = tranche.flatMap((l) => parAdresse.get(l.email)!.ids);
          await svc.from("establishments").update({ outreach_sent_at: new Date().toISOString() }).in("id", ids);
        }
      } else erreurs.push(`Lot ${i / 100 + 1} : ${(await r.text()).slice(0, 120)}`);
      if (i + 100 < aEnvoyer.length) await new Promise((ok) => setTimeout(ok, 700));
    }

    await svc.from("envois_prospection").insert({
      envoye_par: u.user.id, filtres: { ...f, type: revendication ? "revendication" : "presentation" }, sujet,
      nb_destinataires: aEnvoyer.length, nb_envoyes: envoyes,
    });
    return json({ ...resume, envoyes, restants: destinataires.length - aEnvoyer.length, erreurs: erreurs.slice(0, 5) });
  } catch (err) {
    console.error("prospection:", err instanceof Error ? err.message : err);
    return json({ error: "Erreur interne" }, 500);
  }
});
