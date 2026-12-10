-- =====================================================================
-- 101 — Réponses sensibles lisibles une fiche à la fois, avec limite (10/12/2026)
--
-- Constat : un compte Premium pouvait, en interrogeant directement la base, télécharger d'un coup
-- l'identité de genre, les pronoms, l'orientation et « ce que je recherche » de tous les membres qui
-- les ont rendus visibles (vue public_profiles). Risque : constitution d'un fichier de personnes LGBT
-- (analyse d'impact, mesure « consultation anormale de profils »). Décisions de Kévin (10/12/2026) :
-- limite de 50 profils différents par jour, pronoms retirés de la liste des membres.
--
-- Cette migration :
--   1. retire ces quatre réponses de la vue public_profiles (sauf pour le membre lui-même et les admins) ;
--   2. crée profil_reponses_sensibles(id) : mêmes règles qu'avant (Premium, consentement, visibilité
--      choisie, membres bloqués exclus), une fiche à la fois, chaque consultation notée ;
--   3. au-delà de 50 profils différents par jour : plus de réponses sensibles ce jour-là, et une alerte
--      dans consultations_anormales (Admin → Signalements, admin_consultations_anormales()) ;
--   4. journal effacé après 90 jours (tâche pn-purge-consultations).
-- Sécurité : la migration s'arrête sans rien changer si la vue en production n'a pas la forme attendue.
-- Peut être relancée sans risque. Retour arrière : audit/correctifs/101_reponses_sensibles_retour.sql.
-- =====================================================================

-- 0. Contrôle : la vue en production doit être celle de la migration 69.
DO $$
DECLARE v_cols text;
BEGIN
  SELECT string_agg(column_name, ',' ORDER BY ordinal_position) INTO v_cols
  FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'public_profiles';
  IF v_cols IS DISTINCT FROM 'id,username,avatar_url,bio,is_premium,is_admin,premium_expires_at,stripe_customer_id,theme,show_onboarding,show_disclaimer,created_at,favorite_categories,last_active_at,prenom,nom,phone,gender_identity,pronouns,attracted_to,orientation,looking_for,relationship_intensity,vibe,evening_energy,green_flags,red_flags,community_involvement,community_goals,ideal_type,deal_breaker,what_i_bring,if_i_were_vibe,if_i_were_music,if_i_were_energy,late_truth,questionnaire_completed,profile_visibility,email,is_verified,premium_billing_interval,city,account_type,gallery_urls' THEN
    RAISE EXCEPTION 'Vue public_profiles différente de celle attendue : migration arrêtée, rien n''a été modifié. Colonnes trouvées : %', v_cols;
  END IF;
END $$;

-- 1. Vue : les quatre réponses sensibles ne sont plus lisibles en liste.
CREATE OR REPLACE VIEW public.public_profiles
WITH (security_invoker = false) AS
SELECT
  p.id,
  p.username,
  p.avatar_url,
  CASE WHEN v.full OR v.prem THEN p.bio END                                   AS bio,
  p.is_premium,
  CASE WHEN v.full THEN p.is_admin ELSE false END                             AS is_admin,
  CASE WHEN v.full THEN p.premium_expires_at END                              AS premium_expires_at,
  NULL::text                                                                  AS stripe_customer_id,
  CASE WHEN v.full THEN p.theme END                                           AS theme,
  CASE WHEN v.full THEN p.show_onboarding END                                 AS show_onboarding,
  CASE WHEN v.full THEN p.show_disclaimer END                                 AS show_disclaimer,
  p.created_at,
  p.favorite_categories,
  CASE WHEN v.full OR v.prem THEN p.last_active_at END                        AS last_active_at,
  p.prenom,
  CASE WHEN v.full THEN p.nom ELSE left(p.nom, 1) END                         AS nom,
  NULL::text                                                                  AS phone,
  CASE WHEN v.full THEN p.gender_identity END AS gender_identity,  -- une seule fiche à la fois : profil_reponses_sensibles()
  CASE WHEN v.full THEN p.pronouns END AS pronouns,  -- une seule fiche à la fois : profil_reponses_sensibles()
  CASE WHEN v.full THEN p.attracted_to END                                    AS attracted_to,
  CASE WHEN v.full THEN p.orientation END AS orientation,  -- une seule fiche à la fois : profil_reponses_sensibles()
  CASE WHEN v.full THEN p.looking_for END AS looking_for,  -- une seule fiche à la fois : profil_reponses_sensibles()
  CASE WHEN v.full THEN p.relationship_intensity END                          AS relationship_intensity,
  CASE WHEN v.full OR (v.prem AND p.profile_visibility->>'vibe'            = 'true') THEN p.vibe            END AS vibe,
  CASE WHEN v.full OR (v.prem AND p.profile_visibility->>'evening_energy'  = 'true') THEN p.evening_energy  END AS evening_energy,
  CASE WHEN v.full OR (v.prem AND p.profile_visibility->>'green_flags'     = 'true') THEN p.green_flags     END AS green_flags,
  CASE WHEN v.full THEN p.red_flags END                                       AS red_flags,
  CASE WHEN v.full THEN p.community_involvement END                           AS community_involvement,
  CASE WHEN v.full THEN p.community_goals END                                 AS community_goals,
  CASE WHEN v.full THEN p.ideal_type END                                      AS ideal_type,
  CASE WHEN v.full THEN p.deal_breaker END                                    AS deal_breaker,
  CASE WHEN v.full OR (v.prem AND p.profile_visibility->>'what_i_bring'    = 'true') THEN p.what_i_bring    END AS what_i_bring,
  CASE WHEN v.full OR (v.prem AND p.profile_visibility->>'if_i_were_vibe'  = 'true') THEN p.if_i_were_vibe  END AS if_i_were_vibe,
  CASE WHEN v.full OR (v.prem AND p.profile_visibility->>'if_i_were_music' = 'true') THEN p.if_i_were_music END AS if_i_were_music,
  CASE WHEN v.full THEN p.if_i_were_energy END                                AS if_i_were_energy,
  CASE WHEN v.full OR (v.prem AND p.profile_visibility->>'late_truth'      = 'true') THEN p.late_truth      END AS late_truth,
  p.questionnaire_completed,
  CASE WHEN v.full OR v.prem THEN p.profile_visibility END                    AS profile_visibility,
  NULL::text                                                                  AS email,
  p.is_verified,
  CASE WHEN v.full THEN p.premium_billing_interval END                        AS premium_billing_interval,
  CASE WHEN v.full OR v.prem THEN p.city END                                  AS city,
  p.account_type,
  CASE WHEN v.full OR v.prem THEN p.gallery_urls END                          AS gallery_urls
FROM public.profiles p
CROSS JOIN LATERAL (
  SELECT (p.id = auth.uid() OR public.is_admin()) AS full,
         public.viewer_is_premium()               AS prem
) v
-- Blocage (E4) : deux membres qui se sont bloqués ne se voient plus.
WHERE NOT public.is_blocked_between(auth.uid(), p.id);

-- 2. Journal des consultations (une ligne par membre, profil et jour) et alertes.
CREATE TABLE IF NOT EXISTS public.consultations_profils (
  lecteur uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  profil uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  jour date NOT NULL DEFAULT (now() AT TIME ZONE 'Europe/Paris')::date,
  PRIMARY KEY (lecteur, jour, profil)
);
ALTER TABLE public.consultations_profils ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.consultations_profils FROM anon, authenticated;

CREATE TABLE IF NOT EXISTS public.consultations_anormales (
  lecteur uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  jour date NOT NULL,
  tentatives_refusees int NOT NULL DEFAULT 1,
  premiere_alerte timestamptz NOT NULL DEFAULT now(),
  traitee_le timestamptz,
  PRIMARY KEY (lecteur, jour)
);
ALTER TABLE public.consultations_anormales ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.consultations_anormales FROM anon, authenticated;

-- 3. Lecture des réponses sensibles d'UN profil.
CREATE OR REPLACE FUNCTION public.profil_reponses_sensibles(p_id uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_moi uuid := auth.uid();
  v_jour date := (now() AT TIME ZONE 'Europe/Paris')::date;
  v_limite constant int := 50;
  v_deja boolean;
  v_nb int;
  p public.profiles%ROWTYPE;
BEGIN
  IF v_moi IS NULL OR p_id IS NULL THEN RETURN '{}'::jsonb; END IF;
  SELECT * INTO p FROM public.profiles WHERE id = p_id;
  IF NOT FOUND THEN RETURN '{}'::jsonb; END IF;

  -- Le membre lui-même et les admins : tout, sans compter.
  IF p_id = v_moi OR coalesce(public.is_admin(), false) THEN
    RETURN jsonb_build_object('gender_identity', p.gender_identity, 'pronouns', p.pronouns,
                              'orientation', p.orientation, 'looking_for', p.looking_for);
  END IF;

  -- Mêmes règles qu'avant : lecteur Premium, pas de blocage entre les deux, consentement du membre.
  IF NOT public.viewer_is_premium() OR public.is_blocked_between(v_moi, p_id) OR p.sensitive_consent_at IS NULL THEN
    RETURN '{}'::jsonb;
  END IF;

  -- Limite : 50 profils différents par jour (rouvrir un profil déjà vu ne compte pas).
  SELECT EXISTS (SELECT 1 FROM public.consultations_profils WHERE lecteur = v_moi AND jour = v_jour AND profil = p_id) INTO v_deja;
  IF NOT v_deja THEN
    SELECT count(*) INTO v_nb FROM public.consultations_profils WHERE lecteur = v_moi AND jour = v_jour;
    IF v_nb >= v_limite THEN
      INSERT INTO public.consultations_anormales (lecteur, jour) VALUES (v_moi, v_jour)
      ON CONFLICT (lecteur, jour) DO UPDATE SET tentatives_refusees = consultations_anormales.tentatives_refusees + 1;
      RETURN jsonb_build_object('limite', true);
    END IF;
    INSERT INTO public.consultations_profils (lecteur, profil, jour) VALUES (v_moi, p_id, v_jour) ON CONFLICT DO NOTHING;
  END IF;

  RETURN jsonb_build_object(
    'gender_identity', CASE WHEN p.profile_visibility->>'gender_identity' = 'true' THEN p.gender_identity END,
    'pronouns',        CASE WHEN p.profile_visibility->>'pronouns'        = 'true' THEN p.pronouns END,
    'orientation',     CASE WHEN p.profile_visibility->>'orientation'     = 'true' THEN p.orientation END,
    'looking_for',     CASE WHEN p.profile_visibility->>'looking_for'     = 'true' THEN to_jsonb(p.looking_for) END
  );
END $$;
REVOKE ALL ON FUNCTION public.profil_reponses_sensibles(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.profil_reponses_sensibles(uuid) TO authenticated;

-- 4. Pour Admin → Signalements : consultations anormales (pseudo du compte, jour, tentatives refusées).
CREATE OR REPLACE FUNCTION public.admin_consultations_anormales()
RETURNS TABLE (lecteur uuid, pseudo text, jour date, profils_ouverts bigint, tentatives_refusees int, premiere_alerte timestamptz, traitee_le timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT coalesce(public.is_admin(), false) THEN RAISE EXCEPTION 'Accès réservé aux administrateurs' USING ERRCODE = '42501'; END IF;
  RETURN QUERY
  SELECT a.lecteur, pr.username, a.jour,
         (SELECT count(*) FROM public.consultations_profils c WHERE c.lecteur = a.lecteur AND c.jour = a.jour),
         a.tentatives_refusees, a.premiere_alerte, a.traitee_le
  FROM public.consultations_anormales a LEFT JOIN public.profiles pr ON pr.id = a.lecteur
  ORDER BY a.traitee_le NULLS FIRST, a.premiere_alerte DESC LIMIT 200;
END $$;
REVOKE ALL ON FUNCTION public.admin_consultations_anormales() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_consultations_anormales() TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_traiter_consultation_anormale(p_lecteur uuid, p_jour date)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT coalesce(public.is_admin(), false) THEN RAISE EXCEPTION 'Accès réservé aux administrateurs' USING ERRCODE = '42501'; END IF;
  UPDATE public.consultations_anormales SET traitee_le = now() WHERE lecteur = p_lecteur AND jour = p_jour;
END $$;
REVOKE ALL ON FUNCTION public.admin_traiter_consultation_anormale(uuid, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_traiter_consultation_anormale(uuid, date) TO authenticated;

-- 5. Conservation : journal 90 jours, alertes traitées 1 an.
DO $$ BEGIN PERFORM cron.unschedule('pn-purge-consultations'); EXCEPTION WHEN OTHERS THEN NULL; END $$;
SELECT cron.schedule('pn-purge-consultations', '50 4 * * *', $cron$
  DELETE FROM public.consultations_profils WHERE jour < (now() AT TIME ZONE 'Europe/Paris')::date - 90;
  DELETE FROM public.consultations_anormales WHERE traitee_le IS NOT NULL AND traitee_le < now() - interval '1 year';
$cron$);

-- Contrôle : doit afficher « prêt ».
SELECT CASE WHEN to_regprocedure('public.profil_reponses_sensibles(uuid)') IS NOT NULL
             AND EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'pn-purge-consultations') THEN 'prêt' ELSE 'ERREUR' END AS reponses_sensibles;
