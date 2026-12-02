import { useEffect, useState } from 'react';
import { geocodeSuggest, type GeoFeature } from '../../lib/geocode';
import { supabase } from '../../lib/supabase';
import { useCategories } from '../../contexts/CategoriesContext';
import type { CategoryKey } from '../../lib/types';
import { normaliserSiteWeb } from '../../lib/liens';
import BonASavoir from '../../components/ui/BonASavoir';

export interface Step2Data {
  name: string;
  category: string;
  subcategory: string;
  address: string;
  city: string;
  postal_code: string;
  latitude: number | null;
  longitude: number | null;
  phone: string;
  website: string;
  description: string;
  /** Rubrique « Bon à savoir » de la fiche (equipements). */
  amenities: string[];
}

interface RegisterStep2Props {
  data: Step2Data;
  onChange: (data: Step2Data) => void;
  onNext: () => void;
  onPrev: () => void;
  /** Le gérant reconnaît sa fiche déjà présente dans l'annuaire : on l'envoie la revendiquer. */
  onReprendre?: (establishmentId: string) => void;
  /** Infos de l'étape 1, pour reconnaître la fiche dès l'arrivée (e-mail pro, téléphone). */
  emailGerant?: string;
  telephoneGerant?: string;
}

interface FicheExistante { id: string; name: string; city: string | null; address: string | null; deja_geree: boolean; raison?: string }

// Texte tapé → motif « contient » sûr pour ilike (sans jokers % _ ni caractères réservés).
const motifIlike = (t: string) => {
  const v = t.replace(/[%_\\"(),]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
  return v.length >= 3 ? `%${v}%` : null;
};

export default function RegisterStep2({ data, onChange, onNext, onPrev, onReprendre, emailGerant = '', telephoneGerant = '' }: RegisterStep2Props) {
  const { categories, categoryKeys } = useCategories();
  const CATEGORY_OPTIONS = categoryKeys.map((k) => ({ value: k, label: categories[k].label }));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [suggestions, setSuggestions] = useState<GeoFeature[]>([]);
  const [existantes, setExistantes] = useState<FicheExistante[]>([]);
  const [ignorerExistantes, setIgnorerExistantes] = useState(false);

  // Anti-doublons (29/11/2026) : beaucoup de lieux sont déjà dans l'annuaire. Dès l'arrivée à
  // cette étape, la base cherche la fiche du gérant avec ce qu'il a déjà saisi (e-mail pro → site,
  // téléphones, adresse choisie, nom + ville) — fonction chercher_fiches_existantes (migration 84).
  useEffect(() => {
    if (ignorerExistantes) { setExistantes([]); return; }
    const t = setTimeout(async () => {
      try {
        const { data: rows, error } = await supabase.rpc('chercher_fiches_existantes', {
          p_email: emailGerant || null,
          p_telephones: [telephoneGerant, data.phone].filter((x) => x && x.trim()),
          p_nom: data.name || null,
          p_ville: data.city || null,
          p_lat: data.latitude || null,
          p_lng: data.longitude || null,
        });
        if (error) throw error;
        setExistantes((rows as FicheExistante[]) || []);
      } catch {
        // Fonction absente (migration 84 pas encore lancée) : recherche simple par le nom.
        const motif = motifIlike(data.name);
        if (!motif) { setExistantes([]); return; }
        const ville = data.city.trim();
        let q = supabase.from('establishments').select('id,name,city,address,owner_id').ilike('name', motif).limit(3);
        if (ville.length >= 2) q = q.ilike('city', `%${ville.replace(/[%_\\"(),]/g, ' ').slice(0, 60)}%`);
        const { data: rows } = await q;
        setExistantes(((rows || []) as { id: string; name: string; city: string | null; address: string | null; owner_id: string | null }[])
          .map((r) => ({ id: r.id, name: r.name, city: r.city, address: r.address, deja_geree: !!r.owner_id })));
      }
    }, 500);
    return () => clearTimeout(t);
  }, [data.name, data.city, data.phone, data.latitude, data.longitude, emailGerant, telephoneGerant, ignorerExistantes]);

  const sur = existantes.some((f) => f.raison === 'site' || f.raison === 'telephone');
  const pourquoi: Record<string, string> = { site: 'même site que votre e-mail', telephone: 'même téléphone', adresse: 'même adresse', nom: 'nom proche' };

  const set = <K extends keyof Step2Data>(field: K, value: Step2Data[K]) => {
    onChange({ ...data, [field]: value });
    setErrors((prev) => ({ ...prev, [field]: '' }));
  };

  const searchAddress = async (query: string) => {
    set('address', query);
    if (query.length < 3) { setSuggestions([]); return; }
    try {
      const found = await geocodeSuggest(query);
      if (found) setSuggestions(found);
    } catch { /* skip */ }
  };

  const selectAddress = (feature: GeoFeature) => {
    const ctx = feature.context || [];
    const cityCtx = ctx.find((c: { id: string; text: string }) => c.id.startsWith('place'));
    const postCtx = ctx.find((c: { id: string; text: string }) => c.id.startsWith('postcode'));
    onChange({
      ...data,
      address: feature.place_name,
      longitude: feature.center[0],
      latitude: feature.center[1],
      city: cityCtx?.text || data.city,
      postal_code: postCtx?.text || data.postal_code,
    });
    setSuggestions([]);
    setErrors((p) => ({ ...p, address: '', city: '', postal_code: '' }));
  };

  const validate = (): boolean => {
    const errs: Record<string, string> = {};
    if (!data.name.trim()) errs.name = 'Ce champ est requis.';
    if (!data.category) errs.category = 'Ce champ est requis.';
    if (!data.subcategory) errs.subcategory = 'Ce champ est requis.';
    if (!data.address.trim()) errs.address = 'Ce champ est requis.';
    // Les coordonnées ne sont renseignées que si l'adresse a été CHOISIE dans la
    // liste de suggestions. Tapée à la main, la fiche partait à 0,0 : le lieu
    // s'affichait au milieu de l'Atlantique sur la carte, sans aucune erreur.
    else if (data.latitude === null || data.longitude === null) {
      errs.address = "Choisissez votre adresse dans la liste pour situer votre établissement sur la carte.";
    }
    const site = normaliserSiteWeb(data.website);
    if (site.erreur) errs.website = site.erreur;
    if (!data.city.trim()) errs.city = 'Ce champ est requis.';
    if (!data.postal_code.trim()) errs.postal_code = 'Ce champ est requis.';
    else if (!/^[0-9]{5}$/.test(data.postal_code.trim())) errs.postal_code = 'Code postal invalide (5 chiffres).';
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleCategoryChange = (value: string) => {
    onChange({ ...data, category: value, subcategory: '' });
    setErrors((prev) => ({ ...prev, category: '', subcategory: '' }));
  };

  const handleSubcategoryChange = (value: string) => {
    onChange({ ...data, subcategory: value });
    setErrors((prev) => ({ ...prev, subcategory: '' }));
  };

  const inputStyle = (field: string) => ({
    background: '#0a0a0f',
    border: `1px solid ${errors[field] ? '#ef4444' : '#2a2a3a'}`,
  });

  const subcategories = data.category ? (categories[data.category as CategoryKey]?.subcategories || []) : [];

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-[20px] font-bold text-white">Présentez votre établissement</h2>
        <p className="text-[13px] mt-1" style={{ color: '#a0a0b0' }}>
          Ces informations apparaîtront sur votre fiche dans l'annuaire.
        </p>
      </div>

      <div>
        <label className="block text-[13px] font-medium text-[#c0c0d0] mb-1.5">Nom de l'établissement</label>
        <input
          value={data.name}
          onChange={(e) => set('name', e.target.value)}
          placeholder="Le Cox Bar"
          className="w-full px-4 py-3 rounded-[10px] text-[14px] text-white outline-none transition-colors focus:border-[#7B2D8B]"
          style={inputStyle('name')}
        />
        {errors.name && <p className="text-[12px] text-red-500 mt-1">{errors.name}</p>}
      </div>

      {existantes.length > 0 && (
        <div className="rounded-[10px] p-3.5 space-y-2.5" style={{ background: 'rgba(123,45,139,0.12)', border: '1px solid rgba(123,45,139,0.45)' }}>
          <p className="text-[13px] font-semibold text-white">
            {sur ? 'Nous avons trouvé votre établissement dans l\'annuaire' : 'Votre établissement est peut-être déjà référencé'}
          </p>
          <p className="text-[12px] leading-snug text-[#c8c8d4]">
            Pass Navigay a créé cette fiche automatiquement, à partir d'informations publiques. Si c'est bien la vôtre,
            reprenez-la : vous pourrez ensuite la modifier et la personnaliser (textes, photos, horaires…) pour donner envie
            aux membres de l'appli de venir chez vous.
          </p>
          {existantes.map((f) => (
            <div key={f.id} className="flex items-center gap-3 rounded-[8px] px-3 py-2" style={{ background: '#0a0a0f' }}>
              <div className="flex-1 min-w-0">
                <p className="text-[13px] text-white truncate">{f.name}</p>
                <p className="text-[11.5px] text-[#808090] truncate">{[f.address, f.city].filter(Boolean).join(' · ')}</p>
                {f.raison && pourquoi[f.raison] && <p className="text-[11px] text-[#c084f5]">{pourquoi[f.raison]}</p>}
              </div>
              {f.deja_geree ? (
                <span className="text-[11.5px] text-[#a0a0b0] text-right shrink-0 max-w-[45%]">Déjà gérée. C'est la vôtre ? Écrivez-nous.</span>
              ) : (
                <button type="button" onClick={() => onReprendre?.(f.id)}
                  className="text-[12.5px] font-semibold text-white px-3 py-1.5 rounded-[8px] shrink-0" style={{ background: '#7B2D8B' }}>
                  C'est le mien
                </button>
              )}
            </div>
          ))}
          <p className="text-[11.5px] text-[#a0a0b0]">
            En la reprenant, vous gardez ses avis et ses favoris, et c'est plus rapide.{' '}
            <button type="button" onClick={() => setIgnorerExistantes(true)} className="underline hover:text-white">Non, ce n'est pas mon établissement</button>
          </p>
        </div>
      )}

      <div>
        <label className="block text-[13px] font-medium text-[#c0c0d0] mb-1.5">Catégorie principale</label>
        <select
          value={data.category}
          onChange={(e) => handleCategoryChange(e.target.value)}
          className="w-full px-4 py-3 rounded-[10px] text-[14px] outline-none transition-colors focus:border-[#7B2D8B]"
          style={{
            background: '#1a1a24',
            border: `1px solid ${errors.category ? '#ef4444' : data.category ? '#7B2D8B' : '#2a2a3a'}`,
            color: data.category ? '#ffffff' : '#606070',
          }}
        >
          <option value="" disabled>Choisir une catégorie</option>
          {CATEGORY_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        {errors.category && <p className="text-[12px] text-red-500 mt-1">{errors.category}</p>}
      </div>

      <div>
        <label
          className="block text-[13px] font-medium mb-1.5"
          style={{ color: data.category ? '#c0c0d0' : '#3a3a4a' }}
        >
          Type d'établissement
        </label>
        <select
          value={data.subcategory}
          onChange={(e) => handleSubcategoryChange(e.target.value)}
          disabled={!data.category}
          className="w-full px-4 py-3 rounded-[10px] text-[14px] outline-none transition-colors focus:border-[#7B2D8B]"
          style={{
            background: data.category ? '#1a1a24' : '#111118',
            border: `1px solid ${errors.subcategory ? '#ef4444' : !data.category ? '#1e1e2e' : data.subcategory ? '#7B2D8B' : '#2a2a3a'}`,
            color: !data.category ? '#3a3a4a' : data.subcategory ? '#ffffff' : '#606070',
            cursor: data.category ? 'pointer' : 'not-allowed',
            opacity: data.category ? 1 : 0.5,
          }}
        >
          <option value="" disabled>
            {data.category ? 'Choisir un type' : 'Choisissez d\'abord une catégorie'}
          </option>
          {subcategories.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        {errors.subcategory && <p className="text-[12px] text-red-500 mt-1">{errors.subcategory}</p>}
        {!data.category && (
          <p className="text-[11px] mt-1" style={{ color: '#606070' }}>
            Sélectionnez d'abord une catégorie ci-dessus.
          </p>
        )}
      </div>

      <div className="relative">
        <label className="block text-[13px] font-medium text-[#c0c0d0] mb-1.5">Adresse de l'établissement</label>
        <input
          value={data.address}
          onChange={(e) => searchAddress(e.target.value)}
          placeholder="12 rue de la République, 34000 Montpellier"
          className="w-full px-4 py-3 rounded-[10px] text-[14px] text-white outline-none transition-colors focus:border-[#7B2D8B]"
          style={inputStyle('address')}
        />
        {suggestions.length > 0 && (
          <div
            className="absolute z-20 top-full left-0 right-0 mt-1 max-h-48 overflow-y-auto rounded-[10px]"
            style={{ background: '#14141e', border: '1px solid #2a2a3a' }}
          >
            {suggestions.map((s: GeoFeature) => (
              <button
                key={s.place_name}
                type="button"
                onClick={() => selectAddress(s)}
                className="w-full text-left px-4 py-2.5 text-[13px] text-[#c0c0d0] transition-colors hover:bg-[#1e1e2e]"
              >
                {s.place_name}
              </button>
            ))}
          </div>
        )}
        {errors.address && <p className="text-[12px] text-red-500 mt-1">{errors.address}</p>}
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="block text-[13px] font-medium text-[#c0c0d0] mb-1.5">Ville</label>
          <input
            value={data.city}
            onChange={(e) => set('city', e.target.value)}
            className="w-full px-4 py-3 rounded-[10px] text-[14px] text-white outline-none transition-colors focus:border-[#7B2D8B]"
            style={inputStyle('city')}
          />
          {errors.city && <p className="text-[12px] text-red-500 mt-1">{errors.city}</p>}
        </div>
        <div>
          <label className="block text-[13px] font-medium text-[#c0c0d0] mb-1.5">Code postal</label>
          <input
            value={data.postal_code}
            onChange={(e) => set('postal_code', e.target.value)}
            pattern="[0-9]{5}"
            className="w-full px-4 py-3 rounded-[10px] text-[14px] text-white outline-none transition-colors focus:border-[#7B2D8B]"
            style={inputStyle('postal_code')}
          />
          {errors.postal_code && <p className="text-[12px] text-red-500 mt-1">{errors.postal_code}</p>}
        </div>
      </div>

      <div>
        <label className="block text-[13px] font-medium text-[#c0c0d0] mb-1.5">Téléphone de l'établissement (optionnel)</label>
        <input
          type="tel"
          value={data.phone}
          onChange={(e) => set('phone', e.target.value)}
          placeholder="04 67 58 22 14"
          className="w-full px-4 py-3 rounded-[10px] text-[14px] text-white outline-none transition-colors focus:border-[#7B2D8B]"
          style={{ background: '#0a0a0f', border: '1px solid #2a2a3a' }}
        />
        <p className="text-[12px] mt-1" style={{ color: '#606070' }}>Différent de votre téléphone personnel si nécessaire.</p>
      </div>

      <div>
        <label className="block text-[13px] font-medium text-[#c0c0d0] mb-1.5">Site web (optionnel)</label>
        <input
          type="url"
          value={data.website}
          onChange={(e) => set('website', e.target.value)}
          placeholder="https://monestablissement.fr"
          className="w-full px-4 py-3 rounded-[10px] text-[14px] text-white outline-none transition-colors focus:border-[#7B2D8B]"
          style={{ background: '#0a0a0f', border: `1px solid ${errors.website ? '#ef4444' : '#2a2a3a'}` }}
        />
        {errors.website && <p className="text-[12px] text-red-500 mt-1">{errors.website}</p>}
      </div>

      <div>
        <label className="block text-[13px] font-medium text-[#c0c0d0] mb-1.5">Décrivez votre établissement (facultatif, modifiable ensuite)</label>
        <textarea
          value={data.description}
          onChange={(e) => { if (e.target.value.length <= 500) set('description', e.target.value); }}
          placeholder="Présentez votre établissement, son ambiance, ce qui le rend unique et inclusif..."
          className="w-full px-4 py-3 rounded-[10px] text-[14px] text-white outline-none transition-colors focus:border-[#7B2D8B] resize-y"
          style={{ ...inputStyle('description'), minHeight: 120 }}
        />
        <div className="flex justify-between mt-1">
          {errors.description ? <p className="text-[12px] text-red-500">{errors.description}</p> : <span />}
          <p className="text-[12px]" style={{ color: '#606070' }}>{data.description.length} / 500</p>
        </div>
      </div>

      <div>
        <label className="block text-[13px] font-medium text-[#c0c0d0] mb-1.5">Bon à savoir (optionnel)</label>
        <p className="text-[12px] mb-2" style={{ color: '#606070' }}>
          Cochez ce que vous proposez : ces informations s'affichent sur votre fiche. Vous pourrez les modifier plus tard.
        </p>
        <BonASavoir valeur={data.amenities} onChange={(v) => onChange({ ...data, amenities: v })} compact sombre />
      </div>

      <div className="flex gap-3 pt-2">
        <button
          onClick={onPrev}
          className="flex-1 py-3.5 rounded-[10px] text-[14px] font-medium text-white transition-colors"
          style={{ border: '1px solid #2a2a3a' }}
        >
          &larr; Précédent
        </button>
        <button
          onClick={() => { if (validate()) onNext(); }}
          className="flex-1 py-3.5 rounded-[10px] text-[15px] font-semibold text-white transition-colors"
          style={{ background: '#7B2D8B' }}
        >
          Continuer &rarr;
        </button>
      </div>
    </div>
  );
}
