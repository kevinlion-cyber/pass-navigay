import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Mail, Loader2, Send, X, FlaskConical } from 'lucide-react';
import toast from 'react-hot-toast';
import { supabase } from '../../lib/supabase';
import { useCategories } from '../../contexts/CategoriesContext';
import { useCoveredCities } from '../../lib/cities';
import ConfirmModal from './ConfirmModal';

// E-mails commerciaux aux établissements, ciblés (demande de Kévin, 09/12/2026).
// Tout se passe dans la fonction `prospection` (admin en double authentification) : le navigateur
// ne reçoit jamais les adresses, seulement des nombres. Chaque e-mail porte l'identité d'IDKL et
// un lien « Ne plus recevoir nos e-mails » (migration 99) ; les désinscrits sont toujours écartés.

type Statut = 'pro' | 'gratuit' | 'non_inscrit';
const STATUTS: [Statut, string][] = [['pro', 'Pro'], ['gratuit', 'Inscrits gratuits'], ['non_inscrit', 'Non inscrits (adresse trouvée)']];
interface Resume { fiches: number; adresses: number; desinscrits: number; destinataires: number; max_par_envoi: number; a_envoyer: number }
type TypeEmail = 'presentation' | 'revendication';

// Texte proposé pour l'invitation à revendiquer (modifiable avant l'envoi).
// {nom}, {ville}, {categorie} : remplacés pour chaque fiche ; **texte** = gras (fonction prospection).
const SUJET_REVENDICATION = '{nom}, vos clients vous ont repéré comme lieu LGBT-friendly';
const MESSAGE_REVENDICATION = [
  "Votre établissement figure déjà sur PassNavigay. Nous l'avons sélectionné parmi près de 900 lieux, grâce aux avis de vos clients : ils y décrivent un accueil bienveillant.",
  "PassNavigay aide les personnes LGBTQIA+ à choisir où sortir, manger, dormir ou prendre soin d'elles, sans craindre d'être mal reçues. Une clientèle fidèle, qui revient et recommande les lieux où elle se sent bien.",
  "Aujourd'hui, c'est nous qui avons rempli votre fiche. En la revendiquant, vous en prenez les commandes :",
  "• **Free Pass, gratuit** : vos textes, votre bannière, vos informations pratiques toujours à jour, une réponse à chaque avis et le statut « engagé par la charte ».",
  "• **Pass Pro, 69 € par mois sans engagement** : en plus, une galerie photos, vos événements et vos promotions mis en avant auprès des membres, et une meilleure place dans les résultats.",
  "Revendiquer votre fiche ne prend que quelques minutes, sans carte bancaire. Cliquez simplement sur le bouton ci-dessous.",
  "{bouton}",
  "Une question ? Appelez-moi au 07 56 44 55 31 ou répondez simplement à cet e-mail.",
  "Kevin Lion, fondateur de PassNavigay",
].join('\n\n');
const ANCIEN_SUJET = 'Votre établissement est sur Pass Navigay';

/** Aperçu : variables remplacées par un exemple, **gras** affiché en gras. */
function apercu(texte: string) {
  const t = texte.replace(/\{nom\}/gi, '[nom]').replace(/\{ville\}/gi, '[ville]').replace(/\{categorie\}/gi, '[catégorie]');
  return t.split(/\*\*(.+?)\*\*/g).map((morceau, i) => (i % 2 ? <strong key={i}>{morceau}</strong> : morceau));
}

const pill = (actif: boolean) =>
  `px-2.5 py-1 rounded-pill text-xs font-medium border transition-colors ${actif ? 'bg-primary/15 text-primary border-primary/40' : 'text-gray-500 border-light-border dark:border-dark-border hover:text-gray-900 dark:hover:text-white'}`;
const champ = 'w-full px-3 py-2 text-sm rounded-input bg-light-bg dark:bg-dark-bg border border-light-border dark:border-dark-border text-gray-900 dark:text-white focus:outline-none focus:border-primary';

async function appeler(body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke('prospection', { body });
  if (error) {
    // Message de la fonction quand elle en renvoie un (accès refusé, cible vide…).
    const ctx = (error as { context?: Response }).context;
    const detail = ctx && typeof ctx.json === 'function' ? await ctx.json().catch(() => null) : null;
    throw new Error(detail?.error || error.message);
  }
  if (data?.error) throw new Error(data.error);
  return data;
}

export default function ProspectionEmails() {
  const [params] = useSearchParams();
  const [type, setType] = useState<TypeEmail>(params.get('type') === 'revendication' ? 'revendication' : 'presentation');
  const { categories } = useCategories();
  const villesCouvertes = useCoveredCities();
  const [cats, setCats] = useState<string[]>([]);
  const [sousCats, setSousCats] = useState<string[]>([]);
  const [villes, setVilles] = useState<string[]>([]);
  const [statuts, setStatuts] = useState<Statut[]>(['gratuit', 'non_inscrit']);
  const [sujet, setSujet] = useState(type === 'revendication' ? SUJET_REVENDICATION : '');
  const [message, setMessage] = useState(type === 'revendication' ? MESSAGE_REVENDICATION : '');
  const revendication = type === 'revendication';

  const choisirType = (t: TypeEmail) => {
    setType(t);
    // Texte proposé pour la revendication, seulement si rien n'a encore été écrit (ou si c'était ce texte).
    if (t === 'revendication' && (!sujet.trim() || sujet === SUJET_REVENDICATION || sujet === ANCIEN_SUJET) && (!message.trim() || message === MESSAGE_REVENDICATION)) {
      setSujet(SUJET_REVENDICATION); setMessage(MESSAGE_REVENDICATION);
    }
    if (t === 'presentation' && sujet === SUJET_REVENDICATION && message === MESSAGE_REVENDICATION) { setSujet(''); setMessage(''); }
  };
  const [resume, setResume] = useState<Resume | null>(null);
  const [calcul, setCalcul] = useState(false);
  const [envoi, setEnvoi] = useState<'' | 'test' | 'send'>('');
  const [confirmer, setConfirmer] = useState(false);

  const statutsEffectifs = useMemo<Statut[]>(() => (revendication ? ['non_inscrit'] : statuts), [revendication, statuts]);
  const filtres = useMemo(() => ({ categories: cats, sous_categories: sousCats, villes, statuts: statutsEffectifs }), [cats, sousCats, villes, statutsEffectifs]);
  const sousCatsPossibles = useMemo(() => cats.flatMap((c) => categories[c]?.subcategories ?? []), [cats, categories]);

  // Une sous-catégorie dont la catégorie a été retirée n'est plus ciblée.
  useEffect(() => { setSousCats((s) => s.filter((x) => sousCatsPossibles.includes(x))); }, [sousCatsPossibles]);

  useEffect(() => {
    if (!statutsEffectifs.length) { setResume(null); return; }
    setCalcul(true);
    const t = setTimeout(() => {
      appeler({ mode: 'count', type, filtres })
        .then((d) => setResume(d as Resume))
        .catch((e) => { setResume(null); toast.error(e instanceof Error ? e.message : 'Erreur'); })
        .finally(() => setCalcul(false));
    }, 400);
    return () => clearTimeout(t);
  }, [filtres, statutsEffectifs.length, type]);

  const basculer = <T,>(liste: T[], v: T) => (liste.includes(v) ? liste.filter((x) => x !== v) : [...liste, v]);
  const nomVille = (slug: string) => villesCouvertes.find((v) => v.slug === slug)?.name ?? slug;

  const envoyer = async (mode: 'test' | 'send') => {
    setEnvoi(mode);
    try {
      const d = await appeler({ mode, type, filtres, sujet: sujet.trim(), message: message.trim() });
      if (mode === 'test') toast.success("E-mail de test envoyé à l'adresse de votre compte");
      else {
        toast.success(`${d.envoyes} e-mail${d.envoyes > 1 ? 's' : ''} envoyé${d.envoyes > 1 ? 's' : ''} sur ${d.destinataires}`);
        if (d.erreurs?.length) toast.error(`Certains lots ont échoué : ${d.erreurs[0]}`);
        if (d.restants > 0) toast(`${d.restants} fiche${d.restants > 1 ? 's' : ''} restante${d.restants > 1 ? 's' : ''} : relancez l'envoi demain (limite par envoi).`, { duration: 8000 });
        setConfirmer(false);
        if (revendication) setResume(null); else { setSujet(''); setMessage(''); }
        if (revendication) appeler({ mode: 'count', type, filtres }).then((r) => setResume(r as Resume)).catch(() => {});
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Erreur');
    }
    setEnvoi('');
  };

  const n = resume?.a_envoyer ?? 0;
  const boutonApercu = `[Bouton : ${revendication ? 'Revendiquer ma fiche gratuitement' : 'Découvrir Pass Navigay Pro'}]`;
  const tropPourUnEnvoi = !revendication && !!resume && resume.destinataires > resume.max_par_envoi;
  const pret = !!sujet.trim() && !!message.trim() && statutsEffectifs.length > 0;

  return (
    <div className="bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border rounded-card p-5 space-y-4">
      <div>
        <div className="flex items-center gap-2">
          <Mail size={17} className="text-primary" />
          <h2 className="text-sm font-semibold text-gray-900 dark:text-white">E-mail aux établissements</h2>
        </div>
        <p className="text-xs text-gray-500 mt-1">
          Ciblez par statut, catégorie, sous-catégorie et ville. Chaque e-mail indique qu'il vient d'IDKL et contient un lien
          « Ne plus recevoir nos e-mails » ; les établissements désinscrits sont toujours écartés.
        </p>
      </div>

      <div className="space-y-2">
        <p className="text-xs font-medium text-gray-700 dark:text-gray-300">Type d'e-mail</p>
        <div className="flex flex-wrap gap-1.5">
          <button type="button" onClick={() => choisirType('revendication')} className={pill(revendication)}>Invitation à revendiquer sa fiche</button>
          <button type="button" onClick={() => choisirType('presentation')} className={pill(!revendication)}>Présentation du Pass Pro</button>
        </div>
        {revendication && (
          <p className="text-xs text-gray-500">
            Fiches <strong>non revendiquées</strong> dont l'adresse a été trouvée, jamais relancées. Le bouton de chaque e-mail mène à la page
            de revendication de sa fiche ; une fiche relancée ne l'est plus jamais. Pour trouver des adresses : Admin → Revendications.
          </p>
        )}
      </div>

      {!revendication && (
        <div className="space-y-2">
          <p className="text-xs font-medium text-gray-700 dark:text-gray-300">Statut</p>
          <div className="flex flex-wrap gap-1.5">
            {STATUTS.map(([v, label]) => (
              <button key={v} type="button" onClick={() => setStatuts(basculer(statuts, v))} className={pill(statuts.includes(v))}>{label}</button>
            ))}
          </div>
        </div>
      )}

      <div className="space-y-2">
        <p className="text-xs font-medium text-gray-700 dark:text-gray-300">Catégories <span className="text-gray-500 font-normal">(aucune = toutes)</span></p>
        <div className="flex flex-wrap gap-1.5">
          {Object.entries(categories).map(([k, c]) => (
            <button key={k} type="button" onClick={() => setCats(basculer(cats, k))} className={pill(cats.includes(k))}>{c.label}</button>
          ))}
        </div>
      </div>

      {sousCatsPossibles.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-medium text-gray-700 dark:text-gray-300">Sous-catégories <span className="text-gray-500 font-normal">(aucune = toutes celles des catégories choisies)</span></p>
          <div className="flex flex-wrap gap-1.5">
            {sousCatsPossibles.map((s) => (
              <button key={s} type="button" onClick={() => setSousCats(basculer(sousCats, s))} className={pill(sousCats.includes(s))}>{s}</button>
            ))}
          </div>
        </div>
      )}

      <div className="space-y-2">
        <p className="text-xs font-medium text-gray-700 dark:text-gray-300">Villes <span className="text-gray-500 font-normal">(aucune = toute la France)</span></p>
        <div className="flex flex-wrap items-center gap-1.5">
          {villes.map((v) => (
            <span key={v} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-pill text-xs font-medium bg-primary/15 text-primary border border-primary/40">
              {nomVille(v)}
              <button type="button" onClick={() => setVilles(villes.filter((x) => x !== v))} aria-label={`Retirer ${nomVille(v)}`}><X size={12} /></button>
            </span>
          ))}
          <select value="" onChange={(e) => { if (e.target.value) setVilles([...villes, e.target.value]); }}
            className="px-2 py-1 text-xs rounded-input bg-light-bg dark:bg-dark-bg border border-light-border dark:border-dark-border text-gray-700 dark:text-gray-300">
            <option value="">+ Ajouter une ville</option>
            {villesCouvertes.filter((v) => !villes.includes(v.slug)).map((v) => (
              <option key={v.slug} value={v.slug}>{v.name} ({v.n})</option>
            ))}
          </select>
        </div>
      </div>

      <div className="rounded-input bg-light-bg dark:bg-dark-bg border border-light-border dark:border-dark-border px-3 py-2 text-xs text-gray-600 dark:text-gray-400">
        {!statutsEffectifs.length ? 'Choisissez au moins un statut.'
          : calcul || !resume ? <span className="inline-flex items-center gap-1.5"><Loader2 size={12} className="animate-spin" /> Calcul des destinataires…</span>
          : <>
              <strong className="text-gray-900 dark:text-white">{resume.destinataires}</strong> destinataire{resume.destinataires > 1 ? 's' : ''}
              {' '}· {resume.fiches} fiche{resume.fiches > 1 ? 's' : ''} ciblée{resume.fiches > 1 ? 's' : ''}
              {resume.fiches - resume.adresses > 0 && <> · {resume.fiches - resume.adresses} sans adresse ou en double</>}
              {resume.desinscrits > 0 && <> · {resume.desinscrits} désinscrit{resume.desinscrits > 1 ? 's' : ''} écarté{resume.desinscrits > 1 ? 's' : ''}</>}
              {revendication && resume.destinataires > resume.a_envoyer && (
                <p className="mt-1 text-amber-600 dark:text-amber-400">
                  {resume.a_envoyer} seront envoyés maintenant (limite de {resume.max_par_envoi} par envoi) ; les {resume.destinataires - resume.a_envoyer} autres au prochain envoi, demain.
                </p>
              )}
              {tropPourUnEnvoi && (
                <p className="mt-1 text-amber-600 dark:text-amber-400">
                  Plus de {resume.max_par_envoi} destinataires : affinez par catégorie ou par ville (limite par envoi du forfait Resend).
                </p>
              )}
            </>}
      </div>

      <input value={sujet} onChange={(e) => setSujet(e.target.value)} maxLength={150} placeholder="Objet de l'e-mail" className={champ} />
      <textarea value={message} onChange={(e) => setMessage(e.target.value)} rows={6} maxLength={5000}
        placeholder="Votre message, au vouvoiement… (une ligne vide = un nouveau paragraphe). « Bonjour [nom de l'établissement] » est ajouté automatiquement."
        className={`${champ} resize-y`} />
      <p className="text-[11px] text-gray-500 -mt-2">
        Personnalisation, dans l'objet comme dans le message : <code>{'{nom}'}</code> = nom de l'établissement, <code>{'{ville}'}</code>, <code>{'{categorie}'}</code> (ex. « bar gay »).
        Mettez un texte entre <code>**deux étoiles**</code> pour l'écrire en gras, et une ligne <code>{'{bouton}'}</code> pour placer le bouton (sinon il vient à la fin). Les réponses arrivent sur kevin.lion@passnavigay.com.
      </p>

      {pret && (
        <div className="rounded-input border border-dashed border-light-border dark:border-dark-border p-3 text-xs text-gray-600 dark:text-gray-400 space-y-2">
          <p className="font-medium text-gray-800 dark:text-gray-200">Aperçu</p>
          <p><span className="text-gray-500">Objet :</span> {apercu(sujet)}</p>
          <p>Bonjour <strong>[nom de l'établissement]</strong>,</p>
          {message.split(/\n{2,}|\n/).map((p) => p.trim()).filter(Boolean).map((p, i) => (
            /^\{bouton\}$/i.test(p) ? <p key={i} className="text-primary">{boutonApercu}</p> : <p key={i}>{apercu(p)}</p>
          ))}
          {!/^\s*\{bouton\}\s*$/im.test(message) && <p className="text-primary">{boutonApercu}</p>}
          <p className="text-[11px] text-gray-500 border-t border-light-border dark:border-dark-border pt-2">
            Cet e-mail vous est envoyé par IDKL (SASU), 47 rue Vivienne, 75002 Paris, éditeur de Pass Navigay, parce que votre
            établissement est référencé sur passnavigay.com. <span className="underline">Ne plus recevoir nos e-mails</span>
          </p>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-end gap-2">
        <button type="button" onClick={() => envoyer('test')} disabled={!pret || !!envoi}
          className="text-sm flex items-center gap-1.5 py-2 px-4 rounded-input border border-light-border dark:border-dark-border text-gray-700 dark:text-gray-300 hover:border-primary disabled:opacity-50">
          {envoi === 'test' ? <Loader2 size={15} className="animate-spin" /> : <FlaskConical size={15} />} M'envoyer un test
        </button>
        <button type="button" onClick={() => setConfirmer(true)} disabled={!pret || !n || !!envoi || calcul || tropPourUnEnvoi}
          className="btn-primary text-sm flex items-center gap-1.5 py-2 px-4 disabled:opacity-50">
          <Send size={15} /> Envoyer{n ? ` à ${n}` : ''}
        </button>
      </div>

      <ConfirmModal
        open={confirmer}
        title="Envoyer l'e-mail"
        message={`Envoyer « ${sujet.trim()} » à ${n} établissement${n > 1 ? 's' : ''} ? Les e-mails partent immédiatement et ne peuvent pas être rappelés.`}
        confirmLabel="Envoyer"
        onCancel={() => setConfirmer(false)}
        onConfirm={() => envoyer('send')}
        loading={envoi === 'send'}
      />
    </div>
  );
}
