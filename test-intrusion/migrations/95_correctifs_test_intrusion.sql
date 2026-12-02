-- =====================================================================
-- 95 — Correctifs du test d'intrusion (1er décembre 2026, décision de Kévin du 01/12)
--
-- 1. Site web d'une fiche : seules les adresses http:// ou https:// sont acceptées.
--    Avant, un gérant pouvait enregistrer un lien « javascript:… » qui lance du code
--    au clic (MOYEN). Une adresse sans « https:// » (ex. www.site.fr) est complétée.
-- 2. Adresse IP de l'appelant (limites de débit) : la base croyait la première adresse
--    de X-Forwarded-For, que l'appelant peut inventer (sonde du 02/12 sur la copie de
--    test : « 203.0.113.7,<vraie IP> »). On prend désormais CF-Connecting-IP, posé par
--    Cloudflare, puis la DERNIÈRE adresse de X-Forwarded-For (FAIBLE).
-- 3. Questionnaire public : 10 réponses par adresse IP et par heure au plus (FAIBLE).
--
-- Retour arrière :
--   DROP TRIGGER IF EXISTS trg_site_web_sur ON public.establishments;
--   DROP FUNCTION IF EXISTS public.pn_site_web_sur();
--   DROP TRIGGER IF EXISTS trg_survey_limite ON public.survey_responses;
--   DROP FUNCTION IF EXISTS public.pn_survey_limite();
--   puis recréer pn_ip_appelant() depuis la migration 90.
-- =====================================================================

-- 1. Site web sûr ------------------------------------------------------
CREATE OR REPLACE FUNCTION public.pn_site_web_sur()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  v text := btrim(coalesce(NEW.website, ''));
BEGIN
  IF v = '' THEN
    NEW.website := NULL;
    RETURN NEW;
  END IF;
  -- « www.site.fr » ou « site.fr/page » : on complète avec https://
  IF v !~* '^https?://' AND v ~* '^[a-z0-9][a-z0-9.-]*\.[a-z]{2,}([/?#].*)?$' THEN
    v := 'https://' || v;
  END IF;
  IF v !~* '^https?://[^\s/?#]+\.[^\s/?#]+' OR v ~ '\s' THEN
    RAISE EXCEPTION 'SITE_WEB_INVALIDE' USING ERRCODE = '23514',
      HINT = 'Le site web doit être une adresse commençant par https://';
  END IF;
  NEW.website := v;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_site_web_sur ON public.establishments;
CREATE TRIGGER trg_site_web_sur
  BEFORE INSERT OR UPDATE OF website ON public.establishments
  FOR EACH ROW EXECUTE FUNCTION public.pn_site_web_sur();

-- 2. Adresse IP fiable -------------------------------------------------
CREATE OR REPLACE FUNCTION public.pn_ip_appelant()
RETURNS text LANGUAGE sql STABLE SET search_path = public AS $$
  WITH h AS (SELECT current_setting('request.headers', true)::json AS j)
  SELECT coalesce(
    nullif(btrim(j ->> 'cf-connecting-ip'), ''),
    nullif(btrim(regexp_replace(coalesce(j ->> 'x-forwarded-for', ''), '^.*,', '')), ''),
    'inconnue')
  FROM h;
$$;
REVOKE ALL ON FUNCTION public.pn_ip_appelant() FROM PUBLIC, anon, authenticated;

-- 3. Questionnaire public limité ---------------------------------------
CREATE OR REPLACE FUNCTION public.pn_survey_limite()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.pn_limite('survey:' || public.pn_ip_appelant(), 10, 3600) THEN
    RAISE EXCEPTION 'TROP_DE_REPONSES' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.pn_survey_limite() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_survey_limite ON public.survey_responses;
CREATE TRIGGER trg_survey_limite
  BEFORE INSERT ON public.survey_responses
  FOR EACH ROW EXECUTE FUNCTION public.pn_survey_limite();

-- Vérification : les trois éléments existent.
SELECT
  (SELECT count(*) FROM pg_trigger WHERE tgname = 'trg_site_web_sur') AS site_web,
  (SELECT count(*) FROM pg_trigger WHERE tgname = 'trg_survey_limite') AS questionnaire,
  (SELECT prosrc LIKE '%cf-connecting-ip%' FROM pg_proc WHERE proname = 'pn_ip_appelant') AS ip_fiable;
