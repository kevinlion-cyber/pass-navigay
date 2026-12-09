import { useState } from 'react';
import { Check, Plus, X } from 'lucide-react';
import { EQUIPEMENTS, PERSO_MAX, PERSO_LONGUEUR_MAX, nettoyerInfoPerso } from '../../lib/importFiche';

/**
 * Rubrique « Bon à savoir » d'une fiche (colonne `establishments.amenities`).
 * Avant, elle ne se remplissait que par l'import de fiche dans l'admin : ni le gérant
 * ni l'admin ne pouvaient la corriger ensuite (demande de Kévin, 01/12/2026).
 * La liste est la même partout (`EQUIPEMENTS`), pour que les icônes de la fiche suivent.
 *
 * Infos personnalisées (demande de Kévin, 09/12/2026) : le gérant ou l'admin peut ajouter
 * ses propres infos (ex. « Fermé le lundi », « Wi-Fi gratuit »), PERSO_MAX au plus,
 * PERSO_LONGUEUR_MAX caractères chacune. Elles sont rangées après celles de la liste.
 */
export default function BonASavoir({ valeur, onChange, compact = false, sombre = false }: {
  valeur: string[];
  onChange: (v: string[]) => void;
  compact?: boolean;
  /** Fond toujours sombre (inscription Pros), quel que soit le thème choisi. */
  sombre?: boolean;
}) {
  const [saisie, setSaisie] = useState('');
  const [erreur, setErreur] = useState('');
  const perso = valeur.filter((x) => !EQUIPEMENTS.includes(x));

  const ranger = (connus: string[], autres: string[]) => [...EQUIPEMENTS.filter((e) => connus.includes(e)), ...autres];

  const basculer = (e: string) => {
    const connus = valeur.filter((x) => EQUIPEMENTS.includes(x));
    onChange(ranger(connus.includes(e) ? connus.filter((x) => x !== e) : [...connus, e], perso));
  };

  const ajouter = () => {
    const t = nettoyerInfoPerso(saisie);
    if (!t) return;
    // Si le texte correspond à une info de la liste, on coche simplement celle-ci.
    const connu = EQUIPEMENTS.find((e) => e.toLowerCase() === t.toLowerCase());
    if (connu) {
      if (!valeur.includes(connu)) basculer(connu);
      setSaisie(''); setErreur('');
      return;
    }
    if (perso.some((p) => p.toLowerCase() === t.toLowerCase())) { setErreur('Cette info est déjà ajoutée.'); return; }
    if (perso.length >= PERSO_MAX) { setErreur(`${PERSO_MAX} infos personnalisées au maximum.`); return; }
    onChange(ranger(valeur, [...perso, t]));
    setSaisie(''); setErreur('');
  };

  const retirer = (p: string) => onChange(valeur.filter((x) => x !== p));

  const taille = compact ? 'h-7 px-2.5 text-[12px]' : 'h-8 px-3 text-sm';
  const inactif = sombre
    ? 'bg-transparent text-[#c0c0d0] border-[#2a2a3a] hover:border-primary'
    : 'bg-transparent text-gray-700 dark:text-gray-300 border-light-border dark:border-dark-border hover:border-primary';

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {EQUIPEMENTS.map((e) => {
          const actif = valeur.includes(e);
          return (
            <button
              key={e}
              type="button"
              onClick={() => basculer(e)}
              aria-pressed={actif}
              className={`inline-flex items-center gap-1.5 rounded-full border transition-colors ${taille} ${
                actif ? 'bg-primary text-white border-primary' : inactif
              }`}
            >
              {actif && <Check size={14} />}
              {e}
            </button>
          );
        })}
        {perso.map((p) => (
          <span key={p} className={`inline-flex items-center gap-1.5 rounded-full border bg-primary text-white border-primary ${taille}`}>
            {p}
            <button type="button" onClick={() => retirer(p)} aria-label={`Retirer « ${p} »`} className="rounded-full hover:bg-white/20 p-0.5 -mr-1">
              <X size={13} />
            </button>
          </span>
        ))}
      </div>

      <div>
        <div className="flex gap-2">
          <input
            type="text"
            value={saisie}
            maxLength={PERSO_LONGUEUR_MAX}
            onChange={(e) => { setSaisie(e.target.value); setErreur(''); }}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); ajouter(); } }}
            placeholder="Ajouter une info (ex. Wi-Fi gratuit, Fermé le lundi)"
            className={`flex-1 min-w-0 rounded-input border px-3 ${compact ? 'h-8 text-[12px]' : 'h-9 text-sm'} ${
              sombre
                ? 'bg-[#14141e] text-white border-[#2a2a3a] placeholder:text-[#606070]'
                : 'bg-white dark:bg-dark-surface text-gray-900 dark:text-white border-light-border dark:border-dark-border placeholder:text-gray-400'
            } focus:outline-none focus:border-primary`}
          />
          <button
            type="button"
            onClick={ajouter}
            disabled={!saisie.trim()}
            className={`shrink-0 inline-flex items-center gap-1 rounded-input bg-primary text-white px-3 disabled:opacity-40 ${compact ? 'h-8 text-[12px]' : 'h-9 text-sm'}`}
          >
            <Plus size={14} /> Ajouter
          </button>
        </div>
        <p className={`mt-1 text-[11px] ${erreur ? 'text-[#c0392b]' : sombre ? 'text-[#606070]' : 'text-gray-500'}`}>
          {erreur || `${perso.length}/${PERSO_MAX} infos personnalisées · ${PERSO_LONGUEUR_MAX} caractères maximum`}
        </p>
      </div>
    </div>
  );
}
