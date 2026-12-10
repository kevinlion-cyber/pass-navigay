import { useEffect, useState, useCallback } from 'react';
import { Check, Loader2, Eye } from 'lucide-react';
import toast from 'react-hot-toast';
import { supabase } from '../../lib/supabase';

// Consultations anormales (migration 101) : un compte a voulu ouvrir plus de 50 profils différents
// le même jour. Au-delà, la base ne lui montre plus les réponses sensibles (identité de genre,
// pronoms, orientation, recherche). Signe possible de collecte de données ou de harcèlement.

interface Alerte {
  lecteur: string; pseudo: string | null; jour: string; profils_ouverts: number;
  tentatives_refusees: number; premiere_alerte: string; traitee_le: string | null;
}

export default function AdminConsultationsAnormales({ onCompte }: { onCompte?: (n: number) => void }) {
  const [alertes, setAlertes] = useState<Alerte[]>([]);
  const [chargement, setChargement] = useState(true);
  const [occupe, setOccupe] = useState<string | null>(null);

  const charger = useCallback(async () => {
    setChargement(true);
    const { data, error } = await supabase.rpc('admin_consultations_anormales');
    if (error) { setAlertes([]); } else setAlertes((data ?? []) as Alerte[]);
    setChargement(false);
  }, []);

  useEffect(() => { charger(); }, [charger]);
  useEffect(() => { onCompte?.(alertes.filter((a) => !a.traitee_le).length); }, [alertes, onCompte]);

  const traiter = async (a: Alerte) => {
    setOccupe(a.lecteur + a.jour);
    const { error } = await supabase.rpc('admin_traiter_consultation_anormale', { p_lecteur: a.lecteur, p_jour: a.jour });
    if (error) toast.error('Action impossible'); else { toast.success('Marquée comme traitée'); charger(); }
    setOccupe(null);
  };

  if (chargement) return <div className="py-10 flex justify-center"><Loader2 className="animate-spin text-primary" size={20} /></div>;

  return (
    <div className="space-y-3">
      <p className="text-sm text-gray-500">
        Comptes qui ont voulu ouvrir plus de 50 profils différents dans la même journée. Au-delà, les réponses sensibles des autres
        membres leur sont masquées jusqu'au lendemain. Regardez le compte dans Membres : une collecte de données ou un harcèlement
        justifie une suppression du compte.
      </p>
      {alertes.length === 0 ? (
        <p className="text-sm text-gray-500 py-8 text-center">Aucune consultation anormale.</p>
      ) : alertes.map((a) => (
        <div key={a.lecteur + a.jour} className={`flex items-center justify-between gap-3 flex-wrap p-4 rounded-card border border-light-border dark:border-dark-border bg-light-surface dark:bg-dark-surface ${a.traitee_le ? 'opacity-60' : ''}`}>
          <div className="text-sm">
            <p className="font-semibold text-gray-900 dark:text-white flex items-center gap-1.5"><Eye size={14} className="text-primary" /> {a.pseudo || 'Compte supprimé'}</p>
            <p className="text-gray-500 text-xs mt-0.5">
              Le {new Date(a.jour).toLocaleDateString('fr-FR')} : {a.profils_ouverts} profils ouverts, {a.tentatives_refusees} tentative{a.tentatives_refusees > 1 ? 's' : ''} refusée{a.tentatives_refusees > 1 ? 's' : ''}
              {a.traitee_le && <> · traitée le {new Date(a.traitee_le).toLocaleDateString('fr-FR')}</>}
            </p>
          </div>
          {!a.traitee_le && (
            <button type="button" onClick={() => traiter(a)} disabled={occupe === a.lecteur + a.jour}
              className="text-sm flex items-center gap-1.5 py-1.5 px-3 rounded-input border border-light-border dark:border-dark-border hover:border-primary disabled:opacity-50">
              {occupe === a.lecteur + a.jour ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />} Marquer comme traitée
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
