-- Obligations d'information du Code de la consommation (décision de Kévin, 30/11/2026,
-- refonte des CGU) :
--
-- 1. Rappel avant renouvellement d'un abonnement Premium ANNUEL (art. L215-1) : e-mail
--    envoyé entre 3 mois et 1 mois avant l'échéance, avec la date, le prix et la façon de
--    ne pas renouveler. Fonction rappel-renouvellement, appelée chaque matin par pg_cron.
--    La trace de chaque envoi est gardée 5 ans (preuve en cas de litige).
-- 2. Avis supprimé par un admin : l'auteur est prévenu, avec le motif (art. L111-7-2 et
--    D111-18). Fonction notifier-avis-supprime, appelée par l'admin après la suppression ;
--    le motif et la date d'envoi sont gardés sur la copie de l'avis (avis_supprimes).

-- ---------------------------------------------------------------------------
-- 1. Rappels de renouvellement
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.rappels_renouvellement (
  profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  periode_fin timestamptz NOT NULL,            -- échéance annoncée dans l'e-mail
  envoye_le timestamptz NOT NULL DEFAULT now(),
  montant_centimes int,
  PRIMARY KEY (profile_id, periode_fin)
);
ALTER TABLE public.rappels_renouvellement ENABLE ROW LEVEL SECURITY;
-- Aucune règle : réservé au serveur (service_role). Les admins n'en ont pas besoin dans le site.
REVOKE ALL ON public.rappels_renouvellement FROM PUBLIC, anon, authenticated;

-- Membres à prévenir : Premium annuel payé via Stripe, échéance dans 32 à 60 jours, pas
-- encore prévenus pour cette échéance. La fonction vérifie ensuite chez Stripe que
-- l'abonnement sera bien renouvelé (pas de résiliation programmée).
CREATE OR REPLACE FUNCTION public.pn_rappels_renouvellement_candidats(p_max int DEFAULT 100)
RETURNS TABLE (profile_id uuid, email text, prenom text, stripe_customer_id text, periode_fin timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p.id, p.email, p.prenom, p.stripe_customer_id, p.premium_expires_at
  FROM profiles p
  WHERE p.is_premium
    AND p.premium_billing_interval = 'yearly'
    AND p.stripe_customer_id IS NOT NULL
    AND p.email IS NOT NULL
    AND p.premium_expires_at BETWEEN now() + interval '32 days' AND now() + interval '60 days'
    AND NOT EXISTS (
      SELECT 1 FROM rappels_renouvellement r
       WHERE r.profile_id = p.id
         AND r.periode_fin BETWEEN p.premium_expires_at - interval '3 days' AND p.premium_expires_at + interval '3 days'
    )
  ORDER BY p.premium_expires_at
  LIMIT least(greatest(coalesce(p_max, 100), 1), 200);
$$;
REVOKE ALL ON FUNCTION public.pn_rappels_renouvellement_candidats(int) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pn_rappels_renouvellement_candidats(int) TO service_role;

-- Secret partagé entre pg_cron et la fonction (même principe que la migration 78).
CREATE EXTENSION IF NOT EXISTS pg_net;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM vault.secrets WHERE name = 'pn_rappel_renouvellement') THEN
    PERFORM vault.create_secret(
      encode(extensions.gen_random_bytes(32), 'hex'),
      'pn_rappel_renouvellement',
      'En-tête x-pn-cron de la fonction rappel-renouvellement (migration 94)'
    );
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.pn_verifier_secret_rappels(p_secret text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, vault AS $$
  SELECT coalesce(length(p_secret) >= 32 AND p_secret = (
    SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'pn_rappel_renouvellement' LIMIT 1
  ), false);
$$;
REVOKE ALL ON FUNCTION public.pn_verifier_secret_rappels(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pn_verifier_secret_rappels(text) TO service_role;

-- Chaque matin à 8 h 20 UTC (9 h 20 ou 10 h 20 à Paris).
DO $$ BEGIN PERFORM cron.unschedule('pn-rappel-renouvellement'); EXCEPTION WHEN OTHERS THEN NULL; END $$;
SELECT cron.schedule(
  'pn-rappel-renouvellement',
  '20 8 * * *',
  $cron$
  SELECT net.http_post(
    url := 'https://fbblzyiotqjmqxexvogs.supabase.co/functions/v1/rappel-renouvellement',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-pn-cron', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'pn_rappel_renouvellement' LIMIT 1)
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
  $cron$
);

-- Traces d'envoi gardées 5 ans (prescription), effacées le 1er de chaque mois.
CREATE OR REPLACE FUNCTION public.purge_rappels_renouvellement()
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  DELETE FROM rappels_renouvellement WHERE envoye_le < now() - interval '5 years';
$$;
REVOKE ALL ON FUNCTION public.purge_rappels_renouvellement() FROM PUBLIC, anon, authenticated;
DO $$ BEGIN PERFORM cron.unschedule('pn-purge-rappels-renouvellement'); EXCEPTION WHEN OTHERS THEN NULL; END $$;
SELECT cron.schedule('pn-purge-rappels-renouvellement', '40 4 1 * *', 'SELECT public.purge_rappels_renouvellement()');

-- ---------------------------------------------------------------------------
-- 2. Avis supprimés : motif et information de l'auteur
-- ---------------------------------------------------------------------------
ALTER TABLE public.avis_supprimes ADD COLUMN IF NOT EXISTS motif_detail text;
ALTER TABLE public.avis_supprimes ADD COLUMN IF NOT EXISTS auteur_informe_le timestamptz;
