import { useState, useRef } from 'react';
import { Camera, Image as ImageIcon, Store } from 'lucide-react';
import toast from 'react-hot-toast';
import RecadrageModal from '../../components/ui/RecadrageModal';

export interface Step3Data {
  logoBlob: Blob | null;
  logoPreview: string | null;
  bannerBlob: Blob | null;
  bannerPreview: string | null;
  galleryBlobs: Blob[];
  galleryPreviews: string[];
}

interface RegisterStep3Props {
  data: Step3Data;
  onChange: (data: Step3Data) => void;
  onPrev: () => void;
  onSubmit: () => void;
  submitting: boolean;
}

export default function RegisterStep3({ data, onChange, onPrev, onSubmit, submitting }: RegisterStep3Props) {
  const [cropSrc, setCropSrc] = useState<string | null>(null);
  const [cropType, setCropType] = useState<'logo' | 'banner'>('logo');

  const logoRef = useRef<HTMLInputElement>(null);
  const bannerRef = useRef<HTMLInputElement>(null);

  const handleFileSelect = (type: 'logo' | 'banner', e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const maxSize = type === 'logo' ? 5 : 10;
    if (file.size > maxSize * 1024 * 1024) {
      toast.error(`Taille maximale : ${maxSize} Mo`);
      return;
    }
    setCropType(type);
    setCropSrc(URL.createObjectURL(file));
    e.target.value = '';
  };

  const handleCropConfirm = (blob: Blob) => {
    const preview = URL.createObjectURL(blob);
    if (cropType === 'logo') onChange({ ...data, logoBlob: blob, logoPreview: preview });
    else onChange({ ...data, bannerBlob: blob, bannerPreview: preview });
    setCropSrc(null);
  };

  const handleCropCancel = () => setCropSrc(null);

  const cropAspect = cropType === 'logo' ? 1 : 16 / 9;
  const cropTitle = cropType === 'logo' ? 'Recadrez votre logo' : 'Recadrez votre photo principale';
  const cropOutputW = cropType === 'logo' ? 400 : cropType === 'banner' ? 1280 : 800;
  const cropOutputH = cropType === 'logo' ? 400 : cropType === 'banner' ? 720 : 600;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-[20px] font-bold text-white">Ajoutez vos photos</h2>
        <p className="text-[13px] mt-1" style={{ color: '#a0a0b0' }}>
          Un bon visuel, c'est ce qui donne envie de venir. Étape facultative : vous pourrez les ajouter plus tard depuis votre espace.
        </p>
      </div>

      <div>
        <p className="text-[11px] font-semibold tracking-wider mb-1" style={{ color: '#a0a0b0' }}>
          LOGO (format carré 1:1)
        </p>
        <p className="text-[12px] mb-3" style={{ color: '#606070' }}>
          Affiché en vignette dans les listes et sur la carte.
        </p>

        {data.logoPreview ? (
          <div className="flex items-center gap-4">
            <img src={data.logoPreview} alt="" className="w-24 h-24 rounded-full object-cover" />
            <button
              onClick={() => logoRef.current?.click()}
              className="text-[13px] font-medium transition-colors hover:underline"
              style={{ color: '#7B2D8B' }}
            >
              Changer
            </button>
          </div>
        ) : (
          <button
            onClick={() => logoRef.current?.click()}
            className="w-full flex flex-col items-center justify-center gap-2 py-6 rounded-[10px] transition-colors hover:border-[#7B2D8B]"
            style={{ border: '2px dashed #2a2a3a', height: 140 }}
          >
            <Store size={28} style={{ color: '#606070' }} />
            <span className="text-[13px] text-[#c0c0d0]">Cliquez pour ajouter votre logo</span>
            <span className="text-[11px]" style={{ color: '#606070' }}>JPG, PNG, WEBP · Max 5 Mo</span>
          </button>
        )}
        <input ref={logoRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => handleFileSelect('logo', e)} />
      </div>

      <div>
        <p className="text-[11px] font-semibold tracking-wider mb-1" style={{ color: '#a0a0b0' }}>
          PHOTO PRINCIPALE (format 16:9)
        </p>
        <p className="text-[12px] mb-3" style={{ color: '#606070' }}>
          Image mise en avant sur votre fiche. Montrez l'ambiance de votre établissement.
        </p>

        {data.bannerPreview ? (
          <div>
            <img src={data.bannerPreview} alt="" className="w-full rounded-lg object-cover" style={{ aspectRatio: '16/9' }} />
            <button
              onClick={() => bannerRef.current?.click()}
              className="mt-2 text-[13px] font-medium transition-colors hover:underline"
              style={{ color: '#7B2D8B' }}
            >
              Changer
            </button>
          </div>
        ) : (
          <button
            onClick={() => bannerRef.current?.click()}
            className="w-full flex flex-col items-center justify-center gap-2 py-6 rounded-[10px] transition-colors hover:border-[#7B2D8B]"
            style={{ border: '2px dashed #2a2a3a', height: 160 }}
          >
            <Camera size={28} style={{ color: '#606070' }} />
            <span className="text-[13px] text-[#c0c0d0]">Cliquez pour ajouter votre photo principale</span>
            <span className="text-[11px]" style={{ color: '#606070' }}>JPG, PNG, WEBP · Max 10 Mo</span>
          </button>
        )}
        <input ref={bannerRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => handleFileSelect('banner', e)} />
      </div>

      {/* Galerie : réservée aux fiches Pro (règle de Kévin, migration 53). Elle était proposée ici
          alors que la fiche est encore gratuite à l'inscription : la base refusait les photos et
          elles se perdaient sans message (fiche Velours d'Âme, 01/12/2026). Choix A de Kévin (02/12) :
          on ne la propose plus ici, on explique où la trouver. */}
      <div className="rounded-[10px] p-4 flex gap-3" style={{ background: 'rgba(123,45,139,0.08)', border: '1px solid rgba(123,45,139,0.3)' }}>
        <ImageIcon size={22} className="shrink-0" style={{ color: '#c084f5' }} />
        <div>
          <p className="text-[13px] font-semibold text-white mb-1">Galerie photo : disponible avec le Pass Pro</p>
          <p className="text-[12px]" style={{ color: '#a0a0b0' }}>
            Jusqu'à 20 photos pour donner envie. Vous pourrez les ajouter depuis votre espace partenaire
            (Mon établissement → Galerie photo) dès l'activation de votre Pass Pro.
          </p>
        </div>
      </div>

      <div className="flex gap-3 pt-2">
        <button
          onClick={onPrev}
          disabled={submitting}
          className="flex-1 py-3.5 rounded-[10px] text-[14px] font-medium text-white transition-colors"
          style={{ border: '1px solid #2a2a3a' }}
        >
          &larr; Précédent
        </button>
        <button
          onClick={onSubmit}
          disabled={submitting}
          className="flex-[2] py-3.5 rounded-[10px] text-[15px] font-semibold text-white transition-colors"
          style={{ background: '#7B2D8B' }}
        >
          {data.logoBlob || data.bannerBlob ? 'Continuer' : 'Passer cette étape'}
        </button>
      </div>

      {cropSrc && (
        <RecadrageModal
          source={cropSrc}
          proportion={cropAspect}
          titre={cropTitle}
          largeurSortie={cropOutputW}
          hauteurSortie={cropOutputH}
          onAnnuler={handleCropCancel}
          onValider={handleCropConfirm}
        />
      )}
    </div>
  );
}
