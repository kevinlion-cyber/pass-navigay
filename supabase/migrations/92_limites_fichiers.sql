-- =====================================================================
-- 92 — Limites sur les fichiers envoyés (rapport d'audit, section 7 « Stockage et téléversements »)
-- 29/11/2026
--
-- Avant : les dossiers publics de photos acceptaient n'importe quel fichier, de n'importe
-- quelle taille (un membre connecté pouvait y déposer un fichier énorme ou qui n'est pas
-- une image). Désormais : images seulement (JPEG, PNG, WebP), avec une taille maximale.
-- Le site envoie déjà des images réduites (quelques centaines de Ko) : aucun effet pour
-- les utilisateurs normaux.
-- Retour arrière :
--   UPDATE storage.buckets SET file_size_limit = NULL, allowed_mime_types = NULL
--   WHERE id IN ('avatars','establishment-logos','establishment-banners','establishment-photos',
--                'event-images','promo-images','site-assets','place-photos');
-- =====================================================================

UPDATE storage.buckets
SET file_size_limit = 5242880,   -- 5 Mo
    allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp']
WHERE id IN ('avatars', 'establishment-logos', 'establishment-banners', 'establishment-photos',
             'event-images', 'promo-images');

-- Dossiers alimentés par l'admin (imports de fiches, logos des fenêtres d'accueil, photos Google).
UPDATE storage.buckets
SET file_size_limit = 10485760,  -- 10 Mo
    allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp']
WHERE id IN ('site-assets', 'place-photos');

-- Vérification : liste des dossiers et de leurs limites (toutes les lignes doivent avoir
-- une taille et des types renseignés).
SELECT id AS dossier, public, file_size_limit / 1048576 AS taille_max_mo, allowed_mime_types AS types
FROM storage.buckets ORDER BY id;
