-- =====================================================================
-- 98 — Événements passés effacés automatiquement (choix de Kévin, 09/12/2026)
--
-- Les événements passés ne s'affichent déjà plus sur le site public ; ils sont maintenant
-- masqués aussi dans Admin → Événements (bouton « Afficher les événements passés ») et dans
-- l'espace pro. Chaque nuit à 4 h 25 UTC, la fonction purge-evenements efface ceux qui sont
-- terminés depuis plus de 30 jours, avec leur image.
-- À FAIRE après cette migration : créer la fonction purge-evenements (JWT désactivé).
-- Retour arrière : SELECT cron.unschedule('pn-purge-evenements');
-- =====================================================================

CREATE EXTENSION IF NOT EXISTS pg_net;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM vault.secrets WHERE name = 'pn_purge_evenements') THEN
    PERFORM vault.create_secret(
      encode(extensions.gen_random_bytes(32), 'hex'),
      'pn_purge_evenements',
      'En-tête x-pn-cron de la fonction purge-evenements (migration 98)'
    );
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.pn_verifier_secret_evenements(p_secret text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, vault AS $$
  SELECT coalesce(length(p_secret) >= 32 AND p_secret = (
    SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'pn_purge_evenements' LIMIT 1
  ), false);
$$;
REVOKE ALL ON FUNCTION public.pn_verifier_secret_evenements(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pn_verifier_secret_evenements(text) TO service_role;

DO $$ BEGIN PERFORM cron.unschedule('pn-purge-evenements'); EXCEPTION WHEN OTHERS THEN NULL; END $$;
SELECT cron.schedule(
  'pn-purge-evenements',
  '25 4 * * *',
  $cron$
  SELECT net.http_post(
    url := 'https://fbblzyiotqjmqxexvogs.supabase.co/functions/v1/purge-evenements',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-pn-cron', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'pn_purge_evenements' LIMIT 1)
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
  $cron$
);

-- Vérification : une ligne. Les deux premières colonnes doivent valoir « true » ;
-- « a_effacer_cette_nuit » = nombre d'événements terminés depuis plus de 30 jours.
SELECT
  EXISTS (SELECT 1 FROM vault.secrets WHERE name = 'pn_purge_evenements')     AS secret_cree,
  EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'pn-purge-evenements')       AS tache_planifiee,
  (SELECT count(*) FROM public.events
   WHERE coalesce(end_date, event_date) < now() - interval '30 days')         AS a_effacer_cette_nuit;
