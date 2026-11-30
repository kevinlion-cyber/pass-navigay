-- Annonce des nouvelles CGU aux membres (décision de Kévin, 30/11/2026). L'article 10 des
-- CGU prévoit d'informer les utilisateurs au moins 30 jours avant l'entrée en vigueur
-- d'une modification importante : e-mail à chaque compte (fonction annonce-cgu, lancée
-- par un admin depuis Admin → Contenu légal) et bandeau sur le site.
--
-- Réglage du bandeau : app_settings, clé « cgu_annonce » (JSON : actif, date d'entrée en
-- vigueur), déjà lisible par le site et modifiable par les admins (règles existantes).

-- Trace des e-mails envoyés : un seul e-mail par compte et par version, preuve gardée 5 ans.
CREATE TABLE IF NOT EXISTS public.annonces_cgu_envois (
  profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  version text NOT NULL,                       -- date d'entrée en vigueur annoncée (AAAA-MM-JJ)
  envoye_le timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (profile_id, version)
);
ALTER TABLE public.annonces_cgu_envois ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.annonces_cgu_envois FROM PUBLIC, anon, authenticated;
-- Les admins voient où en est l'envoi (nombre d'e-mails partis) ; écriture : serveur seulement.
GRANT SELECT ON public.annonces_cgu_envois TO authenticated;
DROP POLICY IF EXISTS "annonces cgu : admin lit" ON public.annonces_cgu_envois;
CREATE POLICY "annonces cgu : admin lit" ON public.annonces_cgu_envois
  FOR SELECT TO authenticated USING (public.is_admin());

CREATE OR REPLACE FUNCTION public.purge_annonces_cgu()
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  DELETE FROM annonces_cgu_envois WHERE envoye_le < now() - interval '5 years';
$$;
REVOKE ALL ON FUNCTION public.purge_annonces_cgu() FROM PUBLIC, anon, authenticated;
DO $$ BEGIN PERFORM cron.unschedule('pn-purge-annonces-cgu'); EXCEPTION WHEN OTHERS THEN NULL; END $$;
SELECT cron.schedule('pn-purge-annonces-cgu', '45 4 1 * *', 'SELECT public.purge_annonces_cgu()');
