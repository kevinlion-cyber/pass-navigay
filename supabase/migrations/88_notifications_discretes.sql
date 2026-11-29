-- =====================================================================
-- 88 — Notifications de messages discrètes (audit externe, lot 4 — A10)
-- 29/11/2026
--
-- Avant : la notification affichait le nom de l'expéditeur et le début du message,
-- visibles sur l'écran verrouillé par n'importe qui ayant le téléphone en main.
-- Désormais : notification neutre par défaut (« Nouveau message sur Pass Navigay »).
-- Le membre peut choisir d'afficher l'expéditeur et le début du message (notify_apercu).
-- Le réglage « notifications activées » ne vaut plus « oui » par défaut : il passe à
-- « oui » quand le membre les active (et autorise son navigateur).
-- Retour arrière : ALTER TABLE public.profiles DROP COLUMN notify_apercu;
--                  ALTER TABLE public.profiles ALTER COLUMN notify_messages SET DEFAULT true;
-- =====================================================================

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS notify_apercu boolean NOT NULL DEFAULT false;
ALTER TABLE public.profiles ALTER COLUMN notify_messages SET DEFAULT false;

-- Le réglage affiché correspond à la réalité : sans appareil abonné, pas de notification.
UPDATE public.profiles p SET notify_messages = false
WHERE p.notify_messages AND NOT EXISTS (SELECT 1 FROM public.push_subscriptions s WHERE s.user_id = p.id);

-- Vérification : une seule ligne avec « true » partout.
SELECT
  EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'profiles' AND column_name = 'notify_apercu') AS apercu_reglable,
  (SELECT column_default FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'profiles' AND column_name = 'notify_messages') = 'false' AS desactive_par_defaut;
