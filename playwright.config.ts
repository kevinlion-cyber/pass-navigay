import { defineConfig, devices } from '@playwright/test';

// Tests des parcours clés (09/12/2026) : `npm run test:parcours`.
// Le site est construit avec un faux Supabase (127.0.0.1:54321, intercepté dans les tests),
// sans clé Google Maps ni Stripe : aucun service réel n'est appelé.
const PORT = 4174;

export default defineConfig({
  testDir: 'tests/parcours',
  timeout: 30_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    locale: 'fr-FR',
    timezoneId: 'Europe/Paris',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    // Sur un poste sans les navigateurs de Playwright, PN_CHROME peut désigner Chrome.
    launchOptions: process.env.PN_CHROME ? { executablePath: process.env.PN_CHROME } : {},
  },
  projects: [
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
    { name: 'ordinateur', use: { ...devices['Desktop Chrome'] } },
  ],
  webServer: {
    command: `npx vite build --outDir dist-tests --emptyOutDir && npx vite preview --outDir dist-tests --port ${PORT} --strictPort --host 127.0.0.1`,
    url: `http://127.0.0.1:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
    env: {
      VITE_SUPABASE_URL: 'http://127.0.0.1:54321',
      VITE_SUPABASE_ANON_KEY: 'cle-de-test',
      VITE_GOOGLE_MAPS_KEY: '',
      VITE_STRIPE_PUBLISHABLE_KEY: '',
    },
  },
});
