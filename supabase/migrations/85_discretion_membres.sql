-- =====================================================================
-- 85 — Discrétion des membres et des données internes (audit externe, lot 1)
-- 29/11/2026
--
-- A01  Un visiteur non connecté ne peut plus lire les profils des membres.
--      Il garde : le nombre de membres (nombre_membres) et la vérification
--      qu'un pseudo est libre à l'inscription (pseudo_disponible).
-- A02  Les colonnes internes des établissements (identifiants Stripe, e-mail de
--      prospection, date de prospection) ne sont plus lisibles depuis le site.
--      Nouvelle vue etablissements_publics = toutes les autres colonnes.
--      ⚠ Une NOUVELLE colonne ajoutée plus tard à establishments ne sera pas
--      lisible depuis le site tant qu'on ne l'aura pas autorisée (GRANT) et
--      ajoutée à la vue : relancer le bloc 2 de ce fichier suffit.
-- A03  Un membre ne peut plus se donner lui-même le badge « vérifié ».
-- A05  La date et la version du consentement aux données sensibles ne peuvent
--      être écrites que par give_sensitive_consent / withdraw_sensitive_consent.
-- A06  is_blocked_between ne répond que si l'on fait partie des deux comptes
--      (on ne peut plus sonder qui a bloqué qui).
--
-- Aucune donnée n'est modifiée ni supprimée. Retour arrière : 85_retour_arriere.sql
-- =====================================================================

BEGIN;

-- ---------------------------------------------------------------------
-- 1. A01 — profils réservés aux membres connectés
-- ---------------------------------------------------------------------
REVOKE SELECT ON public.public_profiles FROM anon;
REVOKE SELECT ON public.public_profiles FROM PUBLIC;
GRANT  SELECT ON public.public_profiles TO authenticated;

-- Nombre de membres (seulement un nombre, aucune information sur personne).
CREATE OR REPLACE FUNCTION public.nombre_membres(p_inclure_pros boolean DEFAULT false)
RETURNS bigint LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public AS $$
  SELECT count(*) FROM public.profiles
  WHERE p_inclure_pros OR account_type IS DISTINCT FROM 'pro';
$$;
REVOKE ALL ON FUNCTION public.nombre_membres(boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.nombre_membres(boolean) TO anon, authenticated;

-- Pseudo libre ? (oui / non seulement). Utilisé à l'inscription, avant d'avoir un compte.
CREATE OR REPLACE FUNCTION public.pseudo_disponible(p_username text, p_sauf uuid DEFAULT NULL)
RETURNS boolean LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public AS $$
  SELECT NOT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE lower(username) = lower(trim(coalesce(p_username, '')))
      AND (p_sauf IS NULL OR id <> p_sauf)
  );
$$;
REVOKE ALL ON FUNCTION public.pseudo_disponible(text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.pseudo_disponible(text, uuid) TO anon, authenticated;

-- ---------------------------------------------------------------------
-- 2. A02 — colonnes internes des établissements
--    (bloc relançable : il recalcule la liste des colonnes)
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
  -- security_invoker : les règles d'accès (RLS) de la table s'appliquent normalement.
  EXECUTE format(
    'CREATE VIEW public.etablissements_publics WITH (security_invoker = true) AS SELECT %s FROM public.establishments',
    cols);
  EXECUTE 'GRANT SELECT ON public.etablissements_publics TO anon, authenticated';
END $$;

-- ---------------------------------------------------------------------
-- 3. A03 — badge « vérifié » protégé (reprend la fonction de la migration 31)
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.protect_profile_privileges()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- service_role (webhook Stripe, Edge Functions) : autorisé
  IF auth.role() = 'service_role' THEN
    RETURN NEW;
  END IF;

  IF (NEW.is_admin                 IS DISTINCT FROM OLD.is_admin)
     OR (NEW.is_premium            IS DISTINCT FROM OLD.is_premium)
     OR (NEW.premium_expires_at    IS DISTINCT FROM OLD.premium_expires_at)
     OR (NEW.premium_billing_interval IS DISTINCT FROM OLD.premium_billing_interval)
     OR (NEW.stripe_customer_id    IS DISTINCT FROM OLD.stripe_customer_id)
     OR (NEW.is_verified           IS DISTINCT FROM OLD.is_verified)
  THEN
    IF NOT coalesce(public.is_admin(), false) THEN
      RAISE EXCEPTION 'Modification non autorisée de champs privilégiés (profiles)';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

-- ---------------------------------------------------------------------
-- 4. A05 — preuve du consentement écrite seulement par les fonctions dédiées
--    Le déclencheur porte un nom qui le fait passer AVANT trg_require_sensitive_consent
--    (PostgreSQL les lance par ordre alphabétique) : une écriture directe de la date
--    est annulée, puis la règle « pas de données sensibles sans accord » s'applique.
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.proteger_preuve_consentement()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.role() = 'service_role'
     OR coalesce(public.is_admin(), false)
     OR current_setting('pn.consentement', true) = 'on' THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.sensitive_consent_at := NULL;
    NEW.sensitive_consent_version := NULL;
  ELSE
    NEW.sensitive_consent_at := OLD.sensitive_consent_at;
    NEW.sensitive_consent_version := OLD.sensitive_consent_version;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_proteger_preuve_consentement ON public.profiles;
CREATE TRIGGER trg_proteger_preuve_consentement
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.proteger_preuve_consentement();

CREATE OR REPLACE FUNCTION public.give_sensitive_consent(p_version text)
RETURNS timestamptz LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE ts timestamptz := now();
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  -- Version au format attendu (ex. v1-2026-11), rien d'autre.
  IF p_version IS NULL OR p_version !~ '^v[0-9]{1,3}-[0-9]{4}-[0-9]{2}$' THEN
    RAISE EXCEPTION 'Version de texte inconnue';
  END IF;
  PERFORM set_config('pn.consentement', 'on', true);
  UPDATE profiles SET sensitive_consent_at = ts, sensitive_consent_version = p_version
  WHERE id = auth.uid();
  PERFORM set_config('pn.consentement', 'off', true);
  RETURN ts;
END;
$$;
REVOKE ALL ON FUNCTION public.give_sensitive_consent(text) FROM public;
GRANT EXECUTE ON FUNCTION public.give_sensitive_consent(text) TO authenticated;

CREATE OR REPLACE FUNCTION public.withdraw_sensitive_consent()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  PERFORM set_config('pn.consentement', 'on', true);
  UPDATE profiles SET
    gender_identity = NULL, pronouns = NULL, attracted_to = NULL, orientation = NULL, looking_for = NULL,
    sensitive_consent_at = NULL, sensitive_consent_version = NULL,
    profile_visibility = coalesce(profile_visibility, '{}'::jsonb)
      || '{"gender_identity": false, "pronouns": false, "orientation": false, "looking_for": false}'::jsonb
  WHERE id = auth.uid();
  PERFORM set_config('pn.consentement', 'off', true);
END;
$$;
REVOKE ALL ON FUNCTION public.withdraw_sensitive_consent() FROM public;
GRANT EXECUTE ON FUNCTION public.withdraw_sensitive_consent() TO authenticated;

-- ---------------------------------------------------------------------
-- 5. A06 — blocages : réponse seulement pour l'un des deux comptes concernés
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_blocked_between(a uuid, b uuid)
RETURNS boolean LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public AS $$
  SELECT a IS NOT NULL AND b IS NOT NULL
    AND (auth.role() = 'service_role' OR coalesce(public.is_admin(), false) OR auth.uid() = a OR auth.uid() = b)
    AND EXISTS (
      SELECT 1 FROM public.user_blocks
      WHERE (blocker_id = a AND blocked_id = b) OR (blocker_id = b AND blocked_id = a)
    );
$$;
REVOKE ALL ON FUNCTION public.is_blocked_between(uuid, uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.is_blocked_between(uuid, uuid) TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';

-- ---------------------------------------------------------------------
-- Vérification : doit afficher une seule ligne avec « true » partout.
-- ---------------------------------------------------------------------
SELECT
  NOT has_table_privilege('anon', 'public.public_profiles', 'SELECT')                          AS profils_caches_aux_visiteurs,
  NOT has_column_privilege('anon', 'public.establishments', 'stripe_customer_id', 'SELECT')     AS stripe_cache,
  NOT has_column_privilege('authenticated', 'public.establishments', 'contact_email', 'SELECT') AS email_prospection_cache,
  has_column_privilege('anon', 'public.establishments', 'name', 'SELECT')                      AS noms_lisibles,
  has_table_privilege('anon', 'public.etablissements_publics', 'SELECT')                       AS vue_publique_ok,
  EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_proteger_preuve_consentement')          AS consentement_protege,
  pg_get_functiondef('public.protect_profile_privileges'::regproc) LIKE '%is_verified%'        AS badge_verifie_protege;
