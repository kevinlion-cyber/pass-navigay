-- =====================================================================
-- 99 — Prospection des établissements : liste de désinscription et journal (09/12/2026)
--
-- Demande de Kévin : écrire aux établissements par catégorie / sous-catégorie / ville / statut
-- (Admin → Partenaires, fonction autonome `prospection`).
-- Règle CNIL (prospection B2B par e-mail) : identité de l'expéditeur + moyen simple et gratuit de
-- ne plus recevoir de messages. Cette migration crée :
--   - desinscriptions_emails : EMPREINTES (sha256) des adresses désinscrites, jamais l'adresse
--     en clair. Gardées sans limite de durée : c'est la preuve qu'on respecte l'opposition.
--   - envois_prospection : journal des envois (qui, quand, quelle cible, combien), 3 ans.
--   - pn_preparer_destinataires() : pour la fonction `prospection` (service_role) : empreinte,
--     jeton de désinscription et « déjà désinscrit » pour chaque adresse.
--   - desinscrire_email() : appelée par la page publique /desinscription (lien des e-mails),
--     vérifie le jeton (HMAC avec un secret du Vault) avant d'enregistrer.
--   - Les fiches dont l'adresse de contact est désinscrite ne reçoivent plus non plus l'e-mail
--     « Revendiquez votre page » (outreach_sent_at rempli, aussi pour une adresse trouvée plus tard).
-- Peut être relancée sans risque.
-- À FAIRE après cette migration : créer la fonction `prospection` (vérification JWT ACTIVÉE).
-- Retour arrière : voir audit/correctifs/99_prospection_retour.sql (ne supprime pas la liste
-- des désinscrits, à garder).
-- =====================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

-- Secret de signature des liens de désinscription.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM vault.secrets WHERE name = 'pn_desinscription') THEN
    PERFORM vault.create_secret(
      encode(extensions.gen_random_bytes(32), 'hex'),
      'pn_desinscription',
      'Signature des liens « Ne plus recevoir nos e-mails » (migration 99)'
    );
  END IF;
END $$;

-- Empreinte d'une adresse : sha256 de l'adresse en minuscules, sans espaces autour.
CREATE OR REPLACE FUNCTION public.pn_empreinte_email(p_email text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = public, extensions AS $$
  SELECT encode(extensions.digest(lower(btrim(coalesce(p_email, ''))), 'sha256'), 'hex');
$$;
REVOKE ALL ON FUNCTION public.pn_empreinte_email(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pn_empreinte_email(text) TO service_role;

CREATE TABLE IF NOT EXISTS public.desinscriptions_emails (
  empreinte text PRIMARY KEY CHECK (empreinte ~ '^[0-9a-f]{64}$'),
  origine text NOT NULL DEFAULT 'lien' CHECK (origine IN ('lien', 'admin')),
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.desinscriptions_emails ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.desinscriptions_emails FROM anon, authenticated;
GRANT SELECT ON public.desinscriptions_emails TO authenticated;
DROP POLICY IF EXISTS "Admins lisent les désinscriptions" ON public.desinscriptions_emails;
CREATE POLICY "Admins lisent les désinscriptions" ON public.desinscriptions_emails
  FOR SELECT TO authenticated USING (public.is_admin());

CREATE TABLE IF NOT EXISTS public.envois_prospection (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  envoye_par uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  filtres jsonb NOT NULL DEFAULT '{}'::jsonb,
  sujet text NOT NULL,
  nb_destinataires int NOT NULL DEFAULT 0,
  nb_envoyes int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.envois_prospection ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.envois_prospection FROM anon, authenticated;
GRANT SELECT ON public.envois_prospection TO authenticated;
DROP POLICY IF EXISTS "Admins lisent les envois" ON public.envois_prospection;
CREATE POLICY "Admins lisent les envois" ON public.envois_prospection
  FOR SELECT TO authenticated USING (public.is_admin());

-- Jeton d'un lien de désinscription (HMAC de l'empreinte avec le secret du Vault).
CREATE OR REPLACE FUNCTION public.pn_jeton_desinscription(p_empreinte text)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, extensions, vault AS $$
  SELECT encode(extensions.hmac(p_empreinte,
    (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'pn_desinscription' LIMIT 1), 'sha256'), 'hex');
$$;
REVOKE ALL ON FUNCTION public.pn_jeton_desinscription(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pn_jeton_desinscription(text) TO service_role;

-- Pour la fonction `prospection` : une ligne par adresse (dédoublonnée).
CREATE OR REPLACE FUNCTION public.pn_preparer_destinataires(p_emails text[])
RETURNS TABLE (email text, empreinte text, jeton text, desinscrit boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, extensions, vault AS $$
  WITH a AS (
    SELECT DISTINCT lower(btrim(e)) AS email FROM unnest(p_emails) e WHERE e IS NOT NULL AND btrim(e) <> ''
  ), b AS (SELECT email, public.pn_empreinte_email(email) AS empreinte FROM a)
  SELECT b.email, b.empreinte, public.pn_jeton_desinscription(b.empreinte),
         EXISTS (SELECT 1 FROM public.desinscriptions_emails d WHERE d.empreinte = b.empreinte)
  FROM b;
$$;
REVOKE ALL ON FUNCTION public.pn_preparer_destinataires(text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pn_preparer_destinataires(text[]) TO service_role;

-- Page publique /desinscription : enregistre l'opposition si le lien est authentique.
CREATE OR REPLACE FUNCTION public.desinscrire_email(p_empreinte text, p_jeton text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions, vault AS $$
BEGIN
  IF p_empreinte IS NULL OR p_empreinte !~ '^[0-9a-f]{64}$' OR p_jeton IS NULL OR p_jeton !~ '^[0-9a-f]{64}$' THEN
    RETURN false;
  END IF;
  IF public.pn_jeton_desinscription(p_empreinte) IS DISTINCT FROM p_jeton THEN
    RETURN false;
  END IF;
  INSERT INTO public.desinscriptions_emails (empreinte, origine) VALUES (p_empreinte, 'lien')
  ON CONFLICT (empreinte) DO NOTHING;
  -- Plus d'e-mail « Revendiquez votre page » vers cette adresse.
  UPDATE public.establishments SET outreach_sent_at = coalesce(outreach_sent_at, now())
  WHERE contact_email IS NOT NULL AND public.pn_empreinte_email(contact_email) = p_empreinte;
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.desinscrire_email(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.desinscrire_email(text, text) TO anon, authenticated, service_role;

-- Adresse de contact trouvée plus tard sur le site d'une fiche : déjà désinscrite → pas de relance.
CREATE OR REPLACE FUNCTION public.pn_contact_desinscrit()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
BEGIN
  IF NEW.contact_email IS NOT NULL AND NEW.outreach_sent_at IS NULL
     AND (TG_OP = 'INSERT' OR NEW.contact_email IS DISTINCT FROM OLD.contact_email)
     AND EXISTS (SELECT 1 FROM public.desinscriptions_emails d WHERE d.empreinte = public.pn_empreinte_email(NEW.contact_email)) THEN
    NEW.outreach_sent_at := now();
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_contact_desinscrit ON public.establishments;
CREATE TRIGGER trg_contact_desinscrit BEFORE INSERT OR UPDATE OF contact_email ON public.establishments
  FOR EACH ROW EXECUTE FUNCTION public.pn_contact_desinscrit();

-- Journal gardé 3 ans.
DO $$ BEGIN PERFORM cron.unschedule('pn-purge-envois-prospection'); EXCEPTION WHEN OTHERS THEN NULL; END $$;
SELECT cron.schedule('pn-purge-envois-prospection', '45 4 1 * *',
  $cron$ DELETE FROM public.envois_prospection WHERE created_at < now() - interval '3 years'; $cron$);

-- Contrôle : doit afficher deux lignes « oui ».
SELECT 'secret de désinscription' AS element, CASE WHEN EXISTS (SELECT 1 FROM vault.secrets WHERE name = 'pn_desinscription') THEN 'oui' ELSE 'NON' END AS present
UNION ALL
SELECT 'tâche de purge du journal', CASE WHEN EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'pn-purge-envois-prospection') THEN 'oui' ELSE 'NON' END;
