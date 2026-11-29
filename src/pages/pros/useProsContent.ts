import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import {
  DEFAULT_PROS_CONTENT,
  PROS_SETTINGS_KEY,
  ProsContent,
  ProsStatItem,
  mergeProsContent,
} from './prosContent';

type LiveCounts = {
  establishments: number | null;
  events: number | null;
  members: number | null;
  reviews: number | null;
  promotions: number | null;
};

// Formate un compteur pour l'affichage (ex. 1234 -> "1 234").
function fmt(n: number): string {
  return n.toLocaleString('fr-FR');
}

// Résout la valeur affichée d'une stat selon le mode et les compteurs live.
export function resolveStatValue(
  item: ProsStatItem,
  mode: 'auto' | 'manual',
  counts: LiveCounts,
): string {
  if (mode === 'manual' || item.source === 'custom') return item.value || '—';
  const n = counts[item.source as keyof LiveCounts];
  return n == null ? '—' : fmt(n);
}

export function useProsContent() {
  const [content, setContent] = useState<ProsContent>(DEFAULT_PROS_CONTENT);
  const [counts, setCounts] = useState<LiveCounts>({
    establishments: null,
    events: null,
    members: null,
    reviews: null,
    promotions: null,
  });

  useEffect(() => {
    let alive = true;

    // 1) contenu éditable
    supabase
      .from('app_settings')
      .select('value')
      .eq('key', PROS_SETTINGS_KEY)
      .maybeSingle()
      .then(({ data }) => {
        if (!alive) return;
        if (data?.value) {
          try {
            setContent(mergeProsContent(JSON.parse(data.value)));
          } catch {
            setContent(DEFAULT_PROS_CONTENT);
          }
        }
      });

    // 2) compteurs live (lisibles en anonyme)
    const head = (table: string) =>
      supabase.from(table).select('id', { count: 'exact', head: true });

    // Promotions « en cours » = encore valides (comme la page Promos).
    const promosHead = supabase
      .from('public_promotions')
      .select('id', { count: 'exact', head: true })
      .gte('valid_until', new Date().toISOString());

    Promise.all([
      head('establishments'),
      head('events'),
      // Profils réservés aux membres connectés (migration 85) : seul le nombre est public.
      supabase.rpc('nombre_membres', { p_inclure_pros: true }),
      head('reviews'),
      promosHead,
    ]).then(([e, ev, m, r, p]) => {
      if (!alive) return;
      setCounts({
        establishments: e.count ?? null,
        events: ev.count ?? null,
        members: typeof m.data === 'number' ? m.data : null,
        reviews: r.count ?? null,
        promotions: p.count ?? null,
      });
    });

    return () => {
      alive = false;
    };
  }, []);

  return { content, counts };
}
