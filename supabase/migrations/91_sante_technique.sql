-- =====================================================================
-- 91 — Page « Santé » de l'admin (rapport d'audit, sections 7 et 9 : observabilité)
-- 29/11/2026
--
-- Avant : si une tâche de nuit, un paiement Stripe ou l'envoi HubSpot échouait, personne
-- ne le voyait. Désormais, Admin → Santé résume en un coup d'œil :
--   - les tâches planifiées (dernière exécution, échecs sur 7 jours) ;
--   - les appels aux fonctions faits par ces tâches (réponses en erreur sur 24 h) ;
--   - les événements Stripe reçus (nouvelle table evenements_stripe, remplie par stripe-webhook) ;
--   - la file HubSpot (en attente, en erreur) ;
--   - les signalements dont l'alerte e-mail n'est pas partie.
-- Aucune donnée personnelle n'est affichée : seulement des nombres, des heures et des
-- messages d'erreur techniques.
-- Retour arrière : DROP FUNCTION public.admin_sante(); DROP TABLE public.evenements_stripe;
-- =====================================================================

BEGIN;

-- Journal des événements Stripe (90 jours). Écrit seulement par la fonction stripe-webhook.
CREATE TABLE IF NOT EXISTS public.evenements_stripe (
  id text PRIMARY KEY,                -- identifiant Stripe de l'événement (evt_…)
  type text NOT NULL,
  statut text NOT NULL CHECK (statut IN ('ok', 'erreur', 'ignore')),
  erreur text,
  tentatives integer NOT NULL DEFAULT 1,
  recu_le timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS evenements_stripe_recu_idx ON public.evenements_stripe (recu_le DESC);
ALTER TABLE public.evenements_stripe ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.evenements_stripe FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.admin_sante()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, cron AS $$
DECLARE
  v_taches jsonb := '[]'::jsonb;
  v_appels jsonb := jsonb_build_object('disponible', false);
  v_stripe jsonb;
  v_hubspot jsonb;
  v_signalements integer := 0;
BEGIN
  IF NOT coalesce(public.is_admin(), false) THEN
    RAISE EXCEPTION 'Réservé aux administrateurs' USING errcode = '42501';
  END IF;

  -- Tâches planifiées
  IF to_regclass('cron.job') IS NOT NULL AND to_regclass('cron.job_run_details') IS NOT NULL THEN
    SELECT coalesce(jsonb_agg(t ORDER BY t->>'nom'), '[]'::jsonb) INTO v_taches FROM (
      SELECT jsonb_build_object(
        'nom', j.jobname,
        'horaire', j.schedule,
        'active', j.active,
        'derniere', d.start_time,
        'statut', d.status,
        'message', left(d.return_message, 300),
        'echecs_7j', (SELECT count(*) FROM cron.job_run_details x
                      WHERE x.jobid = j.jobid AND x.status = 'failed' AND x.start_time > now() - interval '7 days')
      ) AS t
      FROM cron.job j
      LEFT JOIN LATERAL (
        SELECT start_time, status, return_message FROM cron.job_run_details r
        WHERE r.jobid = j.jobid ORDER BY start_time DESC LIMIT 1
      ) d ON true
      WHERE j.jobname LIKE 'pn-%'
    ) s;
  END IF;

  -- Réponses des fonctions appelées par les tâches (pg_net garde environ 6 h d'historique)
  IF to_regclass('net._http_response') IS NOT NULL THEN
    EXECUTE $q$
      SELECT jsonb_build_object(
        'disponible', true,
        'total', count(*),
        'erreurs', count(*) FILTER (WHERE status_code >= 400 OR error_msg IS NOT NULL OR timed_out),
        'derniere_erreur', (SELECT jsonb_build_object('quand', created, 'code', status_code,
                              'message', left(coalesce(error_msg, content::text), 200))
                            FROM net._http_response
                            WHERE status_code >= 400 OR error_msg IS NOT NULL OR timed_out
                            ORDER BY created DESC LIMIT 1))
      FROM net._http_response WHERE created > now() - interval '24 hours'
    $q$ INTO v_appels;
  END IF;

  -- Stripe
  SELECT jsonb_build_object(
    'dernier', max(recu_le),
    'recus_7j', count(*) FILTER (WHERE recu_le > now() - interval '7 days'),
    'erreurs_7j', count(*) FILTER (WHERE statut = 'erreur' AND recu_le > now() - interval '7 days'),
    'derniere_erreur', (SELECT jsonb_build_object('quand', recu_le, 'type', type, 'message', left(erreur, 200))
                        FROM public.evenements_stripe WHERE statut = 'erreur' ORDER BY recu_le DESC LIMIT 1)
  ) INTO v_stripe FROM public.evenements_stripe;

  -- HubSpot
  IF to_regclass('public.hubspot_sync') IS NOT NULL THEN
    SELECT jsonb_build_object(
      'en_attente', count(*) FILTER (WHERE a_faire),
      'en_erreur', count(*) FILTER (WHERE a_faire AND (tentatives >= 3 OR derniere_erreur IS NOT NULL)),
      'derniere_erreur', (SELECT left(derniere_erreur, 200) FROM public.hubspot_sync
                          WHERE derniere_erreur IS NOT NULL ORDER BY demande_le DESC LIMIT 1),
      'dernier_envoi', max(envoye_le)
    ) INTO v_hubspot FROM public.hubspot_sync;
  END IF;

  -- Signalements sans alerte e-mail depuis plus de 15 minutes
  IF to_regclass('public.user_reports') IS NOT NULL THEN
    SELECT count(*) INTO v_signalements FROM public.user_reports
    WHERE alerted_at IS NULL AND created_at < now() - interval '15 minutes' AND created_at > now() - interval '30 days';
  END IF;

  RETURN jsonb_build_object(
    'genere_le', now(),
    'taches', v_taches,
    'appels', v_appels,
    'stripe', v_stripe,
    'hubspot', v_hubspot,
    'signalements_sans_alerte', v_signalements
  );
END $$;
REVOKE ALL ON FUNCTION public.admin_sante() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_sante() TO authenticated;

-- Le journal Stripe est vidé après 90 jours (ajouté à la purge nocturne du lot 6).
CREATE OR REPLACE FUNCTION public.purge_conservation_lot6()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  DELETE FROM public.limites_debit WHERE cree_le < now() - interval '24 hours';
  DELETE FROM public.hubspot_sync
  WHERE cible = 'effacement' AND NOT a_faire AND coalesce(envoye_le, demande_le) < now() - interval '30 days';
  DELETE FROM public.signatures_pros
  WHERE establishment_id IS NULL AND coalesce(fiche_supprimee_le, signe_le) < now() - interval '5 years';
  DELETE FROM public.evenements_stripe WHERE recu_le < now() - interval '90 days';
END $$;
REVOKE ALL ON FUNCTION public.purge_conservation_lot6() FROM PUBLIC, anon, authenticated;

COMMIT;

-- Vérification : une seule ligne avec « true » partout.
SELECT
  (to_regclass('public.evenements_stripe') IS NOT NULL)                          AS journal_stripe,
  (to_regprocedure('public.admin_sante()') IS NOT NULL)                          AS page_sante,
  pg_get_functiondef('public.purge_conservation_lot6()'::regprocedure) LIKE '%evenements_stripe%' AS purge_journal;
