-- =====================================================================
-- 86 — Effacements HubSpot et Charte liée au signataire (audit externe, lot 2)
-- 29/11/2026
--
-- A12  Un gérant envoyé à HubSpot n'était pas effacé de HubSpot à la suppression de son
--      compte : la suppression détache d'abord ses fiches, et la vérification passait par
--      « fiche dont il est propriétaire ». Désormais, chaque personne envoyée à HubSpot est
--      notée dans hubspot_contacts (par la fonction hubspot-sync) et c'est cette liste qui
--      déclenche l'effacement.
-- A15  Le badge « Engagé par la charte » restait sur la fiche quand elle changeait de gérant
--      (ou perdait son gérant), et le nouveau gérant ne pouvait pas signer à son tour.
--      Désormais : changement de gérant = badge retiré ; chaque gérant signe en son nom.
--
-- Aucune donnée supprimée (sauf le badge des fiches dont le gérant actuel n'a pas signé).
-- Retour arrière : 86_retour_arriere.sql
-- =====================================================================

BEGIN;

-- ---------------------------------------------------------------------
-- 1. A12 — liste des personnes envoyées à HubSpot
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.hubspot_contacts (
  user_id uuid PRIMARY KEY,
  hubspot_contact_id text,
  envoye_le timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.hubspot_contacts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.hubspot_contacts FROM anon, authenticated;
GRANT SELECT ON public.hubspot_contacts TO authenticated;
DROP POLICY IF EXISTS "Admins lisent les contacts HubSpot" ON public.hubspot_contacts;
CREATE POLICY "Admins lisent les contacts HubSpot" ON public.hubspot_contacts
  FOR SELECT TO authenticated USING (coalesce(public.is_admin(), false));

-- Rattrapage : membres déjà envoyés, et gérants actuels des fiches déjà envoyées.
INSERT INTO public.hubspot_contacts (user_id, hubspot_contact_id, envoye_le)
SELECT s.cible_id, s.hubspot_contact_id, coalesce(s.envoye_le, now())
FROM public.hubspot_sync s
WHERE s.cible = 'membre' AND s.envoye_le IS NOT NULL
ON CONFLICT (user_id) DO NOTHING;

INSERT INTO public.hubspot_contacts (user_id, envoye_le)
SELECT DISTINCT e.owner_id, now()
FROM public.hubspot_sync s JOIN public.establishments e ON e.id = s.cible_id
WHERE s.cible = 'etablissement' AND s.envoye_le IS NOT NULL AND e.owner_id IS NOT NULL
ON CONFLICT (user_id) DO NOTHING;

CREATE OR REPLACE FUNCTION public.pn_hubspot_trg_effacement()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF OLD.email IS NOT NULL AND (
       EXISTS (SELECT 1 FROM public.hubspot_contacts WHERE user_id = OLD.id)
    OR EXISTS (SELECT 1 FROM public.hubspot_sync WHERE cible = 'membre' AND cible_id = OLD.id)
    OR EXISTS (SELECT 1 FROM public.hubspot_sync s JOIN public.establishments e ON e.id = s.cible_id
               WHERE s.cible = 'etablissement' AND e.owner_id = OLD.id)) THEN
    INSERT INTO public.hubspot_sync (cible, cible_id, email) VALUES ('effacement', OLD.id, lower(OLD.email))
    ON CONFLICT (cible, cible_id) DO UPDATE SET a_faire = true, tentatives = 0, email = EXCLUDED.email, demande_le = now();
    DELETE FROM public.hubspot_sync WHERE cible = 'membre' AND cible_id = OLD.id;
    DELETE FROM public.hubspot_contacts WHERE user_id = OLD.id;
  END IF;
  RETURN OLD;
END $$;

-- ---------------------------------------------------------------------
-- 2. A15 — Charte : une signature par gérant, badge retiré au changement de gérant
-- ---------------------------------------------------------------------
DO $$
DECLARE c text;
BEGIN
  -- Ancienne règle « une seule signature par fiche et par version », quel que soit le gérant.
  FOR c IN
    SELECT con.conname FROM pg_constraint con
    WHERE con.conrelid = 'public.signatures_pros'::regclass AND con.contype = 'u'
      AND (SELECT array_agg(a.attname::text ORDER BY a.attname) FROM pg_attribute a
           WHERE a.attrelid = con.conrelid AND a.attnum = ANY (con.conkey))
          = ARRAY['document', 'establishment_id', 'version']
  LOOP
    EXECUTE format('ALTER TABLE public.signatures_pros DROP CONSTRAINT %I', c);
  END LOOP;
END $$;
CREATE UNIQUE INDEX IF NOT EXISTS signatures_pros_par_gerant
  ON public.signatures_pros (establishment_id, document, version, user_id);

CREATE OR REPLACE FUNCTION public.pn_charte_nouveau_gerant()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.owner_id IS DISTINCT FROM OLD.owner_id THEN
    NEW.charte_signee_le := NULL;  -- l'engagement était celui de l'ancien gérant
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS pn_charte_nouveau_gerant ON public.establishments;
CREATE TRIGGER pn_charte_nouveau_gerant
  BEFORE UPDATE OF owner_id ON public.establishments
  FOR EACH ROW EXECUTE FUNCTION public.pn_charte_nouveau_gerant();

-- Fiches qui ont déjà changé de gérant (ou n'en ont plus) depuis la signature : badge retiré.
UPDATE public.establishments e SET charte_signee_le = NULL
WHERE e.charte_signee_le IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM public.signatures_pros s
                  WHERE s.establishment_id = e.id AND s.document = 'charte' AND s.user_id = e.owner_id);

CREATE OR REPLACE FUNCTION public.signer_documents_pro(
  p_establishment_id uuid,
  p_nom text,
  p_fonction text,
  p_version_charte text,
  p_version_conditions text,
  p_navigateur text DEFAULT NULL
) RETURNS timestamptz
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_email text;
  v_nom text := btrim(coalesce(p_nom, ''));
  v_fonction text := btrim(coalesce(p_fonction, ''));
  v_maintenant timestamptz := now();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Connexion requise' USING errcode = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.establishments WHERE id = p_establishment_id AND owner_id = v_uid) THEN
    RAISE EXCEPTION 'Cet établissement n''est pas rattaché à votre compte' USING errcode = '42501';
  END IF;
  IF length(v_nom) < 2 OR length(v_nom) > 120 OR length(v_fonction) < 2 OR length(v_fonction) > 80 THEN
    RAISE EXCEPTION 'Nom et fonction du signataire requis' USING errcode = '22023';
  END IF;
  IF p_version_charte NOT IN ('charte-2026-11-29') OR p_version_conditions NOT IN ('conditions-2026-11-29') THEN
    RAISE EXCEPTION 'Version des documents périmée : rechargez la page' USING errcode = '22023';
  END IF;

  SELECT email INTO v_email FROM auth.users WHERE id = v_uid;

  INSERT INTO public.signatures_pros (establishment_id, user_id, document, version, signataire_nom, signataire_fonction, email_compte, navigateur, signe_le)
  VALUES
    (p_establishment_id, v_uid, 'charte', p_version_charte, v_nom, v_fonction, v_email, left(p_navigateur, 300), v_maintenant),
    (p_establishment_id, v_uid, 'conditions', p_version_conditions, v_nom, v_fonction, v_email, left(p_navigateur, 300), v_maintenant)
  ON CONFLICT (establishment_id, document, version, user_id) DO NOTHING;

  PERFORM set_config('pn.signature_charte', 'on', true);
  UPDATE public.establishments SET charte_signee_le = coalesce(charte_signee_le, v_maintenant)
  WHERE id = p_establishment_id;
  PERFORM set_config('pn.signature_charte', 'off', true);

  RETURN v_maintenant;
END $$;
REVOKE ALL ON FUNCTION public.signer_documents_pro(uuid, text, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.signer_documents_pro(uuid, text, text, text, text, text) TO authenticated;

COMMIT;

-- ---------------------------------------------------------------------
-- Vérification : une seule ligne avec « true » partout.
-- ---------------------------------------------------------------------
SELECT
  (to_regclass('public.hubspot_contacts') IS NOT NULL)                                         AS liste_hubspot,
  pg_get_functiondef('public.pn_hubspot_trg_effacement'::regproc) LIKE '%hubspot_contacts%'    AS effacement_gerants,
  EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'pn_charte_nouveau_gerant')                  AS badge_par_gerant,
  (to_regclass('public.signatures_pros_par_gerant') IS NOT NULL)                               AS signature_par_gerant;
