-- 84 — Inscription Pro : reconnaître automatiquement une fiche déjà présente dans l'annuaire (29/11/2026)
--
-- Pendant l'inscription par la page Pros (avant même la création du compte), on cherche si
-- l'établissement du gérant existe déjà, à partir de ce qu'il a saisi :
--   1. son e-mail pro       → même nom de domaine que le site de la fiche (lecoxbar.fr) ;
--                             les messageries grand public (gmail, orange…) sont ignorées ;
--   2. un téléphone         → mêmes 9 derniers chiffres (« 04 67… » = « +33 4 67… ») ;
--   3. l'adresse choisie    → fiche à moins de ~40 m ;
--   4. le nom (+ la ville)  → nom proche.
-- Ne renvoie que des informations déjà publiques sur la fiche (nom, ville, adresse) et si elle
-- a déjà un gérant (oui / non), jamais qui. 3 résultats au plus. Appelable sans compte.

CREATE OR REPLACE FUNCTION public.chercher_fiches_existantes(
  p_email text DEFAULT NULL,
  p_telephones text[] DEFAULT NULL,
  p_nom text DEFAULT NULL,
  p_ville text DEFAULT NULL,
  p_lat double precision DEFAULT NULL,
  p_lng double precision DEFAULT NULL
) RETURNS TABLE (id uuid, name text, city text, address text, deja_geree boolean, raison text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_domaine text := lower(split_part(btrim(coalesce(p_email, '')), '@', 2));
  v_tels text[];
  v_nom text := btrim(regexp_replace(left(coalesce(p_nom, ''), 80), '[%_\\]', ' ', 'g'));
  v_ville text := btrim(regexp_replace(left(coalesce(p_ville, ''), 60), '[%_\\]', ' ', 'g'));
BEGIN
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

-- Vérification (une ligne : « true »)
SELECT (to_regprocedure('public.chercher_fiches_existantes(text,text[],text,text,double precision,double precision)') IS NOT NULL) AS fonction_recherche;
