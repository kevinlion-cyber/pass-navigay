import { useState } from 'react';
import { ShieldCheck, X, Loader2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../../contexts/AuthContext';
import SignatureDocumentsPro, { signatureVide, signatureValide, enregistrerSignature, type SignatureData } from './SignatureDocumentsPro';

// Espace partenaire : tant que la fiche n'est pas engagée (charte non signée), on propose de signer.
export default function BandeauCharte({ establishmentId, onSigne }: { establishmentId: string; onSigne: () => void }) {
  const { profile } = useAuth();
  const [ouvert, setOuvert] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  const [signature, setSignature] = useState<SignatureData>(signatureVide(`${profile?.prenom ?? ''} ${profile?.nom ?? ''}`.trim()));

  const signer = async () => {
    setEnvoi(true);
    try {
      await enregistrerSignature(establishmentId, signature);
      toast.success('Merci ! Votre établissement est maintenant engagé par la charte.');
      setOuvert(false);
      onSigne();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "La signature n'a pas pu être enregistrée.");
    }
    setEnvoi(false);
  };

  return (
    <>
      <div className="rounded-card p-4 flex flex-col sm:flex-row sm:items-center gap-3" style={{ background: 'rgba(123,45,139,0.12)', border: '1px solid rgba(123,45,139,0.4)' }}>
        <ShieldCheck size={28} className="shrink-0" style={{ color: '#c084f5' }} />
        <div className="flex-1">
          <p className="text-sm font-semibold text-gray-900 dark:text-white">Signez la Charte Safe Place</p>
          <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
            Gratuit et sans engagement de durée. Votre fiche affichera le badge « Engagé par la charte ».
          </p>
        </div>
        <button onClick={() => setOuvert(true)} className="btn-primary text-sm py-2 px-4 shrink-0">Lire et signer</button>
      </div>

      {ouvert && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-3 bg-black/70" onClick={() => !envoi && setOuvert(false)}>
          <div className="w-full max-w-[640px] max-h-[92dvh] flex flex-col rounded-[16px]" style={{ background: '#14141e', border: '1px solid #2a2a3a' }} onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-5 py-4" style={{ borderBottom: '1px solid #2a2a3a' }}>
              <h2 className="text-[16px] font-bold text-white">Charte et conditions</h2>
              <button onClick={() => setOuvert(false)} disabled={envoi} className="text-[#606070] hover:text-white" aria-label="Fermer"><X size={20} /></button>
            </div>
            <div className="flex-1 overflow-y-auto px-5 py-5">
              <SignatureDocumentsPro valeur={signature} onChange={setSignature} />
            </div>
            <div className="px-5 py-4" style={{ borderTop: '1px solid #2a2a3a' }}>
              <button onClick={signer} disabled={envoi || !signatureValide(signature)}
                className="w-full py-3 rounded-[10px] text-[15px] font-semibold text-white flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                style={{ background: '#7B2D8B' }}>
                {envoi && <Loader2 size={16} className="animate-spin" />} Signer
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
