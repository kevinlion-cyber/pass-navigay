// Module 5 : tracker analytics first-party (client). Envoie les événements à
// l'Edge Function `track` en fire-and-forget (keepalive), sans cookie ni SDK tiers.
// Toujours best-effort : ne jette jamais, ne bloque jamais l'UI.
//
// Consentement (CNIL, décision de Kévin du 24/11/2026) : sans accord explicite via
// le bandeau, les statistiques restent ANONYMES — identifiant de visite limité à
// l'onglet (sessionStorage), jamais relié au compte, rien de conservé d'une visite
// à l'autre. Avec accord : identifiant durable et lien avec le compte connecté
// (parcours visibles dans Admin → Utilisateurs).

const SESSION_KEY = 'pn_session_id';
const ATTR_KEY = 'pn_attr';
const CONSENT_KEY = 'pn_analytics_consent';
// Appareil de l'équipe : plus aucune mesure d'audience envoyée (posé à la connexion d'un admin,
// gardé après déconnexion pour que les visites « en visiteur » de Kévin ne gonflent pas les chiffres).
const NE_PAS_COMPTER_KEY = 'pn_ne_pas_compter';
export const CONSENT_CHANGE_EVENT = 'pn-analytics-consent-change';
export const CONSENT_OPEN_EVENT = 'pn-analytics-consent-open';
const ENDPOINT = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/track`;
const ANON = import.meta.env.VITE_SUPABASE_ANON_KEY as string;

export type AnalyticsEvent =
  | 'page_view' | 'search' | 'establishment_view' | 'event_view' | 'promo_view'
  | 'claim_start' | 'claim_submit' | 'register_start' | 'register_complete'
  | 'premium_view' | 'pro_view' | 'outbound_click';

let currentUserId: string | null = null;

function safeGet(k: string): string | null { try { return localStorage.getItem(k); } catch { return null; } }
function safeSet(k: string, v: string): void { try { localStorage.setItem(k, v); } catch { /* webview strict */ } }

function uuid(): string {
  try { if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID(); } catch { /* fallback */ }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

export type AnalyticsConsent = 'granted' | 'denied' | null;

export function getAnalyticsConsent(): AnalyticsConsent {
  const v = safeGet(CONSENT_KEY);
  return v === 'granted' || v === 'denied' ? v : null;
}

export function setAnalyticsConsent(v: 'granted' | 'denied'): void {
  safeSet(CONSENT_KEY, v);
  if (v === 'denied') {
    // Refus : on oublie l'identifiant durable et l'origine de la visite.
    try { localStorage.removeItem(SESSION_KEY); localStorage.removeItem(ATTR_KEY); } catch { /* indisponible */ }
  }
  try { window.dispatchEvent(new Event(CONSENT_CHANGE_EVENT)); } catch { /* sans effet */ }
}

// Rouvre le bandeau (lien « Cookies et statistiques »).
export function openAnalyticsConsent(): void {
  try { window.dispatchEvent(new Event(CONSENT_OPEN_EVENT)); } catch { /* sans effet */ }
}

const granted = () => getAnalyticsConsent() === 'granted';

let tabSessionId: string | null = null;
export function getSessionId(): string {
  if (granted()) {
    let s = safeGet(SESSION_KEY);
    if (!s) { s = uuid(); safeSet(SESSION_KEY, s); }
    return s;
  }
  // Sans accord : identifiant de l'onglet uniquement, oublié à sa fermeture.
  try {
    let s = sessionStorage.getItem(SESSION_KEY);
    if (!s) { s = uuid(); sessionStorage.setItem(SESSION_KEY, s); }
    return s;
  } catch {
    if (!tabSessionId) tabSessionId = uuid();
    return tabSessionId;
  }
}

interface Attribution { referrer: string | null; utm_source: string | null; utm_medium: string | null; utm_campaign: string | null; }

// Attribution 1er contact, capturée une seule fois (referrer externe + UTM du lien d'entrée).
let memAttr: Attribution | null = null;
function getAttribution(): Attribution {
  if (!granted() && memAttr) return memAttr;
  const cached = granted() ? safeGet(ATTR_KEY) : null;
  if (cached) { try { return JSON.parse(cached) as Attribution; } catch { /* recompute */ } }
  let referrer: string | null = null;
  try { if (document.referrer && new URL(document.referrer).host !== location.host) referrer = document.referrer; } catch { /* none */ }
  let utm_source: string | null = null, utm_medium: string | null = null, utm_campaign: string | null = null;
  try {
    const p = new URLSearchParams(location.search);
    utm_source = p.get('utm_source'); utm_medium = p.get('utm_medium'); utm_campaign = p.get('utm_campaign');
  } catch { /* none */ }
  const attr: Attribution = { referrer, utm_source, utm_medium, utm_campaign };
  if (granted()) safeSet(ATTR_KEY, JSON.stringify(attr)); else memAttr = attr;
  return attr;
}

// Relie la session au membre connecté (appelé depuis l'AuthContext).
export function setAnalyticsUser(id: string | null): void { currentUserId = id; }

// Les mesures attendent de savoir si la personne connectée est admin (ou 4 s au plus),
// pour qu'aucune visite d'admin ne parte avant que l'appareil soit marqué.
let pret = false;
const enAttente: (() => void)[] = [];
export function libererAnalytics(): void {
  if (pret) return;
  pret = true;
  enAttente.splice(0).forEach((f) => f());
}
setTimeout(libererAnalytics, 4000);

export function appareilNonCompte(): boolean { return safeGet(NE_PAS_COMPTER_KEY) === '1'; }
// Choix explicite fait dans Admin → Statistiques ('1' ne pas compter, '0' compter) : il est gardé.
export function setAppareilNonCompte(v: boolean): void { safeSet(NE_PAS_COMPTER_KEY, v ? '1' : '0'); }
// À la connexion d'un admin : on marque l'appareil, sauf s'il a choisi d'être compté.
export function marquerAppareilAdmin(): void { if (safeGet(NE_PAS_COMPTER_KEY) === null) safeSet(NE_PAS_COMPTER_KEY, '1'); }

// Jeton de connexion rangé par Supabase dans ce navigateur (clé « sb-…-auth-token »).
function jetonDuCompte(): string | null {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('sb-') && k.endsWith('-auth-token')) {
        const t = JSON.parse(localStorage.getItem(k) || 'null')?.access_token;
        if (typeof t === 'string') return t;
      }
    }
  } catch { /* stockage indisponible */ }
  return null;
}

export function track(name: AnalyticsEvent, payload?: Record<string, unknown>, establishmentId?: string | null): void {
  const path = location.pathname; // page au moment de l'action, même si l'envoi attend
  if (!pret) { enAttente.push(() => envoyer(name, path, payload, establishmentId)); return; }
  envoyer(name, path, payload, establishmentId);
}

// Robots qui exécutent le site comme un navigateur (robot de rendu de Google, outils d'audit,
// navigateurs pilotés) : jamais comptés comme des visiteurs (10/12/2026). Le serveur filtre aussi
// d'après l'en-tête, mais certains robots ne s'annoncent pas assez clairement.
const ROBOT_NAVIGATEUR = /bot|crawl|spider|google(other|-inspectiontool|-read-aloud|-extended)|headless|lighthouse|pagespeed|chrome-lighthouse|gtmetrix|pingdom|uptime|prerender|puppeteer|playwright|selenium/i;
function estUnRobot(): boolean {
  try {
    if (navigator.webdriver) return true;
    return ROBOT_NAVIGATEUR.test(navigator.userAgent || '');
  } catch { return false; }
}

function envoyer(name: AnalyticsEvent, path: string, payload?: Record<string, unknown>, establishmentId?: string | null): void {
  if (appareilNonCompte() || estUnRobot()) return;
  try {
    const attr = getAttribution();
    const body = JSON.stringify({
      session_id: getSessionId(),
      name,
      path,
      establishment_id: establishmentId ?? null,
      user_id: granted() ? currentUserId : null,
      payload: payload ?? {},
      referrer: attr.referrer,
      utm_source: attr.utm_source,
      utm_medium: attr.utm_medium,
      utm_campaign: attr.utm_campaign,
    });
    // Audit externe A19 : quand la visite est reliée au compte (accord donné), le jeton du
    // compte connecté est envoyé pour que le serveur vérifie que c'est bien lui.
    const jeton = granted() && currentUserId ? jetonDuCompte() : null;
    fetch(ENDPOINT, {
      method: 'POST',
      keepalive: true,
      headers: { 'Content-Type': 'application/json', apikey: ANON, Authorization: `Bearer ${jeton ?? ANON}` },
      body,
    }).catch(() => { /* best-effort */ });
  } catch { /* never throw */ }
}

export const trackPageView = (): void => track('page_view');

/** Étapes du parcours d'inscription (Admin → Statistiques, « Parcours d'inscription ») :
 *  invitation_vue → ouverture → pseudo → email → code_envoye (compte créé) → register_complete.
 *  code_erreur : code de vérification refusé. Anonyme, comme le reste des statistiques. */
export type EtapeInscription = 'invitation_vue' | 'ouverture' | 'pseudo' | 'email' | 'code_envoye' | 'code_erreur' | 'erreur_creation';
export const trackEtapeInscription = (etape: EtapeInscription, details: Record<string, string> = {}): void =>
  track('register_start', { etape, ...details });
export const trackSearch = (q: string): void => { const s = q.trim(); if (s.length >= 2) track('search', { q: s }); };
export const trackEstablishmentView = (id: string): void => track('establishment_view', {}, id);
