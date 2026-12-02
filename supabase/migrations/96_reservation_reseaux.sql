-- =====================================================================
-- 96 — Lien de réservation, Instagram et Facebook sur les fiches (demande de Kévin, 02/12/2026)
--
-- Le gérant colle son lien de réservation (Sensflow, Planity, TheFork…) : un bouton
-- « Réserver » apparaît sur sa fiche. Il peut aussi indiquer son Instagram et son Facebook.
-- Comme pour le site web (migration 95), seules des adresses http(s) sont acceptées, et
-- Instagram / Facebook doivent pointer vers ces réseaux.
--
-- Retour arrière :
--   DROP TRIGGER IF EXISTS trg_liens_fiche_surs ON public.establishments;
--   DROP FUNCTION IF EXISTS public.pn_liens_fiche_surs();
--   ALTER TABLE public.establishments DROP COLUMN IF EXISTS reservation_url,
--     DROP COLUMN IF EXISTS instagram_url, DROP COLUMN IF EXISTS facebook_url;
--   puis relancer le bloc 2 de la migration 85.
-- =====================================================================

ALTER TABLE public.establishments ADD COLUMN IF NOT EXISTS reservation_url text;
ALTER TABLE public.establishments ADD COLUMN IF NOT EXISTS instagram_url text;
ALTER TABLE public.establishments ADD COLUMN IF NOT EXISTS facebook_url text;

-- Contrôle et mise en forme des trois liens.
CREATE OR REPLACE FUNCTION public.pn_lien_sur(p text, p_hotes text DEFAULT NULL)
RETURNS text LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $$
DECLARE
  v text := btrim(coalesce(p, ''));
  hote text;
BEGIN
  IF v = '' THEN RETURN NULL; END IF;
  IF v !~* '^https?://' AND v ~* '^[a-z0-9][a-z0-9.-]*\.[a-z]{2,}([/?#].*)?$' THEN
    v := 'https://' || v;
  END IF;
  IF v !~* '^https?://[^\s/?#]+\.[^\s/?#]+' OR v ~ '\s' THEN
    RAISE EXCEPTION 'LIEN_INVALIDE' USING ERRCODE = '23514';
  END IF;
  IF p_hotes IS NOT NULL THEN
    hote := lower(substring(v from '^https?://([^/?#:]+)'));
    IF hote !~ ('(^|\.)(' || p_hotes || ')$') THEN
      RAISE EXCEPTION 'LIEN_INVALIDE' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN v;
END $$;

CREATE OR REPLACE FUNCTION public.pn_liens_fiche_surs()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.reservation_url := public.pn_lien_sur(NEW.reservation_url);
  NEW.instagram_url := public.pn_lien_sur(NEW.instagram_url, 'instagram\.com');
  NEW.facebook_url := public.pn_lien_sur(NEW.facebook_url, 'facebook\.com|fb\.com|fb\.me');
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_liens_fiche_surs ON public.establishments;
CREATE TRIGGER trg_liens_fiche_surs
  BEFORE INSERT OR UPDATE OF reservation_url, instagram_url, facebook_url ON public.establishments
  FOR EACH ROW EXECUTE FUNCTION public.pn_liens_fiche_surs();

-- ---------------------------------------------------------------------
-- Bloc 2 de la migration 85, relancé : les nouvelles colonnes deviennent lisibles
-- par le site (vue etablissements_publics), les colonnes internes restent cachées.
-- ---------------------------------------------------------------------
DO $$
DECLARE
  internes text[] := ARRAY['stripe_customer_id', 'stripe_subscription_id', 'contact_email', 'outreach_sent_at'];
  cols text;
BEGIN
  SELECT string_agg(quote_ident(column_name), ', ' ORDER BY ordinal_position) INTO cols
  FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = 'establishments'
    AND column_name <> ALL (internes);

  EXECUTE 'REVOKE SELECT ON public.establishments FROM anon, authenticated, PUBLIC';
  EXECUTE format('GRANT SELECT (%s) ON public.establishments TO anon, authenticated', cols);

  EXECUTE 'DROP VIEW IF EXISTS public.etablissements_publics';
  EXECUTE format(
    'CREATE VIEW public.etablissements_publics WITH (security_invoker = true) AS SELECT %s FROM public.establishments',
    cols);
  EXECUTE 'GRANT SELECT ON public.etablissements_publics TO anon, authenticated';
END $$;

-- Vérification : les trois colonnes sont lisibles par le site, les colonnes internes non.
SELECT
  (SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public'
     AND table_name = 'etablissements_publics' AND column_name IN ('reservation_url', 'instagram_url', 'facebook_url')) AS nouvelles_colonnes,
  (SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public'
     AND table_name = 'etablissements_publics' AND column_name IN ('stripe_customer_id', 'stripe_subscription_id', 'contact_email', 'outreach_sent_at')) AS colonnes_internes_visibles;
