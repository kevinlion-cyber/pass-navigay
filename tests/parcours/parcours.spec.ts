import { test, expect, type Page } from '@playwright/test';
import { brancher } from './faux-supabase';

// Parcours clés de Pass Navigay (09/12/2026), joués à chaque demande de modification sur GitHub.
// Chaque test ouvre le vrai site (construit pour l'occasion) dans un vrai navigateur, avec un
// faux Supabase (faux-supabase.ts) : aucune donnée réelle n'est lue ni modifiée.
// Un test qui échoue = une croix rouge sur la demande : ne pas fusionner.

/** Erreurs JavaScript de la page : un test échoue si le site « plante ». */
function surveillerErreurs(page: Page): string[] {
  const erreurs: string[] = [];
  page.on('pageerror', (e) => erreurs.push(e.message));
  return erreurs;
}

test.describe('Visiteur sans compte', () => {
  test("l'accueil affiche les lieux sans lire les profils des membres", async ({ page }) => {
    const erreurs = surveillerErreurs(page);
    const journal = await brancher(page, 'visiteur');
    await page.goto('/');
    await expect(page.getByText('Bar Arc-en-ciel').first()).toBeVisible();
    await expect(page.getByText('Brunch des Copains').first()).toBeVisible();
    await page.waitForLoadState('networkidle');
    expect(journal.interdits).toEqual([]);
    expect(erreurs).toEqual([]);
  });

  test("la fiche d'un lieu s'ouvre", async ({ page }) => {
    const erreurs = surveillerErreurs(page);
    const journal = await brancher(page, 'visiteur');
    await page.goto('/lieu/bar-arc-en-ciel');
    await expect(page.getByRole('heading', { name: 'Bar Arc-en-ciel' }).first()).toBeVisible();
    await page.waitForLoadState('networkidle');
    expect(journal.interdits).toEqual([]);
    expect(erreurs).toEqual([]);
  });

  test('une promotion est visible mais son utilisation est réservée aux Premium', async ({ page }) => {
    const erreurs = surveillerErreurs(page);
    const journal = await brancher(page, 'visiteur');
    await page.goto('/promotions/11111111-1111-4111-8111-111111111111');
    await expect(page.getByText('-20 % sur les cocktails').first()).toBeVisible();
    await expect(page.getByText(/réservée aux membres Premium/).first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Utiliser cette promotion' })).toHaveCount(0);
    await page.waitForLoadState('networkidle');
    expect(journal.interdits).toEqual([]);
    expect(erreurs).toEqual([]);
  });

  test("l'administration renvoie vers la connexion", async ({ page }) => {
    await brancher(page, 'visiteur');
    await page.goto('/admin');
    await expect(page).toHaveURL(/\/connexion/);
  });

  test("la page des partenaires s'affiche et ne parle pas que de Montpellier", async ({ page }) => {
    const erreurs = surveillerErreurs(page);
    await brancher(page, 'visiteur');
    await page.goto('/pros');
    await expect(page.getByText('Navigay').first()).toBeVisible();
    await page.waitForLoadState('networkidle');
    // Règle du projet : la page partenaires couvre toute la France, sans citer Montpellier.
    await expect(page.locator('body')).not.toContainText('Montpellier');
    expect(erreurs).toEqual([]);
  });

  test("les conditions générales d'utilisation s'affichent", async ({ page }) => {
    const erreurs = surveillerErreurs(page);
    await brancher(page, 'visiteur');
    await page.goto('/legal/cgu');
    await expect(page.getByRole('heading', { name: /Conditions générales/ }).first()).toBeVisible();
    expect(erreurs).toEqual([]);
  });
});

test.describe('Désinscription des e-mails aux établissements', () => {
  test('un lien valide désinscrit', async ({ page }) => {
    await brancher(page, 'visiteur');
    await page.goto(`/desinscription?h=${'a'.repeat(64)}&t=${'b'.repeat(64)}`);
    await expect(page.getByRole('heading', { name: 'Vous êtes désinscrit' })).toBeVisible();
  });

  test('un lien abîmé est refusé', async ({ page }) => {
    await brancher(page, 'visiteur');
    await page.goto(`/desinscription?h=${'a'.repeat(64)}&t=${'c'.repeat(64)}`);
    await expect(page.getByRole('heading', { name: 'Lien non reconnu' })).toBeVisible();
  });
});

test.describe('Membre gratuit', () => {
  test('la liste des membres est réservée aux Premium', async ({ page }) => {
    const erreurs = surveillerErreurs(page);
    const journal = await brancher(page, 'gratuit');
    await page.goto('/membres');
    await expect(page.getByText('Réservé aux membres Premium').first()).toBeVisible();
    await page.waitForLoadState('networkidle');
    expect(journal.interdits).toEqual([]);
    expect(erreurs).toEqual([]);
  });

  test("l'administration est refusée", async ({ page }) => {
    await brancher(page, 'gratuit');
    await page.goto('/admin');
    await expect(page.getByRole('heading', { name: 'Accès réservé' })).toBeVisible();
  });
});

test.describe('Membre Premium', () => {
  test('peut utiliser une promotion', async ({ page }) => {
    const erreurs = surveillerErreurs(page);
    await brancher(page, 'premium');
    await page.goto('/promotions/11111111-1111-4111-8111-111111111111');
    await expect(page.getByText('-20 % sur les cocktails').first()).toBeVisible();
    await expect(page.getByRole('button', { name: /Utiliser cette promotion/ })).toBeVisible();
    expect(erreurs).toEqual([]);
  });
});

test.describe('Réponses sensibles (migration 101)', () => {
  test('un Premium voit les réponses visibles en ouvrant un profil, lues une fiche à la fois', async ({ page }) => {
    const erreurs = surveillerErreurs(page);
    const journal = await brancher(page, 'premium');
    await page.goto('/profil/m2');
    await expect(page.getByText('il', { exact: true })).toBeVisible();
    expect(journal.appels).toContain('profil_reponses_sensibles');
    expect(erreurs).toEqual([]);
  });
});

test.describe('Administrateur', () => {
  test("la double authentification est exigée avant d'entrer", async ({ page }) => {
    await brancher(page, 'admin');
    await page.goto('/admin');
    await expect(page.getByRole('heading', { name: 'Double authentification' })).toBeVisible();
    await expect(page.getByText('Tableau de bord')).toHaveCount(0);
  });

  test('le module d\'e-mails aux établissements calcule les destinataires', async ({ page }) => {
    const erreurs = surveillerErreurs(page);
    const journal = await brancher(page, 'admin', { doubleAuth: true });
    await page.goto('/admin/partenaires');
    await expect(page.getByRole('heading', { name: 'E-mail aux établissements' })).toBeVisible();
    await expect(page.getByText('8 destinataires', { exact: false })).toBeVisible();
    expect(journal.appels.some((a) => a.startsWith('prospection') && a.includes('"mode":"count"'))).toBe(true);
    expect(erreurs).toEqual([]);
  });

  test('la liste des membres distingue les membres utilisateurs des pros', async ({ page }) => {
    const erreurs = surveillerErreurs(page);
    const journal = await brancher(page, 'admin', { doubleAuth: true });
    await page.goto('/admin/membres');
    await expect(page.getByText(/2\s+comptes pro/)).toBeVisible();
    await expect(page.locator('text="Membre" >> visible=true').first()).toBeVisible();
    await page.getByLabel('Type de compte').selectOption('pro');
    await expect.poll(() => journal.appels.some((a) => a.includes('/profiles') && a.includes('id=in.%28pro1%2Cpro2%29'))).toBe(true);
    await page.getByLabel('Type de compte').selectOption('membre');
    await expect.poll(() => journal.appels.some((a) => a.includes('/profiles') && a.includes('id=not.in.%28pro1%2Cpro2%29'))).toBe(true);
    expect(erreurs).toEqual([]);
  });

  test("l'invitation à revendiquer est proposée depuis les revendications", async ({ page }) => {
    const erreurs = surveillerErreurs(page);
    const journal = await brancher(page, 'admin', { doubleAuth: true });
    await page.goto('/admin/partenaires?type=revendication');
    await expect(page.getByPlaceholder("Objet de l'e-mail")).toHaveValue('{nom}, vos clients vous ont repéré comme lieu LGBT-friendly');
    await expect(page.getByText('[Bouton : Revendiquer ma fiche gratuitement]')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Envoyer à 8' })).toBeVisible();
    expect(journal.appels.some((a) => a.includes('"type":"revendication"') && a.includes('"statuts":["non_inscrit"]'))).toBe(true);
    expect(erreurs).toEqual([]);
  });
});
