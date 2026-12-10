-- =====================================================================
-- 100 — Parcours d'inscription et visites de robots (10/12/2026)
--
-- Constat de Kévin : les visites augmentent mais personne ne s'inscrit. Cette migration ajoute
-- `admin_parcours_inscription(jours)` pour Admin → Statistiques :
--   - combien de visites (hors robots), combien de visites probablement faites par des robots ;
--   - le parcours d'inscription étape par étape, en nombre de visites distinctes :
--     invitation vue → formulaire ouvert → pseudo → e-mail → compte créé (code envoyé) → inscription
--     terminée ; plus les erreurs (code refusé, création refusée).
-- Les étapes sont envoyées par le site (événement `register_start` avec `payload.etape`) depuis le
-- 10/12/2026 : avant cette date, seules les inscriptions terminées sont connues.
-- Aucune donnée nouvelle n'est collectée par la base ; lecture seule, réservée aux admins (aal2).
-- Peut être relancée sans risque. Retour arrière : DROP FUNCTION public.admin_parcours_inscription(int);
-- =====================================================================

CREATE OR REPLACE FUNCTION public.admin_parcours_inscription(p_jours int DEFAULT 30)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_depuis timestamptz := now() - make_interval(days => greatest(1, least(coalesce(p_jours, 30), 365)));
  v_robot text := 'bot|crawl|spider|google|headless|lighthouse|pagespeed|prerender|puppeteer|playwright|selenium|preview';
  v jsonb;
BEGIN
  IF NOT coalesce(public.is_admin(), false) THEN
    RAISE EXCEPTION 'Accès réservé aux administrateurs' USING ERRCODE = '42501';
  END IF;

  WITH sessions AS (
    SELECT session_id, coalesce(user_agent, '') ~* v_robot AS robot, page_views
    FROM analytics_identities WHERE first_seen >= v_depuis
  ), ev AS (
    SELECT e.session_id, e.name, e.payload->>'etape' AS etape
    FROM analytics_events e
    WHERE e.created_at >= v_depuis AND e.name IN ('register_start', 'register_complete')
      AND NOT EXISTS (SELECT 1 FROM sessions s WHERE s.session_id = e.session_id AND s.robot)
  )
  SELECT jsonb_build_object(
    'jours', greatest(1, least(coalesce(p_jours, 30), 365)),
    'visites', (SELECT count(*) FROM sessions WHERE NOT robot),
    'visites_robots', (SELECT count(*) FROM sessions WHERE robot),
    'visites_une_page', (SELECT count(*) FROM sessions WHERE NOT robot AND coalesce(page_views, 0) <= 1),
    'invitation_vue', (SELECT count(DISTINCT session_id) FROM ev WHERE etape = 'invitation_vue'),
    'ouverture', (SELECT count(DISTINCT session_id) FROM ev WHERE etape = 'ouverture'),
    'pseudo', (SELECT count(DISTINCT session_id) FROM ev WHERE etape = 'pseudo'),
    'email', (SELECT count(DISTINCT session_id) FROM ev WHERE etape = 'email'),
    'code_envoye', (SELECT count(DISTINCT session_id) FROM ev WHERE etape = 'code_envoye'),
    'code_erreur', (SELECT count(DISTINCT session_id) FROM ev WHERE etape = 'code_erreur'),
    'erreur_creation', (SELECT count(DISTINCT session_id) FROM ev WHERE etape = 'erreur_creation'),
    'inscriptions', (SELECT count(DISTINCT session_id) FROM ev WHERE name = 'register_complete'),
    -- Comptes créés mais jamais confirmés par le code reçu par e-mail (signe d'un e-mail non reçu).
    'comptes_non_confirmes', (SELECT count(*) FROM auth.users u WHERE u.created_at >= v_depuis AND u.email_confirmed_at IS NULL),
    'comptes_crees', (SELECT count(*) FROM auth.users u WHERE u.created_at >= v_depuis)
  ) INTO v;
  RETURN v;
END $$;

REVOKE ALL ON FUNCTION public.admin_parcours_inscription(int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_parcours_inscription(int) TO authenticated;

-- Contrôle : doit afficher « prêt ».
SELECT CASE WHEN to_regprocedure('public.admin_parcours_inscription(int)') IS NOT NULL THEN 'prêt' ELSE 'ERREUR' END AS parcours_inscription;
