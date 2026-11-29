-- =====================================================================
-- 89 — Galeries photos des membres Premium vraiment privées (audit externe, lot 5 — A04)
-- 29/11/2026
--
-- Avant : les photos de galerie étaient rangées dans le dossier public « avatars » :
-- quiconque connaissait l'adresse d'une photo pouvait l'ouvrir, sans compte.
-- Désormais : dossier PRIVÉ « galeries ». Une photo ne s'ouvre qu'avec une adresse
-- temporaire (1 heure), que seuls peuvent obtenir :
--   - le membre lui-même,
--   - un membre Premium qui n'est pas bloqué par lui (ni ne l'a bloqué),
--   - un admin.
-- Seul un membre Premium peut ajouter des photos, dans son propre dossier ;
-- 5 Mo maximum par photo, formats JPEG / PNG / WebP.
-- Les anciennes photos sont déplacées automatiquement à la prochaine visite du membre
-- sur son profil (voir src/pages/profile/ProfileGallery.tsx).
-- Retour arrière : 89_retour_arriere.sql
-- =====================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('galeries', 'galeries', false, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO UPDATE
  SET public = false, file_size_limit = EXCLUDED.file_size_limit, allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "Galeries : ajout par le membre Premium" ON storage.objects;
CREATE POLICY "Galeries : ajout par le membre Premium" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'galeries'
    AND (storage.foldername(name))[1] = auth.uid()::text
    AND (public.viewer_is_premium() OR coalesce(public.is_admin(), false))
  );

DROP POLICY IF EXISTS "Galeries : remplacement par le membre" ON storage.objects;
CREATE POLICY "Galeries : remplacement par le membre" ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'galeries' AND (storage.foldername(name))[1] = auth.uid()::text)
  WITH CHECK (bucket_id = 'galeries' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS "Galeries : suppression par le membre" ON storage.objects;
CREATE POLICY "Galeries : suppression par le membre" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'galeries' AND ((storage.foldername(name))[1] = auth.uid()::text OR coalesce(public.is_admin(), false)));

-- Lecture (et donc création d'une adresse temporaire) : même règle que la vue public_profiles.
DROP POLICY IF EXISTS "Galeries : lecture par les Premium" ON storage.objects;
CREATE POLICY "Galeries : lecture par les Premium" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'galeries'
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR coalesce(public.is_admin(), false)
      OR (
        public.viewer_is_premium()
        AND (storage.foldername(name))[1] ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        AND NOT public.is_blocked_between(auth.uid(), ((storage.foldername(name))[1])::uuid)
      )
    )
  );

-- Vérification : une ligne. Les deux premières colonnes doivent valoir « true ».
-- « photos_a_deplacer » = nombre d'anciennes photos encore dans le dossier public
-- (elles partiront à la prochaine visite de leur propriétaire sur son profil).
SELECT
  EXISTS (SELECT 1 FROM storage.buckets WHERE id = 'galeries' AND NOT public)            AS dossier_prive,
  (SELECT count(*) FROM pg_policies WHERE schemaname = 'storage' AND policyname LIKE 'Galeries :%') = 4 AS regles_en_place,
  (SELECT count(*) FROM public.profiles p, unnest(p.gallery_urls) u WHERE u LIKE '%/avatars/%') AS photos_a_deplacer;
