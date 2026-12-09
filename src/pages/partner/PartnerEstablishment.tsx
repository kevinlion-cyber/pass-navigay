import { useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Camera, Store as StoreIcon, Clock, Info } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { translateDbError } from '../../lib/dbErrors';
import { geocodeSuggest, type GeoFeature } from '../../lib/geocode';
import { useCategories } from '../../contexts/CategoriesContext';
import type { CategoryKey, Establishment, OpeningHours } from '../../lib/types';
import RecadrageModal from '../../components/ui/RecadrageModal';
import LoadingSpinner from '../../components/ui/LoadingSpinner';
import EstablishmentGallerySection from './EstablishmentGallerySection';
import BonASavoir from '../../components/ui/BonASavoir';
import { normaliserEquipements } from '../../lib/importFiche';
import { normaliserSiteWeb, normaliserLien } from '../../lib/liens';

// Limites de poids alignées sur le parcours d'inscription (RegisterStep3).
// Pourquoi ici : l'interface annonçait une taille maximale qui n'était jamais
// vérifiée, donc un fichier trop lourd partait quand même et échouait plus tard
// avec un message technique en anglais, sans que le gérant comprenne pourquoi.
const MAX_LOGO_MB = 5;
const MAX_BANNER_MB = 10;

const DAYS_ORDER = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];
const DAYS_LABELS: Record<string, string> = {
  lundi: 'Lundi', mardi: 'Mardi', mercredi: 'Mercredi',
  jeudi: 'Jeudi', vendredi: 'Vendredi', samedi: 'Samedi', dimanche: 'Dimanche',
};

interface PartnerContext {
  establishment: Establishment;
  reload: () => void;
}

export default function PartnerEstablishment() {
  const { establishment, reload } = useOutletContext<PartnerContext>();
  const { categories, categoryKeys } = useCategories();

  const [name, setName] = useState(establishment.name);
  const [address, setAddress] = useState(establishment.address);
  const [city, setCity] = useState(establishment.city);
  const [postalCode, setPostalCode] = useState(establishment.postal_code || '');
  const [latitude, setLatitude] = useState(String(establishment.latitude));
  const [longitude, setLongitude] = useState(String(establishment.longitude));
  const [category, setCategory] = useState<CategoryKey>(establishment.category);
  const [subcategory, setSubcategory] = useState(establishment.subcategory);
  const [phone, setPhone] = useState(establishment.phone);
  const [website, setWebsite] = useState(establishment.website);
  const [description, setDescription] = useState(establishment.description);
  const [reservationUrl, setReservationUrl] = useState(establishment.reservation_url || '');
  const [instagramUrl, setInstagramUrl] = useState(establishment.instagram_url || '');
  const [facebookUrl, setFacebookUrl] = useState(establishment.facebook_url || '');
  const [saving, setSaving] = useState(false);
  const [uploadProgress, setUploadProgress] = useState('');
  const [addressSuggestions, setAddressSuggestions] = useState<GeoFeature[]>([]);

  const [amenities, setAmenities] = useState<string[]>(() => normaliserEquipements(establishment.amenities));
  const initHours = (establishment.opening_hours as OpeningHours) || {};
  const [openingHours, setOpeningHours] = useState<Record<string, { open: string; close: string } | null>>(() => {
    const h: Record<string, { open: string; close: string } | null> = {};
    DAYS_ORDER.forEach((day) => {
      h[day] = initHours[day] ?? null;
    });
    return h;
  });

  const [logoCropSrc, setLogoCropSrc] = useState<string | null>(null);
  const [croppedLogoBlob, setCroppedLogoBlob] = useState<Blob | null>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);

  const [bannerCropSrc, setBannerCropSrc] = useState<string | null>(null);
  const [croppedBannerBlob, setCroppedBannerBlob] = useState<Blob | null>(null);
  const [bannerPreview, setBannerPreview] = useState<string | null>(null);

  const [pendingPhotos, setPendingPhotos] = useState<{ blob: Blob; preview: string }[]>([]);

  const searchAddress = async (query: string) => {
    setAddress(query);
    if (query.length < 3) { setAddressSuggestions([]); return; }
    try {
      const found = await geocodeSuggest(query);
      if (found) setAddressSuggestions(found);
    } catch { /* ignore */ }
  };

  const selectAddress = (feature: GeoFeature) => {
    setAddress(feature.place_name);
    setLongitude(String(feature.center[0]));
    setLatitude(String(feature.center[1]));
    const ctx = feature.context || [];
    const cityCtx = ctx.find((c: { id: string; text: string }) => c.id.startsWith('place'));
    if (cityCtx) setCity(cityCtx.text);
    const pcCtx = ctx.find((c: { id: string; text: string }) => c.id.startsWith('postcode'));
    if (pcCtx) setPostalCode(pcCtx.text);
    setAddressSuggestions([]);
  };

  const handleLogoSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > MAX_LOGO_MB * 1024 * 1024) {
      toast.error(`Ce logo est trop lourd. Taille maximale : ${MAX_LOGO_MB} Mo.`);
      e.target.value = '';
      return;
    }
    setLogoCropSrc(URL.createObjectURL(file));
    e.target.value = '';
  };

  const handleBannerSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > MAX_BANNER_MB * 1024 * 1024) {
      toast.error(`Cette image est trop lourde. Taille maximale : ${MAX_BANNER_MB} Mo.`);
      e.target.value = '';
      return;
    }
    setBannerCropSrc(URL.createObjectURL(file));
    e.target.value = '';
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const site = normaliserSiteWeb(website);
    if (site.erreur) { toast.error(site.erreur); return; }
    const resa = normaliserLien(reservationUrl, 'reservation');
    const insta = normaliserLien(instagramUrl, 'instagram');
    const fb = normaliserLien(facebookUrl, 'facebook');
    const erreurLien = resa.erreur || insta.erreur || fb.erreur;
    if (erreurLien) { toast.error(erreurLien); return; }
    setSaving(true);
    try {
      let logoUrl = establishment.logo_url;
      let bannerUrl = establishment.banner_url;

      if (croppedLogoBlob) {
        setUploadProgress('Envoi du logo...');
        const path = `${establishment.id}/logo_${Date.now()}.jpg`;
        const { data, error } = await supabase.storage.from('establishment-logos').upload(path, croppedLogoBlob, { contentType: 'image/jpeg', upsert: true });
        if (error) throw new Error("L'envoi du logo a échoué. Vérifiez votre connexion et réessayez.");
        logoUrl = supabase.storage.from('establishment-logos').getPublicUrl(data.path).data.publicUrl;
      }

      if (croppedBannerBlob) {
        setUploadProgress('Envoi de la bannière...');
        const path = `${establishment.id}/banner_${Date.now()}.jpg`;
        const { data, error } = await supabase.storage.from('establishment-banners').upload(path, croppedBannerBlob, { contentType: 'image/jpeg', upsert: true });
        if (error) throw new Error("L'envoi de la bannière a échoué. Vérifiez votre connexion et réessayez.");
        bannerUrl = supabase.storage.from('establishment-banners').getPublicUrl(data.path).data.publicUrl;
      }

      if (pendingPhotos.length > 0) {
        // Le client Supabase ne lève pas d'exception : sans lire `error`, un échec
        // passait inaperçu et les photos se retrouvaient numérotées en doublon.
        const { data: existingPhotos, error: countError } = await supabase.from('establishment_photos').select('id').eq('establishment_id', establishment.id);
        if (countError) throw new Error("Impossible de lire votre galerie actuelle. Réessayez dans un instant.");
        const existingCount = existingPhotos?.length || 0;
        for (let i = 0; i < pendingPhotos.length; i++) {
          setUploadProgress(`Envoi de la photo ${i + 1}/${pendingPhotos.length}...`);
          const filename = `${Date.now()}_${i}.jpg`;
          const { data, error } = await supabase.storage.from('establishment-photos').upload(`${establishment.id}/${filename}`, pendingPhotos[i].blob, { contentType: 'image/jpeg' });
          if (error) throw new Error(`L'envoi de la photo ${i + 1} a échoué. Vérifiez votre connexion et réessayez.`);
          const photoUrl = supabase.storage.from('establishment-photos').getPublicUrl(data.path).data.publicUrl;
          const { error: insertError } = await supabase.from('establishment_photos').insert({
            establishment_id: establishment.id,
            url: photoUrl,
            order_index: existingCount + i,
          });
          if (insertError) throw new Error(`La photo ${i + 1} n'a pas pu être ajoutée à votre galerie. Réessayez dans un instant.`);
        }
      }

      setUploadProgress('Sauvegarde des informations...');
      // Ville de rattachement : si le gérant corrige la ville, la fiche doit changer
      // de page de ville. Le trigger en base (migrations/59_establishments_slug_guard.sql)
      // ne recalcule `city_slug` que s'il est VIDE : on le remet donc à NULL pour
      // qu'il refasse le rattachement (y compris les communes rattachées à une ville
      // couverte). Le calcul du slug reste en base, jamais dupliqué côté application.
      const cityChanged = city.trim() !== (establishment.city || '').trim();
      const { error } = await supabase.from('establishments').update({
        name, address, city, postal_code: postalCode,
        latitude: parseFloat(latitude), longitude: parseFloat(longitude),
        category, subcategory, phone, website: site.valeur, description,
        reservation_url: resa.valeur, instagram_url: insta.valeur, facebook_url: fb.valeur,
        logo_url: logoUrl, banner_url: bannerUrl,
        opening_hours: openingHours,
        amenities,
        ...(cityChanged ? { city_slug: null } : {}),
      }).eq('id', establishment.id);
      if (error) throw new Error('Vos modifications n\'ont pas pu être enregistrées. Réessayez dans un instant.');

      toast.success('Modifications enregistrées !');
      setCroppedLogoBlob(null);
      setLogoPreview(null);
      setCroppedBannerBlob(null);
      setBannerPreview(null);
      setPendingPhotos([]);
      setUploadProgress('');
      reload();
    } catch (err) {
      toast.error(translateDbError(err, 'Erreur lors de la sauvegarde'));
    }
    setSaving(false);
    setUploadProgress('');
  };

  // La configuration des catégories est éditable en administration : une catégorie
  // enregistrée sur la fiche peut avoir été renommée ou supprimée depuis. Sans accès
  // optionnel ni repli, la page devenait blanche (même garde que RegisterStep2).
  const subcategories = category ? (categories[category]?.subcategories || []) : [];

  const logoDisplay = logoPreview || establishment.logo_url;
  const bannerDisplay = bannerPreview || establishment.banner_url;

  return (
    <div className="max-w-2xl pb-28 lg:pb-8">
      <div className="flex items-center gap-3 mb-8">
        <h1 className="text-xl font-bold text-gray-900 dark:text-white">Mon établissement</h1>
        {establishment.is_pro ? (
          <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full" style={{ background: 'rgba(123,45,139,0.15)', color: '#7B2D8B' }}>Pro</span>
        ) : (
          <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-gray-700 text-gray-400">Gratuit</span>
        )}
      </div>

      <form onSubmit={handleSave} className="space-y-0">
        {/* SECTION 1: Informations générales */}
        <h2 className="text-base font-bold text-gray-900 dark:text-white mb-4">Informations générales</h2>
        <div className="space-y-4 mb-0">
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-1">Nom de l'établissement</label>
            <input value={name} onChange={e => setName(e.target.value)} required
              className="input-field bg-light-bg dark:bg-dark-bg border-light-border dark:border-dark-border text-gray-900 dark:text-white" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-300 mb-1">Catégorie principale</label>
              <select value={category} onChange={e => { setCategory(e.target.value as CategoryKey); setSubcategory(''); }}
                className="input-field bg-light-bg dark:bg-dark-bg border-light-border dark:border-dark-border text-gray-900 dark:text-white">
                {categoryKeys.map(k => <option key={k} value={k}>{categories[k].label}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-300 mb-1">Type d'établissement</label>
              <select value={subcategory} onChange={e => setSubcategory(e.target.value)} required
                disabled={!category}
                className="input-field bg-light-bg dark:bg-dark-bg border-light-border dark:border-dark-border text-gray-900 dark:text-white disabled:opacity-50">
                <option value="">Choisir</option>
                {subcategories.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-1">Description de votre établissement</label>
            <textarea value={description}
              onChange={e => { if (e.target.value.length <= 500) setDescription(e.target.value); }}
              placeholder="Présentez votre établissement, son ambiance, ce qui le rend unique et inclusif..."
              className="input-field bg-light-bg dark:bg-dark-bg border-light-border dark:border-dark-border text-gray-900 dark:text-white resize-y"
              style={{ minHeight: 140 }} />
            <p className="text-xs text-gray-600 text-right mt-1">{description.length} / 500</p>
          </div>
        </div>

        {/* SECTION 2: Coordonnées */}
        <div className="mt-8 pt-8" style={{ borderTop: '1px solid var(--pn-border)' }}>
          <h2 className="text-base font-bold text-gray-900 dark:text-white mb-4">Coordonnées</h2>
          <div className="space-y-4">
            <div className="relative">
              <label className="block text-sm font-medium text-gray-300 mb-1">Adresse</label>
              <input value={address} onChange={e => searchAddress(e.target.value)} required
                className="input-field bg-light-bg dark:bg-dark-bg border-light-border dark:border-dark-border text-gray-900 dark:text-white" />
              {addressSuggestions.length > 0 && (
                <div className="absolute z-10 top-full left-0 right-0 mt-1 bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border rounded-input max-h-48 overflow-y-auto">
                  {addressSuggestions.map((s: GeoFeature) => (
                    <button key={s.place_name} type="button" onClick={() => selectAddress(s)}
                      className="w-full text-left px-3 py-2 text-sm text-gray-300 hover:bg-gray-200 dark:hover:bg-dark-border/50">
                      {s.place_name}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-300 mb-1">Ville</label>
                <input value={city} onChange={e => setCity(e.target.value)} required
                  className="input-field bg-light-bg dark:bg-dark-bg border-light-border dark:border-dark-border text-gray-900 dark:text-white" />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-300 mb-1">Code postal</label>
                <input value={postalCode} onChange={e => setPostalCode(e.target.value)} required
                  pattern="[0-9]{5}" placeholder="75001"
                  className="input-field bg-light-bg dark:bg-dark-bg border-light-border dark:border-dark-border text-gray-900 dark:text-white" />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-300 mb-1">Téléphone</label>
                <input type="tel" value={phone} onChange={e => setPhone(e.target.value)}
                  placeholder="04 67 58 22 14"
                  className="input-field bg-light-bg dark:bg-dark-bg border-light-border dark:border-dark-border text-gray-900 dark:text-white" />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-300 mb-1">Site web</label>
                <input type="text" inputMode="url" value={website} onChange={e => setWebsite(e.target.value)}
                  placeholder="https://monsite.fr"
                  className="input-field bg-light-bg dark:bg-dark-bg border-light-border dark:border-dark-border text-gray-900 dark:text-white" />
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-300 mb-1">Lien de réservation en ligne</label>
              <input type="text" inputMode="url" value={reservationUrl} onChange={e => setReservationUrl(e.target.value)}
                placeholder="https://… (Planity, TheFork, Sensflow, Calendly…)"
                className="input-field bg-light-bg dark:bg-dark-bg border-light-border dark:border-dark-border text-gray-900 dark:text-white" />
              <p className="text-xs text-gray-500 mt-1">Collez le lien de votre page de réservation : un bouton « Réserver » apparaîtra sur votre fiche.</p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-300 mb-1">Instagram</label>
                <input type="text" inputMode="url" value={instagramUrl} onChange={e => setInstagramUrl(e.target.value)}
                  placeholder="@moncompte ou https://www.instagram.com/…"
                  className="input-field bg-light-bg dark:bg-dark-bg border-light-border dark:border-dark-border text-gray-900 dark:text-white" />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-300 mb-1">Facebook</label>
                <input type="text" inputMode="url" value={facebookUrl} onChange={e => setFacebookUrl(e.target.value)}
                  placeholder="https://www.facebook.com/…"
                  className="input-field bg-light-bg dark:bg-dark-bg border-light-border dark:border-dark-border text-gray-900 dark:text-white" />
              </div>
            </div>
          </div>
        </div>

        {/* SECTION 3: Visuels */}
        <div className="mt-8 pt-8" style={{ borderTop: '1px solid var(--pn-border)' }}>
          <h2 className="text-base font-bold text-gray-900 dark:text-white mb-4">Visuels</h2>
          <div className="space-y-6">
            {/* Logo */}
            <div>
              <p className="text-xs uppercase tracking-wide text-gray-500 mb-0.5">Logo (format carré 1:1)</p>
              <p className="text-[11px] text-gray-600 mb-3">Affiché en vignette dans les listes et sur la carte.</p>
              {logoDisplay ? (
                <div className="flex items-center gap-4">
                  <div className="w-20 h-20 rounded-full overflow-hidden shrink-0 bg-gray-200 dark:bg-dark-border">
                    <img loading="lazy" decoding="async" src={logoDisplay} alt="" className="w-full h-full object-cover" />
                  </div>
                  <label className="text-sm px-4 py-2 rounded-[8px] cursor-pointer transition-colors hover:opacity-80"
                    style={{ background: 'transparent', border: '1px solid var(--pn-border2)', color: '#a0a0b0' }}>
                    Changer
                    <input type="file" accept="image/jpeg,image/png,image/webp" onChange={handleLogoSelect} className="hidden" />
                  </label>
                </div>
              ) : (
                <label className="flex flex-col items-center justify-center gap-2 rounded-[10px] cursor-pointer transition-colors hover:border-[#3a3a4a]"
                  style={{ border: '2px dashed var(--pn-border2)', height: 120 }}>
                  <StoreIcon size={24} className="text-gray-600" />
                  <span className="text-[13px] text-gray-500">Cliquez pour ajouter votre logo</span>
                  <span className="text-[11px] text-gray-600">JPG, PNG, WEBP - Max {MAX_LOGO_MB} Mo</span>
                  <input type="file" accept="image/jpeg,image/png,image/webp" onChange={handleLogoSelect} className="hidden" />
                </label>
              )}
            </div>

            {/* Banner */}
            <div>
              <p className="text-xs uppercase tracking-wide text-gray-500 mb-0.5">Bannière (format 16:9)</p>
              <p className="text-[11px] text-gray-600 mb-3">Image principale affichée en haut de votre fiche établissement.</p>
              {bannerDisplay ? (
                <div>
                  <img loading="lazy" decoding="async" src={bannerDisplay} alt="" className="w-full rounded-[8px] object-cover mb-2" style={{ aspectRatio: '16/9' }} />
                  <label className="text-sm px-4 py-2 rounded-[8px] cursor-pointer transition-colors hover:opacity-80 inline-block"
                    style={{ background: 'transparent', border: '1px solid var(--pn-border2)', color: '#a0a0b0' }}>
                    Changer la bannière
                    <input type="file" accept="image/jpeg,image/png,image/webp" onChange={handleBannerSelect} className="hidden" />
                  </label>
                </div>
              ) : (
                <label className="flex flex-col items-center justify-center gap-2 rounded-[10px] cursor-pointer transition-colors hover:border-[#3a3a4a]"
                  style={{ border: '2px dashed var(--pn-border2)', height: 160 }}>
                  <Camera size={24} className="text-gray-600" />
                  <span className="text-[13px] text-gray-500">Cliquez pour ajouter votre photo principale</span>
                  <span className="text-[11px] text-gray-600">JPG, PNG, WEBP - Max {MAX_BANNER_MB} Mo</span>
                  <input type="file" accept="image/jpeg,image/png,image/webp" onChange={handleBannerSelect} className="hidden" />
                </label>
              )}
            </div>
          </div>
        </div>

        {/* SECTION 4: Opening Hours */}
        <div className="mt-8 pt-8" style={{ borderTop: '1px solid var(--pn-border)' }}>
          <h2 className="text-base font-bold text-gray-900 dark:text-white mb-4 flex items-center gap-2">
            <Clock size={16} className="text-gray-400" />
            Horaires d'ouverture
          </h2>
          <div className="space-y-3">
            {DAYS_ORDER.map((day) => {
              const isOpen = openingHours[day] !== null;
              return (
                <div key={day} className="flex items-center gap-3">
                  <label className="flex items-center gap-2 w-28 shrink-0">
                    <input
                      type="checkbox"
                      checked={isOpen}
                      onChange={(e) => {
                        setOpeningHours((prev) => ({
                          ...prev,
                          [day]: e.target.checked ? { open: '09:00', close: '18:00' } : null,
                        }));
                      }}
                      className="rounded border-light-border dark:border-dark-border bg-light-bg dark:bg-dark-bg text-primary focus:ring-primary"
                    />
                    <span className="text-sm text-gray-300">{DAYS_LABELS[day]}</span>
                  </label>
                  {isOpen && (
                    <div className="flex items-center gap-2">
                      <input
                        type="time"
                        value={openingHours[day]?.open || '09:00'}
                        onChange={(e) => {
                          setOpeningHours((prev) => ({
                            ...prev,
                            [day]: { open: e.target.value, close: prev[day]?.close || '18:00' },
                          }));
                        }}
                        className="input-field bg-light-bg dark:bg-dark-bg border-light-border dark:border-dark-border text-gray-900 dark:text-white text-sm w-28"
                      />
                      <span className="text-gray-500 text-sm">-</span>
                      <input
                        type="time"
                        value={openingHours[day]?.close || '18:00'}
                        onChange={(e) => {
                          setOpeningHours((prev) => ({
                            ...prev,
                            [day]: { open: prev[day]?.open || '09:00', close: e.target.value },
                          }));
                        }}
                        className="input-field bg-light-bg dark:bg-dark-bg border-light-border dark:border-dark-border text-gray-900 dark:text-white text-sm w-28"
                      />
                    </div>
                  )}
                  {!isOpen && (
                    <span className="text-sm text-gray-600">Fermé</span>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Bon à savoir : équipements et services affichés sur la fiche */}
        <div className="mt-8 pt-8" style={{ borderTop: '1px solid var(--pn-border)' }}>
          <h2 className="text-base font-bold text-gray-900 dark:text-white mb-1 flex items-center gap-2">
            <Info size={16} className="text-gray-400" />
            Bon à savoir
          </h2>
          <p className="text-sm text-gray-500 mb-4">Cochez ce que vous proposez, ou ajoutez vos propres infos : elles s'affichent sur votre fiche.</p>
          <BonASavoir valeur={amenities} onChange={setAmenities} />
        </div>

        {/* SECTION 5: Gallery — réservée aux établissements Pro (demande Kevin) */}
        <div className="mt-8 pt-8" style={{ borderTop: '1px solid var(--pn-border)' }}>
          {establishment.is_pro ? (
            <EstablishmentGallerySection
              establishmentId={establishment.id}
              pendingPhotos={pendingPhotos}
              onPendingChange={setPendingPhotos}
            />
          ) : (
            <div>
              <h2 className="text-base font-bold text-gray-900 dark:text-white mb-2 flex items-center gap-2">
                <Camera size={17} style={{ color: '#7B2D8B' }} /> Galerie photo
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full" style={{ background: 'rgba(123,45,139,0.15)', color: '#7B2D8B' }}>Pro</span>
              </h2>
              <div className="rounded-card p-5 text-center space-y-2" style={{ background: 'rgba(123,45,139,0.06)', border: '1px solid rgba(123,45,139,0.25)' }}>
                <p className="text-sm text-gray-700 dark:text-gray-300">La galerie photo est réservée aux établissements <strong>Pro</strong>.</p>
                <p className="text-xs text-gray-500">Passez Pro pour présenter vos photos sur votre fiche et attirer plus de visiteurs.</p>
                <a href="/pros/abonnement" className="inline-block text-xs font-semibold px-4 py-2 rounded-input" style={{ background: '#7B2D8B', color: '#fff' }}>Passer Pro</a>
              </div>
            </div>
          )}
        </div>

        {/* Desktop submit button */}
        <div className="hidden lg:block mt-8">
          <button type="submit" disabled={saving}
            className="w-60 py-3 rounded-[8px] text-sm font-semibold text-white transition-colors hover:opacity-90 disabled:opacity-50 flex items-center justify-center gap-2"
            style={{ background: '#7B2D8B' }}>
            {saving ? <><LoadingSpinner size={16} /> {uploadProgress || 'Sauvegarde...'}</> : 'Enregistrer les modifications'}
          </button>
        </div>
      </form>

      {/* Mobile sticky submit */}
      <div className="lg:hidden fixed bottom-0 left-0 right-0 z-50 px-4 py-4" style={{ background: 'var(--pn-bg2)', borderTop: '1px solid var(--pn-border)' }}>
        <button type="button" onClick={() => {
          const form = document.querySelector('form');
          if (form) form.requestSubmit();
        }} disabled={saving}
          className="w-full py-3 rounded-[8px] text-sm font-semibold text-white transition-colors hover:opacity-90 disabled:opacity-50 flex items-center justify-center gap-2"
          style={{ background: '#7B2D8B' }}>
          {saving ? <><LoadingSpinner size={16} /> {uploadProgress || 'Sauvegarde...'}</> : 'Enregistrer les modifications'}
        </button>
      </div>

      {logoCropSrc && (
        <RecadrageModal
          source={logoCropSrc}
          proportion={1}
          forme="round"
          titre="Recadrer le logo"
          largeurSortie={400}
          hauteurSortie={400}
          onValider={(blob) => {
            setCroppedLogoBlob(blob);
            setLogoPreview(URL.createObjectURL(blob));
            setLogoCropSrc(null);
          }}
          onAnnuler={() => setLogoCropSrc(null)}
        />
      )}

      {bannerCropSrc && (
        <RecadrageModal
          source={bannerCropSrc}
          proportion={16 / 9}
          titre="Recadrer la bannière"
          largeurSortie={1280}
          hauteurSortie={720}
          onValider={(blob) => {
            setCroppedBannerBlob(blob);
            setBannerPreview(URL.createObjectURL(blob));
            setBannerCropSrc(null);
          }}
          onAnnuler={() => setBannerCropSrc(null)}
        />
      )}
    </div>
  );
}
