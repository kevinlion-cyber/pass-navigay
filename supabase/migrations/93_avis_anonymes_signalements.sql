-- Avis anonymes sur les fiches Coquin 18+ et signalement d'avis par les gérants
-- (décision de Kévin du 30/11/2026, suite au test d'intrusion, phase 3).
--
-- Constat : la table reviews était lisible par tous avec l'identifiant de l'auteur
-- (user_id). En regroupant les avis par auteur, on pouvait savoir quels saunas ou
-- sex-shops un membre avait notés (risque d'outing).
--
-- 1. Les avis ne sont plus lus dans la table, mais dans la vue avis_publics, qui ne
--    donne JAMAIS l'identifiant de l'auteur. Sur les fiches de la catégorie « adulte »
--    (Coquin 18+), ni pseudo ni photo : l'avis est anonyme pour tout le monde, gérant
--    compris. Les admins, eux, voient toujours l'auteur (table reviews), pour pouvoir
--    sanctionner un abus.
-- 2. La table reviews n'est plus lisible que par l'auteur (ses propres avis) et les admins.
-- 3. Le gérant d'une fiche peut signaler un avis (signaler_avis) ; l'admin tranche
--    (classer, supprimer l'avis, supprimer le compte sans remboursement).
--
-- Droits : Supabase donne par défaut l'exécution des nouvelles fonctions au visiteur
-- sans compte (anon) ; on la retire explicitement (constat FAIBLE de la phase 3).

-- ---------------------------------------------------------------------------
-- 1. Vue publique des avis (sans identifiant d'auteur)
-- ---------------------------------------------------------------------------
-- Le visiteur voit-il le pseudo de l'auteur ? Non sur les fiches Coquin 18+, non sans
-- compte, non entre membres bloqués. (Fonction à part : une vue appelle ses fonctions avec
-- les droits de la personne qui la lit, et is_blocked_between est refusée au visiteur.)
CREATE OR REPLACE FUNCTION public.pn_auteur_avis_visible(p_auteur uuid, p_categorie text)
RETURNS boolean
LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public AS $$
  SELECT p_categorie IS DISTINCT FROM 'adulte'
     AND auth.uid() IS NOT NULL
     AND p_auteur IS NOT NULL
     AND NOT EXISTS (
       SELECT 1 FROM user_blocks b
        WHERE (b.blocker_id = auth.uid() AND b.blocked_id = p_auteur)
           OR (b.blocker_id = p_auteur AND b.blocked_id = auth.uid())
     );
$$;
REVOKE ALL ON FUNCTION public.pn_auteur_avis_visible(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.pn_auteur_avis_visible(uuid, text) TO anon, authenticated;

CREATE OR REPLACE VIEW public.avis_publics
WITH (security_invoker = false) AS
SELECT
  r.id,
  r.establishment_id,
  r.rating,
  r.safety_rating,
  r.comment,
  r.created_at,
  r.reply,
  r.reply_at,
  (e.category = 'adulte')                                         AS anonyme,
  CASE WHEN public.pn_auteur_avis_visible(r.user_id, e.category) THEN p.username   END AS auteur_pseudo,
  CASE WHEN public.pn_auteur_avis_visible(r.user_id, e.category) THEN p.avatar_url END AS auteur_avatar,
  coalesce(r.user_id = auth.uid(), false)                          AS est_moi
FROM public.reviews r
JOIN public.establishments e ON e.id = r.establishment_id
LEFT JOIN public.profiles p ON p.id = r.user_id;

REVOKE ALL ON public.avis_publics FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.avis_publics TO anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. La table reviews n'est plus lisible publiquement
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "Anon can view reviews" ON public.reviews;
DROP POLICY IF EXISTS "Anyone can view reviews" ON public.reviews;
DROP POLICY IF EXISTS "avis : lecture de ses propres avis" ON public.reviews;
DROP POLICY IF EXISTS "avis : lecture admin" ON public.reviews;
CREATE POLICY "avis : lecture de ses propres avis" ON public.reviews
  FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "avis : lecture admin" ON public.reviews
  FOR SELECT TO authenticated USING (public.is_admin());

-- Avis d'un membre sur son profil public : jamais ceux des fiches Coquin 18+.
CREATE OR REPLACE FUNCTION public.avis_du_membre(p_user uuid, p_limite int DEFAULT 5)
RETURNS TABLE (rating int, comment text, created_at timestamptz, establishment_id uuid, establishment_name text)
LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public AS $$
  SELECT r.rating, r.comment, r.created_at, e.id, e.name
  FROM reviews r
  JOIN establishments e ON e.id = r.establishment_id
  WHERE r.user_id = p_user
    AND e.category IS DISTINCT FROM 'adulte'
    AND auth.uid() IS NOT NULL
    AND (p_user = auth.uid() OR NOT public.is_blocked_between(auth.uid(), p_user))
  ORDER BY r.created_at DESC
  LIMIT least(greatest(coalesce(p_limite, 5), 1), 20);
$$;
REVOKE ALL ON FUNCTION public.avis_du_membre(uuid, int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.avis_du_membre(uuid, int) TO authenticated;

-- ---------------------------------------------------------------------------
-- 3. Signalement d'un avis par le gérant de la fiche
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.signalements_avis (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  review_id uuid REFERENCES public.reviews(id) ON DELETE SET NULL,
  establishment_id uuid REFERENCES public.establishments(id) ON DELETE SET NULL,
  reporter_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  -- Copie au moment du signalement : l'admin garde la trace même si l'avis ou le compte disparaît.
  auteur_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  avis_note int,
  avis_texte text,
  motif text NOT NULL CHECK (motif IN ('faux_avis','haine','harcelement','contenu_sexuel',
                                       'donnees_personnelles','hors_sujet','autre')),
  details text CHECK (details IS NULL OR length(details) <= 1000),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','resolved','dismissed')),
  decision text CHECK (decision IS NULL OR decision IN ('aucune','avis_supprime','compte_supprime')),
  admin_note text CHECK (admin_note IS NULL OR length(admin_note) <= 2000),
  alerted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  handled_at timestamptz,
  handled_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS signalements_avis_status_idx ON public.signalements_avis (status, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS signalements_avis_un_ouvert
  ON public.signalements_avis (review_id) WHERE status = 'open';

ALTER TABLE public.signalements_avis ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.signalements_avis FROM PUBLIC, anon, authenticated;
GRANT SELECT, UPDATE ON public.signalements_avis TO authenticated;

DROP POLICY IF EXISTS "signalements avis : admin lit" ON public.signalements_avis;
DROP POLICY IF EXISTS "signalements avis : admin traite" ON public.signalements_avis;
DROP POLICY IF EXISTS "signalements avis : le gérant suit les siens" ON public.signalements_avis;
CREATE POLICY "signalements avis : admin lit" ON public.signalements_avis
  FOR SELECT TO authenticated USING (public.is_admin());
CREATE POLICY "signalements avis : admin traite" ON public.signalements_avis
  FOR UPDATE TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());
-- Le gérant voit l'état de ses signalements (la vue de l'avis reste anonyme : pas d'auteur ici).
CREATE POLICY "signalements avis : le gérant suit les siens" ON public.signalements_avis
  FOR SELECT TO authenticated USING (reporter_id = auth.uid());
-- Le gérant ne doit pas lire l'auteur ni la copie : seulement le statut de ses signalements.
REVOKE SELECT ON public.signalements_avis FROM authenticated;
GRANT SELECT (id, review_id, establishment_id, reporter_id, motif, details, status, created_at, handled_at)
  ON public.signalements_avis TO authenticated;
-- … et les admins lisent tout via la fonction ci-dessous (droits de colonnes oblige).
CREATE OR REPLACE FUNCTION public.admin_signalements_avis(p_status text DEFAULT 'open')
RETURNS TABLE (
  id uuid, review_id uuid, establishment_id uuid, establishment_name text, establishment_slug text,
  reporter_id uuid, reporter_nom text, auteur_id uuid, auteur_pseudo text, auteur_email text,
  avis_note int, avis_texte text, motif text, details text, status text, decision text,
  admin_note text, created_at timestamptz, handled_at timestamptz
)
LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path = public AS $$
BEGIN
  IF NOT coalesce(public.is_admin(), false) THEN
    RAISE EXCEPTION 'Réservé aux administrateurs' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT s.id, s.review_id, s.establishment_id, e.name, e.slug,
         s.reporter_id, coalesce(nullif(btrim(coalesce(rp.prenom,'') || ' ' || coalesce(rp.nom,'')), ''), rp.username),
         s.auteur_id, au.username, au.email,
         s.avis_note, s.avis_texte, s.motif, s.details, s.status, s.decision,
         s.admin_note, s.created_at, s.handled_at
  FROM signalements_avis s
  LEFT JOIN establishments e ON e.id = s.establishment_id
  LEFT JOIN profiles rp ON rp.id = s.reporter_id
  LEFT JOIN profiles au ON au.id = s.auteur_id
  WHERE p_status IS NULL OR s.status = p_status
  ORDER BY s.created_at DESC
  LIMIT 200;
END $$;
REVOKE ALL ON FUNCTION public.admin_signalements_avis(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_signalements_avis(text) TO authenticated;

-- Signaler : réservé au gérant de la fiche concernée (ou à un admin).
CREATE OR REPLACE FUNCTION public.signaler_avis(p_review_id uuid, p_motif text, p_details text DEFAULT NULL)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_r record;
  v_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Connexion requise' USING ERRCODE = '42501';
  END IF;
  SELECT r.id, r.user_id, r.rating, r.comment, r.establishment_id, e.owner_id
    INTO v_r
    FROM reviews r JOIN establishments e ON e.id = r.establishment_id
   WHERE r.id = p_review_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Avis introuvable';
  END IF;
  IF v_r.owner_id IS DISTINCT FROM v_uid AND NOT coalesce(public.is_admin(), false) THEN
    RAISE EXCEPTION 'Seul le gérant de cet établissement peut signaler cet avis' USING ERRCODE = '42501';
  END IF;
  IF p_motif IS NULL OR p_motif NOT IN ('faux_avis','haine','harcelement','contenu_sexuel',
                                        'donnees_personnelles','hors_sujet','autre') THEN
    RAISE EXCEPTION 'Motif inconnu';
  END IF;
  -- Déjà signalé et en attente : on renvoie le signalement existant (pas de doublon).
  SELECT s.id INTO v_id FROM signalements_avis s WHERE s.review_id = p_review_id AND s.status = 'open';
  IF v_id IS NOT NULL THEN
    RETURN v_id;
  END IF;
  IF (SELECT count(*) FROM signalements_avis s
       WHERE s.reporter_id = v_uid AND s.created_at > now() - interval '1 day') >= 10 THEN
    RAISE EXCEPTION 'Trop de signalements aujourd''hui. Réessayez demain.';
  END IF;
  INSERT INTO signalements_avis (review_id, establishment_id, reporter_id, auteur_id, avis_note, avis_texte, motif, details)
  VALUES (v_r.id, v_r.establishment_id, v_uid, v_r.user_id, v_r.rating, left(v_r.comment, 2000), p_motif,
          nullif(left(btrim(coalesce(p_details, '')), 1000), ''))
  RETURNING id INTO v_id;
  RETURN v_id;
END $$;
REVOKE ALL ON FUNCTION public.signaler_avis(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.signaler_avis(uuid, text, text) TO authenticated;

-- ---------------------------------------------------------------------------
-- 4. Conservation : signalements d'avis traités effacés 1 an après traitement
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.purge_signalements_avis()
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  DELETE FROM signalements_avis WHERE status <> 'open' AND handled_at < now() - interval '1 year';
$$;
REVOKE ALL ON FUNCTION public.purge_signalements_avis() FROM PUBLIC, anon, authenticated;

DO $$ BEGIN
  PERFORM cron.unschedule('pn-purge-signalements-avis');
EXCEPTION WHEN others THEN NULL; END $$;
SELECT cron.schedule('pn-purge-signalements-avis', '52 3 * * *', 'SELECT public.purge_signalements_avis()');
