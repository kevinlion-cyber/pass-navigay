-- =====================================================================
-- 97 — « Bon à savoir » personnalisable (demande de Kévin, 09/12/2026)
--
-- Le gérant (ou l'admin) peut maintenant écrire ses propres infos dans la rubrique
-- « Bon à savoir » de sa fiche, en plus de la liste toute faite (où « Toilettes » est ajouté).
-- Le site limite déjà la saisie ; cette migration applique les mêmes limites côté base,
-- pour qu'un appel direct ne puisse pas y mettre n'importe quoi :
--   - seulement des textes, espaces superflus et caractères invisibles retirés ;
--   - 40 caractères au plus par info (coupés au-delà), sans doublon ;
--   - 40 infos au plus en tout (20 de la liste + 10 personnalisées suffisent largement).
-- Les données ne sont jamais refusées : elles sont nettoyées. Aucune nouvelle colonne
-- (inutile de relancer le bloc 2 de la migration 85). Peut être relancée sans risque.
--
-- Retour arrière :
--   DROP TRIGGER IF EXISTS trg_bon_a_savoir_sur ON public.establishments;
--   DROP FUNCTION IF EXISTS public.pn_bon_a_savoir_sur();
--   DROP FUNCTION IF EXISTS public.pn_nettoyer_bon_a_savoir(jsonb);
-- =====================================================================

CREATE OR REPLACE FUNCTION public.pn_nettoyer_bon_a_savoir(p jsonb)
RETURNS jsonb LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $$
DECLARE
  resultat jsonb := '[]'::jsonb;
  vus text[] := ARRAY[]::text[];
  el jsonb;
  t text;
BEGIN
  IF p IS NULL OR jsonb_typeof(p) <> 'array' THEN RETURN '[]'::jsonb; END IF;
  FOR el IN SELECT value FROM jsonb_array_elements(p) LOOP
    CONTINUE WHEN jsonb_typeof(el) <> 'string';
    t := el #>> '{}';
    t := regexp_replace(t, '[[:cntrl:]]', ' ', 'g');
    t := btrim(regexp_replace(t, '\s+', ' ', 'g'));
    t := left(t, 40);
    t := btrim(t);
    CONTINUE WHEN t = '' OR lower(t) = ANY (vus);
    vus := vus || lower(t);
    resultat := resultat || to_jsonb(t);
    EXIT WHEN jsonb_array_length(resultat) >= 40;
  END LOOP;
  RETURN resultat;
END $$;

CREATE OR REPLACE FUNCTION public.pn_bon_a_savoir_sur()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.amenities := public.pn_nettoyer_bon_a_savoir(NEW.amenities);
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_bon_a_savoir_sur ON public.establishments;
CREATE TRIGGER trg_bon_a_savoir_sur
  BEFORE INSERT OR UPDATE OF amenities ON public.establishments
  FOR EACH ROW EXECUTE FUNCTION public.pn_bon_a_savoir_sur();

-- Vérification (doit afficher 0) : fiches dont la rubrique serait modifiée par le nettoyage.
SELECT count(*) AS fiches_a_nettoyer
FROM public.establishments
WHERE amenities IS DISTINCT FROM public.pn_nettoyer_bon_a_savoir(amenities)
  AND amenities IS NOT NULL;
