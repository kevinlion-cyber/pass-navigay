import type { Page, Route } from '@playwright/test';

// Faux Supabase pour les tests des parcours clés (09/12/2026).
// Le site de test est construit avec VITE_SUPABASE_URL=http://127.0.0.1:54321 : chaque appel
// vers cette adresse est intercepté ici, dans le navigateur de test. Aucune vraie donnée,
// aucun vrai compte, aucun appel à la production.
//
// Le faux serveur note aussi les lectures interdites (règles de sécurité du site) pour que
// les tests puissent vérifier qu'elles n'arrivent jamais :
//   - un visiteur sans compte ne lit jamais la vue des profils (migration 85) ;
//   - personne ne lit `establishments` avec select=* (colonnes internes, migration 85) ;
//   - un non-Premium ne lit jamais la table complète `promotions` (seulement `public_promotions`).

export type Profil = 'visiteur' | 'gratuit' | 'premium' | 'admin';

export const SUPABASE = 'http://127.0.0.1:54321';

const LIEUX = [
  { id: 'e1', slug: 'bar-arc-en-ciel', name: 'Bar Arc-en-ciel', category: 'soiree', subcategory: 'Bar gay', city: 'Montpellier', city_slug: 'montpellier', address: '1 rue de la Fête', postal_code: '34000', latitude: 43.611, longitude: 3.877, is_pro: true, is_sponsor: false, owner_id: 'pro1', banner_url: null, logo_url: null, description: 'Un bar chaleureux et inclusif.', charte_signee_le: '2026-11-29T10:00:00Z', amenities: [] },
  { id: 'e2', slug: 'brunch-des-copains', name: 'Brunch des Copains', category: 'manger', subcategory: 'Brunch', city: 'Montpellier', city_slug: 'montpellier', address: '2 rue du Café', postal_code: '34000', latitude: 43.613, longitude: 3.879, is_pro: false, is_sponsor: false, owner_id: null, banner_url: null, logo_url: null, description: '', charte_signee_le: null, amenities: [] },
  { id: 'e3', slug: 'hotel-du-port', name: 'Hôtel du Port', category: 'se_loger', subcategory: 'Hôtel', city: 'Sète', city_slug: 'sete', address: '3 quai du Port', postal_code: '34200', latitude: 43.40, longitude: 3.69, is_pro: true, is_sponsor: false, owner_id: 'pro2', banner_url: null, logo_url: null, description: '', charte_signee_le: null, amenities: [] },
];

const dansUnMois = new Date(Date.now() + 30 * 864e5).toISOString();
const PROMO = {
  id: '11111111-1111-4111-8111-111111111111', establishment_id: 'e1', title: '-20 % sur les cocktails',
  description: 'Sur présentation du Pass, tous les soirs.', promo_type: 'percentage', value: 20, image_url: null,
  valid_from: '2026-01-01T00:00:00Z', valid_until: dansUnMois, is_recurring: false, recurrence_rule: null,
  max_uses: null, current_uses: 0, created_at: '2026-11-01T00:00:00Z',
  establishment: { id: 'e1', name: 'Bar Arc-en-ciel', logo_url: null, city: 'Montpellier', address: '1 rue de la Fête' },
};

const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');

/** Session de connexion factice, rangée là où la bibliothèque Supabase la cherche. */
function session(aal: 'aal1' | 'aal2') {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const jeton = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: 'u1', exp, aal, role: 'authenticated', aud: 'authenticated' })}.c2lnbmF0dXJl`;
  return { access_token: jeton, refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: exp, user: utilisateur() };
}
function utilisateur() {
  return { id: 'u1', aud: 'authenticated', role: 'authenticated', email: 'test@exemple.fr', app_metadata: {}, user_metadata: {}, factors: [], created_at: '2026-01-01T00:00:00Z' };
}
function profil(type: Profil) {
  return {
    id: 'u1', username: 'camille', prenom: 'Camille', nom: 'Test', email: 'test@exemple.fr',
    is_premium: type === 'premium' || type === 'admin', premium_expires_at: type === 'gratuit' ? null : dansUnMois,
    is_admin: type === 'admin', theme: 'dark', show_onboarding: false, show_disclaimer: false,
    notify_messages: false, account_type: 'user', sensitive_consent_at: null, questionnaire_completed: true, gallery_urls: [],
  };
}

export interface Journal { interdits: string[]; appels: string[] }

/** Branche le faux Supabase sur la page et renvoie le journal des appels. */
export async function brancher(page: Page, type: Profil, options: { doubleAuth?: boolean } = {}): Promise<Journal> {
  const journal: Journal = { interdits: [], appels: [] };

  await page.addInitScript(([cle, sess]) => {
    try {
      localStorage.setItem('pn_analytics_consent', 'denied');
      if (sess) localStorage.setItem(cle as string, JSON.stringify(sess));
    } catch { /* stockage indisponible */ }
  }, ['sb-127-auth-token', type === 'visiteur' ? null : session(options.doubleAuth ? 'aal2' : 'aal1')] as const);

  await page.route(`${SUPABASE}/**`, async (route: Route) => {
    const req = route.request();
    const url = new URL(req.url());
    const chemin = url.pathname;
    const unSeul = (req.headers()['accept'] || '').includes('vnd.pgrst.object');
    journal.appels.push(`${req.method()} ${chemin}${url.search}`);

    if (req.method() === 'OPTIONS') return route.fulfill({ status: 200, headers: cors() });

    const repondre = (corps: unknown, statut = 200) =>
      route.fulfill({ status: statut, headers: { ...cors(), 'content-type': 'application/json', 'content-range': '0-0/0' }, body: JSON.stringify(corps) });
    const liste = (lignes: unknown[]) => repondre(unSeul ? (lignes[0] ?? null) : lignes);

    // --- Règles de sécurité surveillées ---
    if (chemin.endsWith('/public_profiles') && type === 'visiteur') {
      journal.interdits.push('visiteur lit public_profiles');
      return repondre({ message: 'permission denied for view public_profiles', code: '42501' }, 401);
    }
    if (chemin.endsWith('/rest/v1/establishments') && /select=(\*|%2A)(&|$)/.test(url.search)) {
      journal.interdits.push(`select=* sur establishments : ${url.search}`);
    }
    if (chemin.endsWith('/rest/v1/promotions') && type !== 'premium' && type !== 'admin') {
      journal.interdits.push('non-Premium lit la table promotions');
    }

    // --- Connexion ---
    if (chemin.startsWith('/auth/v1/user')) return type === 'visiteur' ? repondre({ message: 'non connecté' }, 401) : repondre(utilisateur());
    if (chemin.startsWith('/auth/v1/factors')) return repondre([]);
    if (chemin.startsWith('/auth/v1/')) return repondre({});

    // --- Données ---
    if (chemin.endsWith('/profiles')) return type === 'visiteur' ? liste([]) : liste([profil(type)]);
    if (chemin.endsWith('/establishments') || chemin.endsWith('/etablissements_publics')) {
      const slug = url.searchParams.get('slug');
      const id = url.searchParams.get('id');
      let lignes = LIEUX;
      if (slug?.startsWith('eq.')) lignes = lignes.filter((l) => l.slug === slug.slice(3));
      if (id?.startsWith('eq.')) lignes = lignes.filter((l) => l.id === id.slice(3));
      return liste(lignes);
    }
    if (chemin.endsWith('/promotions') || chemin.endsWith('/public_promotions')) return liste([PROMO]);
    if (chemin.endsWith('/app_settings')) {
      const cle = (url.searchParams.get('key') || '').replace(/^eq\./, '');
      // Textes légaux : un contenu court suffit pour vérifier que la page les affiche.
      if (cle.startsWith('legal_') && cle !== 'legal_custom_pages') return liste([{ key: cle, value: '# Conditions générales d’utilisation\n\nTexte de test.' }]);
      return liste([]);
    }
    if (chemin.endsWith('/public_profiles')) {
      // Profil d'un autre membre : sans réponses sensibles dans la vue (migration 101).
      return liste([{ id: 'm2', username: 'alex', prenom: 'Alex', nom: 'D', is_premium: true, questionnaire_completed: true,
        sensitive_consent_at: null, profile_visibility: { orientation: true, pronouns: true }, orientation: null, pronouns: null,
        gender_identity: null, looking_for: null, gallery_urls: [], created_at: '2026-11-01T00:00:00Z' }]);
    }
    if (chemin.endsWith('/rpc/profil_reponses_sensibles')) {
      journal.appels.push('profil_reponses_sensibles');
      return repondre(type === 'premium' ? { orientation: 'Gay', pronouns: 'il', gender_identity: null, looking_for: null } : {});
    }
    if (chemin.endsWith('/rpc/desinscrire_email')) {
      const corps = req.postDataJSON() as { p_empreinte?: string; p_jeton?: string } | null;
      return repondre(corps?.p_jeton === 'b'.repeat(64));
    }
    if (chemin.endsWith('/functions/v1/prospection')) {
      journal.appels.push(`prospection ${JSON.stringify(req.postDataJSON())}`);
      return repondre({ fiches: 12, adresses: 9, desinscrits: 1, destinataires: 8, max_par_envoi: 60, a_envoyer: 8 });
    }
    if (chemin.endsWith('/rpc/nombre_membres')) return repondre(123);
    if (chemin.endsWith('/rpc/pseudo_disponible')) return repondre(true);

    // Tout le reste : vide (listes vides, aucun objet), comme une base sans données.
    if (chemin.startsWith('/functions/v1/')) return repondre({});
    return repondre(unSeul ? null : []);
  });

  return journal;
}

function cors() {
  return {
    'access-control-allow-origin': '*', 'access-control-allow-headers': '*',
    'access-control-allow-methods': '*', 'access-control-expose-headers': '*',
  };
}
