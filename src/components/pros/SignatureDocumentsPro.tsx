import { useState } from 'react';
import { ChevronDown, ChevronUp, ExternalLink } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { CharteContenu, ConditionsContenu, VERSION_CHARTE, VERSION_CONDITIONS_PRO } from './DocumentsPros';

/**
 * Bloc de signature de la Charte Safe Place et des Conditions de participation (29/11/2026).
 * Utilisé dans l'inscription par la page Pros et dans l'espace partenaire.
 * Signature électronique simple : deux cases + nom et fonction saisis ; la preuve est
 * enregistrée par la base (signer_documents_pro, migration 82).
 */

export interface SignatureData {
  nom: string;
  fonction: string;
  charte: boolean;
  conditions: boolean;
}

export const signatureVide = (nom = ''): SignatureData => ({ nom, fonction: '', charte: false, conditions: false });

export const signatureValide = (s: SignatureData) =>
  s.charte && s.conditions && s.nom.trim().length >= 2 && s.fonction.trim().length >= 2;

/** Enregistre la signature pour l'établissement du gérant connecté. */
export async function enregistrerSignature(establishmentId: string, s: SignatureData) {
  const { error } = await supabase.rpc('signer_documents_pro', {
    p_establishment_id: establishmentId,
    p_nom: s.nom.trim(),
    p_fonction: s.fonction.trim(),
    p_version_charte: VERSION_CHARTE,
    p_version_conditions: VERSION_CONDITIONS_PRO,
    p_navigateur: typeof navigator !== 'undefined' ? navigator.userAgent : null,
  });
  if (error) throw new Error(error.message);
}

function Document({ titre, lien, ouvert, onToggle, children }: {
  titre: string; lien: string; ouvert: boolean; onToggle: () => void; children: React.ReactNode;
}) {
  return (
    <div className="rounded-[10px] overflow-hidden" style={{ border: '1px solid #2a2a3a', background: '#0f0f17' }}>
      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
        <button type="button" onClick={onToggle} className="flex items-center gap-2 text-left text-[13.5px] font-semibold text-white flex-1">
          {ouvert ? <ChevronUp size={16} /> : <ChevronDown size={16} />} {titre}
        </button>
        <a href={lien} target="_blank" rel="noopener" className="flex items-center gap-1 text-[12px] text-[#c084f5] hover:underline shrink-0">
          Ouvrir <ExternalLink size={12} />
        </a>
      </div>
      {ouvert && (
        <div className="max-h-[300px] overflow-y-auto px-4 pb-4 text-[#c8c8d4]" style={{ borderTop: '1px solid #2a2a3a' }}>
          <div className="pt-3">{children}</div>
        </div>
      )}
    </div>
  );
}

export default function SignatureDocumentsPro({ valeur, onChange }: { valeur: SignatureData; onChange: (v: SignatureData) => void }) {
  const [ouvert, setOuvert] = useState<'charte' | 'conditions' | null>('charte');
  const champ = 'w-full rounded-[8px] px-3 py-2.5 text-[14px] text-white outline-none focus:ring-2 focus:ring-[#7B2D8B]';
  const style = { background: '#1a1a24', border: '1px solid #2a2a3a' };

  return (
    <div className="space-y-3">
      <p className="text-[13px] text-[#a0a0b0]">
        Pour figurer parmi les établissements engagés, merci de lire et de signer ces deux documents. Rien de caché, rien en petits caractères.
      </p>

      <Document titre="Charte Safe Place PassNavigay" lien="/legal/charte" ouvert={ouvert === 'charte'} onToggle={() => setOuvert(ouvert === 'charte' ? null : 'charte')}>
        <CharteContenu />
      </Document>
      <Document titre="Conditions de participation" lien="/legal/conditions-pros" ouvert={ouvert === 'conditions'} onToggle={() => setOuvert(ouvert === 'conditions' ? null : 'conditions')}>
        <ConditionsContenu />
      </Document>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
        <div>
          <label className="block text-[12.5px] font-medium text-[#a0a0b0] mb-1">Nom et prénom du signataire</label>
          <input className={champ} style={style} value={valeur.nom} maxLength={120}
            onChange={(e) => onChange({ ...valeur, nom: e.target.value })} placeholder="Ex. : Camille Martin" />
        </div>
        <div>
          <label className="block text-[12.5px] font-medium text-[#a0a0b0] mb-1">Fonction</label>
          <input className={champ} style={style} value={valeur.fonction} maxLength={80}
            onChange={(e) => onChange({ ...valeur, fonction: e.target.value })} placeholder="Ex. : Gérant·e, directeur·rice" />
        </div>
      </div>

      <label className="flex items-start gap-2.5 text-[13px] leading-snug text-[#c8c8d4] cursor-pointer">
        <input type="checkbox" checked={valeur.charte} onChange={(e) => onChange({ ...valeur, charte: e.target.checked })}
          className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer accent-[#7B2D8B]" />
        <span>J'ai lu la <strong className="text-white">Charte Safe Place</strong> et je m'engage à la respecter, pour moi et mon équipe.</span>
      </label>
      <label className="flex items-start gap-2.5 text-[13px] leading-snug text-[#c8c8d4] cursor-pointer">
        <input type="checkbox" checked={valeur.conditions} onChange={(e) => onChange({ ...valeur, conditions: e.target.checked })}
          className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer accent-[#7B2D8B]" />
        <span>J'ai lu et j'accepte les <strong className="text-white">Conditions de participation</strong> (lien vers ma fiche sur mon site, sticker, engagements réciproques).</span>
      </label>
      <p className="text-[11.5px] text-[#606070]">
        En cochant ces cases et en indiquant votre nom, vous signez électroniquement ces documents au nom de votre établissement.
        La date, l'heure et la version signée sont enregistrées. Vous pouvez vous retirer à tout moment, sans frais.
      </p>
    </div>
  );
}
