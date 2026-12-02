import { Check } from 'lucide-react';
import { EQUIPEMENTS } from '../../lib/importFiche';

/**
 * Rubrique « Bon à savoir » d'une fiche (colonne `establishments.amenities`).
 * Avant, elle ne se remplissait que par l'import de fiche dans l'admin : ni le gérant
 * ni l'admin ne pouvaient la corriger ensuite (demande de Kévin, 01/12/2026).
 * La liste est la même partout (`EQUIPEMENTS`), pour que les icônes de la fiche suivent.
 */
export default function BonASavoir({ valeur, onChange, compact = false, sombre = false }: {
  valeur: string[];
  onChange: (v: string[]) => void;
  compact?: boolean;
  /** Fond toujours sombre (inscription Pros), quel que soit le thème choisi. */
  sombre?: boolean;
}) {
  const basculer = (e: string) =>
    onChange(valeur.includes(e) ? valeur.filter((x) => x !== e) : EQUIPEMENTS.filter((x) => x === e || valeur.includes(x)));
  return (
    <div className="flex flex-wrap gap-2">
      {EQUIPEMENTS.map((e) => {
        const actif = valeur.includes(e);
        return (
          <button
            key={e}
            type="button"
            onClick={() => basculer(e)}
            aria-pressed={actif}
            className={`inline-flex items-center gap-1.5 rounded-full border transition-colors ${compact ? 'h-7 px-2.5 text-[12px]' : 'h-8 px-3 text-sm'} ${
              actif
                ? 'bg-primary text-white border-primary'
                : sombre
                  ? 'bg-transparent text-[#c0c0d0] border-[#2a2a3a] hover:border-primary'
                  : 'bg-transparent text-gray-700 dark:text-gray-300 border-light-border dark:border-dark-border hover:border-primary'
            }`}
          >
            {actif && <Check size={14} />}
            {e}
          </button>
        );
      })}
    </div>
  );
}
