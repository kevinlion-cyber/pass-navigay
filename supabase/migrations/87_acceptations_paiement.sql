-- =====================================================================
-- 87 — Preuve de l'accord avant paiement (audit externe, lot 3 — A08)
-- 29/11/2026
--
-- Avant d'ouvrir un paiement Premium ou Pro, le serveur refuse si la case obligatoire
-- n'est pas cochée, et garde ici la preuve : qui, quand (heure du serveur), quel texte
-- exact, quelle version, pour quel établissement, et le paiement Stripe correspondant.
-- Écrite seulement par les fonctions de paiement (service_role). Lisible par le membre
-- (ses propres accords) et par les admins. Conservée 5 ans (preuve contractuelle).
-- Retour arrière : DROP TABLE public.acceptations_paiement;  (les fonctions de paiement
-- à jour refuseraient alors de payer : redéployer d'abord les anciennes versions)
-- =====================================================================

CREATE TABLE IF NOT EXISTS public.acceptations_paiement (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  objet text NOT NULL CHECK (objet IN ('premium', 'pro')),
  formule text NOT NULL CHECK (formule IN ('monthly', 'yearly')),
  establishment_id uuid REFERENCES public.establishments(id) ON DELETE SET NULL,
  version text NOT NULL,
  texte text NOT NULL,
  email text,
  navigateur text,
  stripe_session_id text,
  accepte_le timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS acceptations_paiement_user_idx ON public.acceptations_paiement (user_id);
CREATE INDEX IF NOT EXISTS acceptations_paiement_session_idx ON public.acceptations_paiement (stripe_session_id);

ALTER TABLE public.acceptations_paiement ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.acceptations_paiement FROM anon, authenticated;
GRANT SELECT ON public.acceptations_paiement TO authenticated;
DROP POLICY IF EXISTS "Membre et admins lisent les accords" ON public.acceptations_paiement;
CREATE POLICY "Membre et admins lisent les accords" ON public.acceptations_paiement
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR coalesce(public.is_admin(), false));

-- Conservation : 5 ans, puis effacement nocturne (même tâche que les autres purges).
CREATE OR REPLACE FUNCTION public.purge_acceptations_paiement()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n integer;
BEGIN
  DELETE FROM public.acceptations_paiement WHERE accepte_le < now() - interval '5 years';
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.purge_acceptations_paiement() FROM PUBLIC, anon, authenticated;

SELECT cron.unschedule(jobid) FROM cron.job WHERE jobname = 'pn-purge-acceptations';
SELECT cron.schedule('pn-purge-acceptations', '55 3 * * *', 'SELECT public.purge_acceptations_paiement();');

-- Vérification : une seule ligne avec « true » partout.
SELECT
  (to_regclass('public.acceptations_paiement') IS NOT NULL)                AS table_preuves,
  EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'pn-purge-acceptations')  AS purge_planifiee;
