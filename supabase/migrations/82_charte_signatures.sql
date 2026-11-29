-- 82 — Charte Safe Place et Conditions de participation : signature des établissements (29/11/2026)
--
-- Un gérant signe en ligne (inscription par la page Pros, ou bandeau dans son espace) :
--   case « Charte Safe Place » + case « Conditions de participation » + nom et fonction saisis.
-- Preuve gardée dans `signatures_pros` (qui, pour quel établissement, quand, quelle version
-- exacte de chaque texte, navigateur utilisé). C'est une signature électronique simple
-- (art. 1367 du Code civil) : la valeur repose sur cette preuve.
--
-- `establishments.charte_signee_le` sert au badge public « Engagé par la charte ».
-- Un gérant ne peut PAS la remplir lui-même : seulement via signer_documents_pro(),
-- un admin ou le service_role. Un admin peut la vider pour retirer l'engagement (point 6).

ALTER TABLE public.establishments ADD COLUMN IF NOT EXISTS charte_signee_le timestamptz;

CREATE TABLE IF NOT EXISTS public.signatures_pros (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  establishment_id uuid NOT NULL REFERENCES public.establishments(id) ON DELETE CASCADE,
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  document text NOT NULL CHECK (document IN ('charte', 'conditions')),
  version text NOT NULL,
  signataire_nom text NOT NULL,
  signataire_fonction text NOT NULL,
  email_compte text,
  navigateur text,
  signe_le timestamptz NOT NULL DEFAULT now(),
  UNIQUE (establishment_id, document, version)
);

ALTER TABLE public.signatures_pros ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.signatures_pros FROM anon, authenticated;
GRANT SELECT ON public.signatures_pros TO authenticated;
DROP POLICY IF EXISTS "Gérant et admins lisent les signatures" ON public.signatures_pros;
CREATE POLICY "Gérant et admins lisent les signatures" ON public.signatures_pros
  FOR SELECT TO authenticated
  USING (
    coalesce(public.is_admin(), false)
    OR EXISTS (SELECT 1 FROM public.establishments e WHERE e.id = establishment_id AND e.owner_id = auth.uid())
  );

-- Protection de charte_signee_le (création comme modification).
CREATE OR REPLACE FUNCTION public.pn_proteger_charte()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.role() = 'service_role' OR coalesce(public.is_admin(), false)
     OR current_setting('pn.signature_charte', true) = 'on' THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.charte_signee_le := NULL;
  ELSE
    NEW.charte_signee_le := OLD.charte_signee_le;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS pn_proteger_charte ON public.establishments;
CREATE TRIGGER pn_proteger_charte
  BEFORE INSERT OR UPDATE OF charte_signee_le ON public.establishments
  FOR EACH ROW EXECUTE FUNCTION public.pn_proteger_charte();

-- Signature par le gérant connecté, pour SON établissement.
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
  -- Versions acceptées : doivent correspondre exactement au texte affiché sur le site.
  IF p_version_charte NOT IN ('charte-2026-11-29') OR p_version_conditions NOT IN ('conditions-2026-11-29') THEN
    RAISE EXCEPTION 'Version des documents périmée : rechargez la page' USING errcode = '22023';
  END IF;

  SELECT email INTO v_email FROM auth.users WHERE id = v_uid;

  INSERT INTO public.signatures_pros (establishment_id, user_id, document, version, signataire_nom, signataire_fonction, email_compte, navigateur, signe_le)
  VALUES
    (p_establishment_id, v_uid, 'charte', p_version_charte, v_nom, v_fonction, v_email, left(p_navigateur, 300), v_maintenant),
    (p_establishment_id, v_uid, 'conditions', p_version_conditions, v_nom, v_fonction, v_email, left(p_navigateur, 300), v_maintenant)
  ON CONFLICT (establishment_id, document, version) DO NOTHING;

  PERFORM set_config('pn.signature_charte', 'on', true);
  UPDATE public.establishments SET charte_signee_le = coalesce(charte_signee_le, v_maintenant)
  WHERE id = p_establishment_id;
  PERFORM set_config('pn.signature_charte', 'off', true);

  RETURN v_maintenant;
END $$;

REVOKE ALL ON FUNCTION public.signer_documents_pro(uuid, text, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.signer_documents_pro(uuid, text, text, text, text, text) TO authenticated;

-- Vérification (une seule ligne : les trois colonnes à « true »)
SELECT
  EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'establishments' AND column_name = 'charte_signee_le') AS colonne_badge,
  (to_regclass('public.signatures_pros') IS NOT NULL) AS table_preuves,
  (to_regprocedure('public.signer_documents_pro(uuid,text,text,text,text,text)') IS NOT NULL) AS fonction_signature;
