-- =====================================================================
-- 90 — Protection contre les abus et durées de conservation (audit externe, lot 6)
-- 29/11/2026
--
-- A18/A19/A20  Limites de débit : un même appareil (adresse IP) ou une même session ne
--   peut plus appeler en rafale la recherche d'adresses, l'enregistrement des statistiques
--   ou la recherche de fiches existantes. Compteurs dans limites_debit (adresse IP jamais
--   stockée en clair : empreinte), effacés après 24 heures.
-- A13  Durées de conservation complétées (voir docs/CONSERVATION-DONNEES.md) :
--   - hubspot_sync : demandes d'effacement terminées supprimées après 30 jours ;
--   - limites_debit : 24 heures ;
--   - signatures_pros : n'étaient plus gardées si la fiche était supprimée ; désormais gardées
--     5 ans après la suppression de la fiche (preuve contractuelle), avec le nom de la fiche.
-- Retour arrière : 90_retour_arriere.sql
-- =====================================================================

BEGIN;

-- ---------------------------------------------------------------------
-- 1. Compteurs de limites de débit
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.limites_debit (
  cle text NOT NULL,          -- empreinte (sha256) de « type:adresse IP » ou « type:session »
  fenetre bigint NOT NULL,    -- numéro de la tranche de temps
  n integer NOT NULL DEFAULT 0,
  cree_le timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (cle, fenetre)
);
ALTER TABLE public.limites_debit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.limites_debit FROM anon, authenticated;

-- Renvoie true si l'appel est permis (moins de p_max appels dans la tranche de p_secondes).
CREATE OR REPLACE FUNCTION public.pn_limite(p_cle text, p_max integer, p_secondes integer)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_fenetre bigint := floor(extract(epoch FROM clock_timestamp()) / greatest(p_secondes, 1));
  v_cle text := encode(sha256(convert_to(coalesce(p_cle, '?'), 'UTF8')), 'hex');
  v_n integer;
BEGIN
  INSERT INTO public.limites_debit (cle, fenetre, n) VALUES (v_cle, v_fenetre, 1)
  ON CONFLICT (cle, fenetre) DO UPDATE SET n = public.limites_debit.n + 1
  RETURNING n INTO v_n;
  -- Ménage de temps en temps (1 appel sur 200) : compteurs de plus de 24 h.
  IF random() < 0.005 THEN
    DELETE FROM public.limites_debit WHERE cree_le < now() - interval '24 hours';
  END IF;
  RETURN v_n <= p_max;
END $$;
REVOKE ALL ON FUNCTION public.pn_limite(text, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pn_limite(text, integer, integer) TO service_role;

-- Adresse IP de l'appelant, telle que transmise par Supabase (première adresse de la chaîne).
CREATE OR REPLACE FUNCTION public.pn_ip_appelant()
RETURNS text LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT coalesce(
    nullif(btrim(split_part(coalesce(current_setting('request.headers', true)::json ->> 'x-forwarded-for', ''), ',', 1)), ''),
    current_setting('request.headers', true)::json ->> 'cf-connecting-ip',
    'inconnue');
$$;
REVOKE ALL ON FUNCTION public.pn_ip_appelant() FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------
-- 2. A20 — recherche de fiches existantes limitée (fonction de la migration 84 + limite)
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.chercher_fiches_existantes(
  p_email text DEFAULT NULL,
  p_telephones text[] DEFAULT NULL,
  p_nom text DEFAULT NULL,
  p_ville text DEFAULT NULL,
  p_lat double precision DEFAULT NULL,
  p_lng double precision DEFAULT NULL
) RETURNS TABLE (id uuid, name text, city text, address text, deja_geree boolean, raison text)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_domaine text := lower(split_part(btrim(coalesce(p_email, '')), '@', 2));
  v_tels text[];
  v_nom text := btrim(regexp_replace(left(coalesce(p_nom, ''), 80), '[%_\\]', ' ', 'g'));
  v_ville text := btrim(regexp_replace(left(coalesce(p_ville, ''), 60), '[%_\\]', ' ', 'g'));
BEGIN
  -- Audit externe A20 : 30 recherches par adresse IP et par 10 minutes, au-delà rien n'est renvoyé.
  IF NOT public.pn_limite('fiches:' || public.pn_ip_appelant(), 30, 600) THEN
    RETURN;
  END IF;
  -- Domaine utilisable : pas une messagerie grand public, forme « nom.ext » plausible.
  IF v_domaine !~ '^[a-z0-9.-]+\.[a-z]{2,}$' OR length(v_domaine) < 5 OR v_domaine IN (
    'gmail.com','googlemail.com','hotmail.com','hotmail.fr','outlook.com','outlook.fr','live.com','live.fr',
    'msn.com','yahoo.com','yahoo.fr','icloud.com','me.com','mac.com','orange.fr','wanadoo.fr','free.fr',
    'sfr.fr','neuf.fr','laposte.net','bbox.fr','aol.com','gmx.fr','gmx.com','protonmail.com','proton.me',
    'numericable.fr','club-internet.fr','aliceadsl.fr','yopmail.com'
  ) THEN
    v_domaine := NULL;
  END IF;

  -- 9 derniers chiffres de chaque téléphone saisi (au plus 2), si assez longs.
  SELECT array_agg(DISTINCT right(d, 9)) INTO v_tels
  FROM (SELECT regexp_replace(t, '\D', '', 'g') AS d FROM unnest(coalesce(p_telephones[1:2], '{}')) AS t) x
  WHERE length(d) >= 9;

  RETURN QUERY
  WITH candidats AS (
    SELECT e.id, e.name, e.city, e.address, (e.owner_id IS NOT NULL) AS deja_geree, 1 AS rang, 'site'::text AS raison
    FROM public.establishments e
    WHERE v_domaine IS NOT NULL AND coalesce(e.website, '') <> ''
      AND lower(e.website) ~ ('(^|[/.@])' || regexp_replace(v_domaine, '([.\-])', '\\\1', 'g') || '([/:?#]|$)')
    UNION ALL
    SELECT e.id, e.name, e.city, e.address, (e.owner_id IS NOT NULL), 1, 'telephone'
    FROM public.establishments e
    WHERE v_tels IS NOT NULL AND length(regexp_replace(coalesce(e.phone, ''), '\D', '', 'g')) >= 9
      AND right(regexp_replace(e.phone, '\D', '', 'g'), 9) = ANY (v_tels)
    UNION ALL
    SELECT e.id, e.name, e.city, e.address, (e.owner_id IS NOT NULL), 2, 'adresse'
    FROM public.establishments e
    WHERE p_lat IS NOT NULL AND p_lng IS NOT NULL AND p_lat <> 0 AND p_lng <> 0
      AND e.latitude BETWEEN p_lat - 0.00036 AND p_lat + 0.00036
      AND e.longitude BETWEEN p_lng - 0.0005 AND p_lng + 0.0005
    UNION ALL
    SELECT e.id, e.name, e.city, e.address, (e.owner_id IS NOT NULL), 3, 'nom'
    FROM public.establishments e
    WHERE length(v_nom) >= 3 AND e.name ILIKE '%' || v_nom || '%'
      AND (length(v_ville) < 2 OR e.city ILIKE '%' || v_ville || '%')
  ),
  meilleurs AS (
    SELECT DISTINCT ON (c.id) c.* FROM candidats c ORDER BY c.id, c.rang
  )
  SELECT m.id, m.name, m.city, m.address, m.deja_geree, m.raison
  FROM meilleurs m ORDER BY m.rang, m.name LIMIT 3;
END $$;

REVOKE ALL ON FUNCTION public.chercher_fiches_existantes(text, text[], text, text, double precision, double precision) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.chercher_fiches_existantes(text, text[], text, text, double precision, double precision) TO anon, authenticated;

-- ---------------------------------------------------------------------
-- 3. A13 — durées de conservation
-- ---------------------------------------------------------------------
-- Signatures de la Charte : avant, elles étaient effacées en même temps que la fiche
-- (preuve perdue). Désormais elles restent (fiche notée « supprimée ») et le nom de la
-- fiche est recopié sur chaque signature.
ALTER TABLE public.signatures_pros ADD COLUMN IF NOT EXISTS etablissement_nom text;
UPDATE public.signatures_pros s SET etablissement_nom = e.name
FROM public.establishments e WHERE e.id = s.establishment_id AND s.etablissement_nom IS NULL;

CREATE OR REPLACE FUNCTION public.pn_signature_nom_fiche()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.etablissement_nom IS NULL AND NEW.establishment_id IS NOT NULL THEN
    SELECT name INTO NEW.etablissement_nom FROM public.establishments WHERE id = NEW.establishment_id;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS pn_signature_nom_fiche ON public.signatures_pros;
CREATE TRIGGER pn_signature_nom_fiche BEFORE INSERT ON public.signatures_pros
  FOR EACH ROW EXECUTE FUNCTION public.pn_signature_nom_fiche();

ALTER TABLE public.signatures_pros ADD COLUMN IF NOT EXISTS fiche_supprimee_le timestamptz;
CREATE OR REPLACE FUNCTION public.pn_signatures_fiche_supprimee()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE public.signatures_pros SET fiche_supprimee_le = now() WHERE establishment_id = OLD.id;
  RETURN OLD;
END $$;
DROP TRIGGER IF EXISTS pn_signatures_fiche_supprimee ON public.establishments;
CREATE TRIGGER pn_signatures_fiche_supprimee BEFORE DELETE ON public.establishments
  FOR EACH ROW EXECUTE FUNCTION public.pn_signatures_fiche_supprimee();

DO $$
DECLARE c text;
BEGIN
  FOR c IN SELECT conname FROM pg_constraint
           WHERE conrelid = 'public.signatures_pros'::regclass AND contype = 'f'
             AND confrelid = 'public.establishments'::regclass
  LOOP
    EXECUTE format('ALTER TABLE public.signatures_pros DROP CONSTRAINT %I', c);
  END LOOP;
END $$;
ALTER TABLE public.signatures_pros ALTER COLUMN establishment_id DROP NOT NULL;
ALTER TABLE public.signatures_pros
  ADD CONSTRAINT signatures_pros_establishment_id_fkey
  FOREIGN KEY (establishment_id) REFERENCES public.establishments(id) ON DELETE SET NULL;

CREATE OR REPLACE FUNCTION public.purge_conservation_lot6()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  DELETE FROM public.limites_debit WHERE cree_le < now() - interval '24 hours';
  -- Effacements HubSpot faits depuis plus de 30 jours : la trace n'est plus utile.
  DELETE FROM public.hubspot_sync
  WHERE cible = 'effacement' AND NOT a_faire AND coalesce(envoye_le, demande_le) < now() - interval '30 days';
  -- Signatures de fiches supprimées depuis plus de 5 ans (preuve contractuelle échue).
  DELETE FROM public.signatures_pros
  WHERE establishment_id IS NULL AND coalesce(fiche_supprimee_le, signe_le) < now() - interval '5 years';
END $$;
REVOKE ALL ON FUNCTION public.purge_conservation_lot6() FROM PUBLIC, anon, authenticated;

COMMIT;

SELECT cron.unschedule(jobid) FROM cron.job WHERE jobname = 'pn-purge-conservation';
SELECT cron.schedule('pn-purge-conservation', '58 3 * * *', 'SELECT public.purge_conservation_lot6();');

-- Vérification : une seule ligne avec « true » partout.
SELECT
  (to_regclass('public.limites_debit') IS NOT NULL)                                              AS compteurs,
  pg_get_functiondef('public.chercher_fiches_existantes(text,text[],text,text,double precision,double precision)'::regprocedure) LIKE '%pn_limite%' AS recherche_limitee,
  EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'signatures_pros_establishment_id_fkey' AND confdeltype = 'n') AS signatures_gardees,
  EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'pn-purge-conservation')                        AS purge_planifiee;
