import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  optimizeDeps: {
    exclude: ['lucide-react'],
  },
  build: {
    rollupOptions: {
      output: {
        // Briques de base rangées dans des fichiers à part (09/12/2026) : elles changent rarement,
        // donc le navigateur des visiteurs les garde en mémoire d'une mise en ligne à l'autre
        // et ne retélécharge que le code du site qui a changé.
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (/node_modules\/(react|react-dom|react-router|react-router-dom|scheduler|@remix-run)\//.test(id)) return 'socle-react';
          if (id.includes('node_modules/@supabase/')) return 'socle-supabase';
          return undefined;
        },
      },
    },
  },
});
