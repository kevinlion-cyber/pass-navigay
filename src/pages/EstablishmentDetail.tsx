import { useEffect, useRef, useState, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { MapPin, Phone, Globe, Heart, Share2, Calendar, Tag, CreditCard as Edit, ChevronLeft, ChevronRight, X, Clock, Map,
  Sun, Coffee, Leaf, Beer, Wine, Music, Baby, Users, Dog, CalendarCheck, Truck, Instagram, Facebook, ShoppingBag, Utensils, Accessibility, Car, Wallet, Martini, BadgeCheck, Bath, Info, type LucideIcon } from 'lucide-react';
import toast from 'react-hot-toast';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { useCategories } from '../contexts/CategoriesContext';
import type { Establishment, EstablishmentPhoto, Event, Promotion, AvisPublic, CategoryKey, OpeningHours } from '../lib/types';
import { CATEGORIE_ANONYME, TEXTE_AVIS_ANONYMES, TEXTE_AVANT_AVIS_ANONYME } from '../lib/avis';
import StarRating from '../components/ui/StarRating';
import ShieldRating from '../components/ui/ShieldRating';
import LoadingSpinner from '../components/ui/LoadingSpinner';
import { trackEstablishmentView, track } from '../lib/analytics';
import AuthGateModal from '../components/ui/AuthGateModal';
import { lienExterne } from '../lib/liens';

const DAYS_ORDER = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];

const AMENITY_ICONS: Record<string, LucideIcon> = {
  'Terrasse': Sun, 'Petit-déjeuner': Coffee, 'Brunch': Coffee, 'Café': Coffee,
  'Options végé': Leaf, 'Cocktails': Martini, 'Bière': Beer, 'Vin': Wine, 'Musique live': Music,
  'Adapté enfants': Baby, 'Groupes': Users, 'Animaux acceptés': Dog, 'Réservation': CalendarCheck,
  'Livraison': Truck, 'À emporter': ShoppingBag, 'Sur place': Utensils, 'Accessible PMR': Accessibility,
  'Parking': Car, 'CB acceptée': Wallet, 'Toilettes': Bath,
};

/**
 * Adresse affichée sans doublon : les fiches importées de Google contiennent souvent
 * déjà « 34000 Montpellier » dans l'adresse ; on n'ajoute le code postal et la ville
 * que s'ils n'y figurent pas (bug « 34000 Montpellier, 34000 Montpellier », 27/11/2026).
 */
function adresseComplete(adresse: string | null, cp: string | null, ville: string | null): string {
  const a = (adresse || '').trim();
  const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const suite = [cp, ville].filter((x) => x && !norm(a).includes(norm(x))).join(' ');
  return [a, suite].filter(Boolean).join(', ');
}

function OpeningHoursDisplay({ hours }: { hours: OpeningHours }) {
  const today = DAYS_ORDER[new Date().getDay() === 0 ? 6 : new Date().getDay() - 1];
  const hasHours = DAYS_ORDER.some((d) => hours[d] !== undefined);
  if (!hasHours) return null;

  return (
    <div className="space-y-1.5">
      {DAYS_ORDER.map((day) => {
        const slot = hours[day];
        const isToday = day === today;
        return (
          <div
            key={day}
            className={`flex items-center justify-between text-sm px-3 py-1.5 rounded-lg ${
              isToday ? 'bg-primary/5 dark:bg-primary/10 font-medium' : ''
            }`}
          >
            <span className={`capitalize ${isToday ? 'text-primary' : 'text-gray-700 dark:text-gray-300'}`}>
              {day}
            </span>
            <span className={isToday ? 'text-primary' : 'text-gray-500 dark:text-gray-400'}>
              {slot ? `${slot.open} - ${slot.close}` : 'Ferme'}
            </span>
          </div>
        );
      })}
    </div>
  );
}

export default function EstablishmentDetail() {
  // URL propre `/lieu/:slug` (ou ancienne `/establishment/:id`, redirigée vers le slug).
  const { id: idParam, slug } = useParams<{ id?: string; slug?: string }>();
  const id = idParam;
  const navigate = useNavigate();
  const { user, profile } = useAuth();
  const { categories } = useCategories();
  const isPremium = profile?.is_premium === true;
  // Un admin (qui vient de l'espace d'admin) voit la fiche COMPLÈTE, même sans compte payant.

  const [establishment, setEstablishment] = useState<Establishment | null>(null);
  const [photos, setPhotos] = useState<EstablishmentPhoto[]>([]);
  const [events, setEvents] = useState<Event[]>([]);
  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [reviews, setReviews] = useState<AvisPublic[]>([]);
  const [isFavorite, setIsFavorite] = useState(false);
  const [loading, setLoading] = useState(true);
  // Galerie en plein écran : on garde la POSITION de la photo ouverte (et plus seulement
  // son adresse) pour pouvoir passer à la suivante ou à la précédente sans fermer :
  // flèches à l'écran, touches ← → du clavier, glissement du doigt sur téléphone.
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const debutGlisse = useRef<number | null>(null);
  const nbPhotos = photos.length;
  const photoSuivante = useCallback((sens: 1 | -1) => {
    setLightboxIndex((i) => (i === null || nbPhotos === 0 ? i : (i + sens + nbPhotos) % nbPhotos));
  }, [nbPhotos]);
  useEffect(() => {
    if (lightboxIndex === null) return;
    const touche = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') photoSuivante(1);
      else if (e.key === 'ArrowLeft') photoSuivante(-1);
      else if (e.key === 'Escape') setLightboxIndex(null);
    };
    window.addEventListener('keydown', touche);
    return () => window.removeEventListener('keydown', touche);
  }, [lightboxIndex, photoSuivante]);
  const [authGateOpen, setAuthGateOpen] = useState(false);
  const [authGateMessage, setAuthGateMessage] = useState('');

  const [newRating, setNewRating] = useState(0);
  const [newSafetyRating, setNewSafetyRating] = useState(0);
  const [newComment, setNewComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);

  // Analytics : une vue de fiche par identifiant, MAIS on exclut les auto-vues
  // (propriétaire qui regarde sa propre fiche, admin) pour ne pas fausser le
  // compteur « votre page a été vue X fois » côté Pro ni le top des fiches.
  const viewTracked = useRef<string | null>(null);
  useEffect(() => {
    if (!establishment?.id || viewTracked.current === establishment.id) return;
    const isAdminViewer = profile?.is_admin === true;
    const isOwnerViewer = !!user?.id && establishment.owner_id === user.id;
    if (isAdminViewer || isOwnerViewer) return;
    viewTracked.current = establishment.id;
    trackEstablishmentView(establishment.id);
  }, [establishment?.id, establishment?.owner_id, profile?.is_admin, user?.id]);

  // Maillage interne : les autres lieux de la même ville de rattachement (liens
  // crawlables). On filtre sur `city_slug` et non sur l'adresse : une fiche à
  // Lattes proposait sinon les 1 ou 2 lieux de Lattes au lieu de ceux de Montpellier.
  const [related, setRelated] = useState<Establishment[]>([]);
  useEffect(() => {
    if (!establishment?.id) { setRelated([]); return; }
    const q = supabase.from('establishments').select('id,slug,name,category,city,city_slug,banner_url');
    const scoped = establishment.city_slug
      ? q.eq('city_slug', establishment.city_slug)
      : q.eq('city', establishment.city);
    scoped.neq('id', establishment.id).limit(6)
      .then(({ data }) => setRelated((data as Establishment[]) || []));
  }, [establishment?.city, establishment?.city_slug, establishment?.id]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    // 1) Résoudre la fiche par slug (URL propre) ou par id (ancienne URL).
    const estRes = await supabase.from('etablissements_publics').select('*')
      .eq(slug ? 'slug' : 'id', (slug || id)!).maybeSingle();
    let est = estRes.data as Establishment | null;

    // Repli : une fiche sans adresse de page est atteinte par /lieu/<identifiant>.
    // Sans ce repli, elle affichait « Établissement non trouvé » alors qu'elle
    // existe. La base garantit désormais l'adresse (migration 59), ce repli reste
    // le filet pour les liens déjà partagés et pour tout import futur.
    if (!est && slug && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(slug)) {
      const byId = await supabase.from('etablissements_publics').select('*').eq('id', slug).maybeSingle();
      est = byId.data as Establishment | null;
      if (est?.slug) navigate(`/lieu/${est.slug}`, { replace: true });
    }

    if (!est) { setEstablishment(null); setLoading(false); return; }
    const eid = est.id;
    // Ancienne URL /establishment/:id → on redirige vers l'URL propre /lieu/:slug.
    if (!slug && est.slug) navigate(`/lieu/${est.slug}`, { replace: true });

    // 2) Charger le reste à partir de l'id réel.
    const [photosRes, eventsRes, promosRes, reviewsRes] = await Promise.all([
      supabase.from('establishment_photos').select('*').eq('establishment_id', eid).order('order_index'),
      supabase.from('events').select('*').eq('establishment_id', eid).or(`event_date.gte.${new Date().toISOString()},end_date.gte.${new Date().toISOString()}`).order('event_date'),
      supabase.from(isPremium ? 'promotions' : 'public_promotions').select('*').eq('establishment_id', eid).gte('valid_until', new Date().toISOString()),
      // Vue avis_publics (migration 93) : jamais l'identifiant de l'auteur ; avis anonymes sur les fiches Coquin 18+.
      supabase.from('avis_publics').select('*').eq('establishment_id', eid).order('created_at', { ascending: false }),
    ]);

    setEstablishment(est);
    if (photosRes.data) setPhotos(photosRes.data as EstablishmentPhoto[]);
    if (eventsRes.data) setEvents(eventsRes.data as Event[]);
    if (promosRes.data) setPromotions(promosRes.data as Promotion[]);
    if (reviewsRes.data) setReviews(reviewsRes.data as AvisPublic[]);

    if (user) {
      const { data: fav } = await supabase
        .from('favorites')
        .select('id')
        .eq('user_id', user.id)
        .eq('establishment_id', eid)
        .maybeSingle();
      setIsFavorite(!!fav);
    }

    setLoading(false);
  }, [id, isPremium, navigate, slug, user]);

  useEffect(() => {
    if (!id && !slug) return;
    loadAll();
  }, [id, slug, user, isPremium, loadAll]);

  const showAuthGate = (message: string) => {
    setAuthGateMessage(message);
    setAuthGateOpen(true);
  };

  const toggleFavorite = async () => {
    if (!establishment) return;
    if (!user) {
      showAuthGate('Cree ton compte pour sauvegarder tes lieux favoris.');
      return;
    }
    if (isFavorite) {
      await supabase.from('favorites').delete().eq('user_id', user.id).eq('establishment_id', establishment.id);
      setIsFavorite(false);
      toast.success('Retire des favoris');
    } else {
      await supabase.from('favorites').insert({ user_id: user.id, establishment_id: establishment.id });
      setIsFavorite(true);
      toast.success('Ajoute aux favoris');
    }
  };

  const handleShare = async () => {
    const url = window.location.href;
    if (navigator.share) {
      await navigator.share({ title: establishment?.name, url });
    } else {
      await navigator.clipboard.writeText(url);
      toast.success('Lien copie !');
    }
  };

  const openMap = () => {
    if (!establishment) return;
    track('outbound_click', { kind: 'directions' }, establishment.id);
    const url = `https://www.google.com/maps/dir/?api=1&destination=${establishment.latitude},${establishment.longitude}`;
    window.open(url, '_blank');
  };

  const submitReview = async () => {
    if (!establishment) return;
    if (!user) {
      showAuthGate('Crée ton compte pour laisser un avis.');
      return;
    }
    // Avis ouverts à tous les membres (gratuit + Premium) — demande Kevin.
    if (newRating === 0) { toast.error('Choisis une note qualité.'); return; }
    setSubmittingReview(true);

    const { error } = await supabase.from('reviews').upsert({
      user_id: user.id,
      establishment_id: establishment.id,
      rating: newRating,
      safety_rating: newSafetyRating > 0 ? newSafetyRating : null,
      comment: newComment,
    });

    if (error) {
      toast.error(error.message);
    } else {
      toast.success('Avis envoyé !');
      setNewRating(0);
      setNewSafetyRating(0);
      setNewComment('');
      loadAll();
    }
    setSubmittingReview(false);
  };

  if (loading) {
    return (
      <div className="flex justify-center py-20">
        <LoadingSpinner size={40} />
      </div>
    );
  }

  if (!establishment) {
    return (
      <div className="text-center py-20 text-gray-500">
        <p>Établissement non trouvé.</p>
        <button onClick={() => navigate('/explorer')} className="btn-primary mt-4">
          Retour
        </button>
      </div>
    );
  }

  const avgRating = reviews.length > 0
    ? reviews.reduce((s, r) => s + r.rating, 0) / reviews.length
    : 0;
  const safetyReviews = reviews.filter((r) => r.safety_rating && r.safety_rating > 0);
  const avgSafety = safetyReviews.length > 0
    ? safetyReviews.reduce((s, r) => s + (r.safety_rating || 0), 0) / safetyReviews.length
    : 0;
  const categoryLabel = categories[establishment.category as CategoryKey]?.label || establishment.category;
  const avisAnonymes = establishment.category === CATEGORIE_ANONYME;
  const citySlug = (establishment.city || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  const isOwner = user?.id === establishment.owner_id;
  const openingHours = establishment.opening_hours as OpeningHours | null;

  return (
    <div className="max-w-3xl mx-auto pb-8">
      <AuthGateModal open={authGateOpen} onClose={() => setAuthGateOpen(false)} message={authGateMessage} />

      {lightboxIndex !== null && photos[lightboxIndex] && (
        <div
          className="fixed inset-0 z-[100] bg-black/90 flex items-center justify-center p-4"
          onClick={() => setLightboxIndex(null)}
          onTouchStart={(e) => { debutGlisse.current = e.touches[0].clientX; }}
          onTouchEnd={(e) => {
            if (debutGlisse.current === null) return;
            const ecart = e.changedTouches[0].clientX - debutGlisse.current;
            debutGlisse.current = null;
            if (Math.abs(ecart) > 50) photoSuivante(ecart < 0 ? 1 : -1);
          }}
          role="dialog"
          aria-modal="true"
          aria-label="Galerie photo"
        >
          <button onClick={() => setLightboxIndex(null)} aria-label="Fermer" className="absolute top-4 right-4 z-10 p-2 text-white">
            <X size={28} />
          </button>
          {photos.length > 1 && (
            <>
              <button
                onClick={(e) => { e.stopPropagation(); photoSuivante(-1); }}
                aria-label="Photo précédente"
                className="absolute left-2 md:left-6 top-1/2 -translate-y-1/2 z-10 w-11 h-11 rounded-full bg-black/50 hover:bg-black/70 text-white flex items-center justify-center"
              >
                <ChevronLeft size={26} />
              </button>
              <button
                onClick={(e) => { e.stopPropagation(); photoSuivante(1); }}
                aria-label="Photo suivante"
                className="absolute right-2 md:right-6 top-1/2 -translate-y-1/2 z-10 w-11 h-11 rounded-full bg-black/50 hover:bg-black/70 text-white flex items-center justify-center"
              >
                <ChevronRight size={26} />
              </button>
            </>
          )}
          <figure className="flex flex-col items-center max-w-full max-h-full" onClick={(e) => e.stopPropagation()}>
            <img src={photos[lightboxIndex].url} alt={photos[lightboxIndex].caption || ''} className="max-w-full max-h-[85vh] object-contain" />
            <figcaption className="mt-3 text-sm text-white/80 text-center">
              {photos[lightboxIndex].caption ? `${photos[lightboxIndex].caption} · ` : ''}
              {lightboxIndex + 1} / {photos.length}
            </figcaption>
          </figure>
        </div>
      )}

      {/*
        Hero immersif : pour un lieu, la photo EST le héros.

        Le bandeau tenait dans une hauteur fixe sur toute la largeur : ses proportions
        changeaient donc avec l'écran (1,5 sur un téléphone, près de 4 sur un grand
        écran) et `object-cover` recoupait la bannière. Un gérant cadrait en 16/9 dans
        son espace et retrouvait autre chose en ligne (Kévin, 27/10/2026).
        Le bandeau suit maintenant le format du recadrage, la bannière s'affiche
        ENTIÈRE, et quand la place ne tombe pas juste c'est la photo elle-même, floutée,
        qui comble les côtés au lieu de couper dedans.
      */}
      <div
        className="relative w-full overflow-hidden bg-gradient-to-br from-gray-200 to-gray-300 dark:from-dark-border dark:to-dark-bg"
        style={{ aspectRatio: '16 / 9', maxHeight: 420 }}
      >
        {establishment.banner_url ? (
          <>
            <img
              src={establishment.banner_url}
              alt=""
              aria-hidden="true"
              className="absolute inset-0 w-full h-full object-cover scale-110 blur-2xl opacity-70"
            />
            <img src={establishment.banner_url} alt="" className="relative w-full h-full object-contain" />
          </>
        ) : (
          <div className="w-full h-full flex items-center justify-center">
            <MapPin size={44} className="text-gray-300 dark:text-gray-600" />
          </div>
        )}
        <div className="absolute inset-0" style={{ background: 'linear-gradient(to top, rgba(12,9,16,0.85) 0%, rgba(12,9,16,0.35) 40%, rgba(12,9,16,0) 65%)' }} />

        <button onClick={() => navigate(-1)} aria-label="Retour" className="absolute top-3 left-3 w-9 h-9 rounded-full flex items-center justify-center bg-black/35 backdrop-blur-sm text-white hover:bg-black/55 transition-colors">
          <ChevronLeft size={20} />
        </button>

        <div className="absolute top-3 right-3 flex items-center gap-2">
          {isOwner && (
            <button onClick={() => navigate(`/establishment/${establishment.id}/edit`)} aria-label="Modifier" className="w-9 h-9 rounded-full flex items-center justify-center bg-black/35 backdrop-blur-sm text-white hover:bg-black/55 transition-colors">
              <Edit size={17} />
            </button>
          )}
          <button onClick={toggleFavorite} aria-label="Favoris" className="w-9 h-9 rounded-full flex items-center justify-center bg-black/35 backdrop-blur-sm text-white hover:bg-black/55 transition-colors">
            <Heart size={17} className={isFavorite ? 'fill-alert text-alert' : ''} />
          </button>
          <button onClick={handleShare} aria-label="Partager" className="w-9 h-9 rounded-full flex items-center justify-center bg-black/35 backdrop-blur-sm text-white hover:bg-black/55 transition-colors">
            <Share2 size={17} />
          </button>
        </div>

        <div className="absolute inset-x-0 bottom-0 p-4 md:p-6">
          <div className="flex items-end gap-3">
            <div className="w-14 h-14 rounded-2xl bg-white/95 dark:bg-dark-surface shadow-lg flex items-center justify-center shrink-0 overflow-hidden ring-1 ring-white/25">
              {establishment.logo_url ? (
                <img src={establishment.logo_url} alt="" className="w-full h-full object-cover" />
              ) : (
                <span className="text-primary text-2xl font-bold">{establishment.name.charAt(0)}</span>
              )}
            </div>
            <div className="min-w-0 pb-0.5">
              {establishment.is_pro && <span className="badge mb-1 inline-block bg-primary text-white">PARTENAIRE OFFICIEL</span>}
              <h1 className="text-2xl md:text-3xl font-bold text-white leading-tight" style={{ textShadow: '0 2px 14px rgba(0,0,0,0.55)' }}>{establishment.name}</h1>
              <p className="text-sm text-white/85 mt-0.5">
                {categoryLabel} &middot; {establishment.subcategory}
                {typeof establishment.price_level === 'number' && establishment.price_level > 0 && (
                  <span className="ml-1.5 font-semibold">{'€'.repeat(establishment.price_level)}</span>
                )}
              </p>
            </div>
          </div>
        </div>
      </div>

      <div className="p-4 space-y-6">
        {/* Visiteur sans compte (souvent arrivé depuis Google) : la fiche reste entière
            pour le référencement, avec une invitation discrète à rejoindre la communauté. */}
        {!user && (
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 rounded-card px-4 py-3 bg-primary/10 border border-primary/30">
            <p className="flex-1 text-sm text-gray-700 dark:text-gray-200">
              Rejoins la communauté Pass Navigay : enregistre tes lieux favoris, laisse des avis et découvre les bons plans inclusifs près de chez toi.
            </p>
            <button
              onClick={() => navigate(`/inscription?redirect=${encodeURIComponent(window.location.pathname)}`)}
              className="btn-primary text-sm shrink-0"
            >
              Créer mon compte
            </button>
          </div>
        )}

        {/* Charte Safe Place signée (migration 82) : engagement volontaire, pas un label. */}
        {establishment.charte_signee_le && (
          <a
            href="/legal/charte"
            target="_blank"
            rel="noopener"
            className="inline-flex items-center gap-1.5 rounded-pill px-3 py-1 text-xs font-semibold text-[#1a7a3a] dark:text-[#4ade80]"
            style={{ background: 'rgba(26,122,58,0.12)', border: '1px solid rgba(26,122,58,0.35)' }}
            title="L'établissement a signé la Charte Safe Place PassNavigay. Engagement volontaire, pas un label officiel."
          >
            <BadgeCheck size={14} /> Engagé par la charte Safe Place
          </a>
        )}

        {(avgRating > 0 || avgSafety > 0) && (
          <div className="flex items-center gap-4">
            {avgRating > 0 && (
              <div className="flex items-center gap-1.5">
                <StarRating rating={Math.round(avgRating)} size={16} />
                <span className="text-xs text-gray-500">({reviews.length} avis)</span>
              </div>
            )}
            {avgSafety > 0 && (
              <div className="flex items-center gap-1.5">
                <ShieldRating rating={Math.round(avgSafety)} size={16} />
                <span className="text-xs text-gray-500">({safetyReviews.length})</span>
              </div>
            )}
          </div>
        )}

        <div className="flex items-center gap-3">
          <div className="flex items-start gap-2 text-sm text-gray-600 dark:text-gray-400 flex-1">
            <MapPin size={16} className="shrink-0 mt-0.5" />
            <span>{adresseComplete(establishment.address, establishment.postal_code, establishment.city)}</span>
          </div>
          <button
            onClick={openMap}
            className="shrink-0 flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-primary bg-primary/10 rounded-lg hover:bg-primary/20 transition-colors"
          >
            <Map size={14} />
            Itinéraire
          </button>
        </div>

        {/* Fiche entièrement visible par tout le monde (décision Kevin, juillet 2026) :
            la description, les contacts et les photos ne sont plus réservés aux Pro —
            c'est ce qui fait exister la fiche pour les visiteurs ET pour Google.
            L'avantage Pro reste : gérer SA galerie + priorité d'affichage dans l'annuaire. */}
        {establishment.description && (
          <div className="space-y-3">
            {establishment.description.split(/\n{2,}|\n/).map((para) => para.trim()).filter(Boolean).map((para, i) => (
              <p key={i} className="text-sm text-gray-700 dark:text-gray-300 leading-relaxed">{para}</p>
            ))}
          </div>
        )}

        {(establishment.phone || lienExterne(establishment.website) || lienExterne(establishment.instagram_url) || lienExterne(establishment.facebook_url)) && (
          <div className="flex flex-wrap gap-4 text-sm">
            {establishment.phone && (
              <a href={`tel:${establishment.phone}`} onClick={() => track('outbound_click', { kind: 'phone' }, establishment.id)} className="flex items-center gap-2 text-primary hover:underline">
                <Phone size={14} /> {establishment.phone}
              </a>
            )}
            {lienExterne(establishment.website) && (
              <a href={lienExterne(establishment.website)} target="_blank" rel="noopener noreferrer" onClick={() => track('outbound_click', { kind: 'website' }, establishment.id)} className="flex items-center gap-2 text-primary hover:underline">
                <Globe size={14} /> Site web
              </a>
            )}
            {lienExterne(establishment.instagram_url) && (
              <a href={lienExterne(establishment.instagram_url)} target="_blank" rel="noopener noreferrer" onClick={() => track('outbound_click', { kind: 'instagram' }, establishment.id)} className="flex items-center gap-2 text-primary hover:underline">
                <Instagram size={14} /> Instagram
              </a>
            )}
            {lienExterne(establishment.facebook_url) && (
              <a href={lienExterne(establishment.facebook_url)} target="_blank" rel="noopener noreferrer" onClick={() => track('outbound_click', { kind: 'facebook' }, establishment.id)} className="flex items-center gap-2 text-primary hover:underline">
                <Facebook size={14} /> Facebook
              </a>
            )}
          </div>
        )}

        {/* Bouton « Réserver » : lien de réservation collé par le gérant (migration 96).
            Placé sous les liens téléphone / site / réseaux (demande de Kévin, 09/12/2026). */}
        {lienExterne(establishment.reservation_url) && (
          <a
            href={lienExterne(establishment.reservation_url)}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => track('outbound_click', { kind: 'reservation' }, establishment.id)}
            className="btn-primary w-full sm:w-auto justify-center inline-flex items-center gap-2"
          >
            <CalendarCheck size={18} /> Réserver
          </a>
        )}

        {establishment.amenities && establishment.amenities.length > 0 && (
          <div>
            <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-3">Bon à savoir</h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {establishment.amenities.map((a) => {
                // Info personnalisée du gérant : icône « i » (09/12/2026).
                const Icon = AMENITY_ICONS[a] || Info;
                return (
                  <div key={a} className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300 bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border rounded-input px-3 py-2">
                    <Icon size={16} className="text-primary shrink-0" />
                    <span className="truncate">{a}</span>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {photos.length > 0 && (
          <div>
            <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-3">Galerie</h2>
            <div className="grid grid-cols-3 gap-2">
              {photos.map((photo, i) => (
                <img loading="lazy" decoding="async"
                  key={photo.id}
                  src={photo.url}
                  alt={photo.caption}
                  onClick={() => setLightboxIndex(i)}
                  className="w-full h-24 md:h-32 object-cover rounded-input cursor-pointer hover:opacity-80 transition-opacity"
                />
              ))}
            </div>
          </div>
        )}

        {events.length > 0 && (
          <div>
            <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-3">Événements à venir</h2>
            <div className="space-y-3">
              {events.map((event) => (
                <div
                  key={event.id}
                  onClick={() => navigate(`/agenda/${event.id}`)}
                  className="card p-4 flex gap-3 cursor-pointer hover:ring-1 hover:ring-primary/30 transition-shadow"
                >
                  <div className="w-10 h-10 rounded-input bg-primary/10 flex items-center justify-center shrink-0">
                    <Calendar size={18} className="text-primary" />
                  </div>
                  <div className="flex-1">
                    <h3 className="font-medium text-gray-900 dark:text-white">{event.title}</h3>
                    <p className="text-xs text-gray-500 dark:text-gray-400">
                      {new Date(event.event_date).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}
                    </p>
                    {event.description && (
                      <p className="text-sm text-gray-600 dark:text-gray-400 mt-1 line-clamp-2">{event.description}</p>
                    )}
                    {event.is_free ? (
                      <span className="badge-free mt-2">Gratuit</span>
                    ) : (
                      <span className="text-sm text-gray-500 mt-2 block">{event.price} EUR</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {promotions.length > 0 && (
          <div>
            <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-3">Promotions</h2>
            <div className="space-y-3">
              {promotions.map((promo) => (
                <div
                  key={promo.id}
                  onClick={() => navigate(`/promotions/${promo.id}`)}
                  className="card p-4 flex gap-3 cursor-pointer hover:ring-1 hover:ring-success/30 transition-shadow"
                >
                  <div className="w-10 h-10 rounded-input bg-success/10 flex items-center justify-center shrink-0">
                    <Tag size={18} className="text-success" />
                  </div>
                  <div>
                    <h3 className="font-medium text-gray-900 dark:text-white">{promo.title}</h3>
                    {promo.description && (
                      <p className="text-sm text-gray-600 dark:text-gray-400 mt-1 line-clamp-2">{promo.description}</p>
                    )}
                    <p className="text-xs text-gray-500 mt-1">
                      Jusqu'au {new Date(promo.valid_until).toLocaleDateString('fr-FR')}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {openingHours && Object.keys(openingHours).length > 0 && (
          <div>
            <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-3 flex items-center gap-2">
              <Clock size={18} className="text-primary" />
              Horaires d'ouverture
            </h2>
            <div className="card p-4">
              <OpeningHoursDisplay hours={openingHours} />
            </div>
          </div>
        )}

        {related.length > 0 && (
          <div>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-lg font-semibold text-gray-900 dark:text-white">À proximité à {establishment.city}</h2>
              {citySlug && <a href={`/annuaire/${citySlug}`} className="text-sm text-primary hover:underline">Voir tout</a>}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {related.map((r) => (
                <a key={r.id} href={`/lieu/${r.slug || r.id}`} className="card overflow-hidden hover:border-primary transition-colors">
                  <div className="h-20 bg-gray-200 dark:bg-dark-border bg-center bg-cover" style={r.banner_url ? { backgroundImage: `url(${r.banner_url})` } : undefined} />
                  <div className="p-2">
                    <p className="text-sm font-medium text-gray-900 dark:text-white truncate">{r.name}</p>
                    <p className="text-xs text-gray-500 truncate">{categories[r.category as CategoryKey]?.label || r.category}</p>
                  </div>
                </a>
              ))}
            </div>
          </div>
        )}

        {!establishment.owner_id && (
          <button
            onClick={() => navigate(`/revendiquer/${establishment.id}`)}
            className="w-full flex items-center justify-center gap-2 text-sm text-gray-500 hover:text-primary border border-dashed border-light-border dark:border-dark-border rounded-card py-3 transition-colors"
          >
            <BadgeCheck size={15} /> C'est votre établissement ? Revendiquez-le
          </button>
        )}

        <div>
          <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-3">Avis ({reviews.length})</h2>

          {!user ? (
            <div className="card p-4 mb-4 text-center space-y-2">
              <p className="text-sm text-gray-600 dark:text-gray-300">Crée ton compte pour laisser un avis.</p>
              <button onClick={() => showAuthGate('Crée ton compte pour laisser un avis.')} className="btn-primary text-sm">
                Creer un compte
              </button>
            </div>
          ) : (
            <div className="card p-4 space-y-4 mb-4">
              {avisAnonymes && (
                <p className="text-xs leading-relaxed rounded-lg p-3 bg-primary/5 text-gray-600 dark:text-gray-300 border border-primary/20">
                  {TEXTE_AVANT_AVIS_ANONYME}
                </p>
              )}
              <div className="space-y-3">
                <div>
                  <p className="text-xs font-medium text-gray-500 dark:text-gray-400 mb-1.5">Qualité</p>
                  <StarRating rating={newRating} interactive onChange={(r) => setNewRating(r)} />
                </div>
                <div>
                  <p className="text-xs font-medium text-gray-500 dark:text-gray-400 mb-1.5">Safe place (optionnel)</p>
                  <ShieldRating rating={newSafetyRating} interactive onChange={(r) => setNewSafetyRating(r)} />
                </div>
              </div>
              <textarea
                value={newComment}
                onChange={(e) => setNewComment(e.target.value)}
                placeholder="Ton avis..."
                rows={3}
                className="input-field resize-none"
              />
              <button onClick={submitReview} disabled={submittingReview} className="btn-primary text-sm flex items-center gap-2">
                {submittingReview && <LoadingSpinner size={16} />}
                Envoyer
              </button>
            </div>
          )}

          <div className="space-y-3">
            {avisAnonymes && reviews.length > 0 && (
              <p className="text-xs leading-relaxed text-gray-500 dark:text-gray-400">{TEXTE_AVIS_ANONYMES}</p>
            )}
            {!user && !avisAnonymes && reviews.length > 0 && (
              <p className="text-xs text-gray-500 dark:text-gray-400">
                Les membres sont visibles une fois connecté·e.{' '}
                <button
                  type="button"
                  onClick={() => showAuthGate('Crée ton compte pour découvrir les membres de la communauté.')}
                  className="text-primary font-medium hover:underline"
                >
                  Crée ton compte
                </button>
              </p>
            )}
            {reviews.map((review) => {
              const u = review.auteur_pseudo ? { username: review.auteur_pseudo, avatar_url: review.auteur_avatar } : undefined;
              return (
                <div key={review.id} className="card p-4">
                  <div className="flex items-center gap-3 mb-2">
                    <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center text-xs font-medium text-primary overflow-hidden">
                      {!user || review.anonyme ? (
                        <Users size={14} />
                      ) : u?.avatar_url ? (
                        <img loading="lazy" decoding="async" src={u.avatar_url} alt="" className="w-full h-full object-cover" />
                      ) : (
                        u?.username?.charAt(0).toUpperCase() || '?'
                      )}
                    </div>
                    <div className="flex-1">
                      <span className="text-sm font-medium text-gray-900 dark:text-white">
                        {review.anonyme ? (
                          review.est_moi ? 'Ton avis (publié anonymement)' : 'Avis anonyme'
                        ) : !user ? (
                          <button
                            type="button"
                            onClick={() => showAuthGate('Crée ton compte pour découvrir les membres de la communauté.')}
                            className="hover:text-primary transition-colors"
                          >
                            Membre Pass Navigay
                          </button>
                        ) : (u?.username || 'Membre Pass Navigay')}
                      </span>
                      <div className="flex items-center gap-3 mt-0.5">
                        <StarRating rating={review.rating} size={12} />
                        {review.safety_rating && review.safety_rating > 0 && (
                          <ShieldRating rating={review.safety_rating} size={12} />
                        )}
                      </div>
                    </div>
                    <span className="text-xs text-gray-400 ml-auto">
                      {new Date(review.created_at).toLocaleDateString('fr-FR')}
                    </span>
                  </div>
                  {review.comment && (
                    <p className="text-sm text-gray-600 dark:text-gray-400">{review.comment}</p>
                  )}
                  {review.reply && (
                    <div className="mt-3 ml-4 pl-3 border-l-2 border-primary/40">
                      <p className="text-xs font-semibold text-primary mb-0.5">Réponse de {establishment.name}</p>
                      <p className="text-sm text-gray-600 dark:text-gray-400">{review.reply}</p>
                    </div>
                  )}
                </div>
              );
            })}

            {reviews.length === 0 && (
              <p className="text-sm text-gray-500 dark:text-gray-400 text-center py-4">
                Aucun avis pour le moment.
              </p>
            )}
          </div>
        </div>

        <button onClick={() => navigate(-1)} className="btn-ghost flex items-center gap-2">
          <ChevronLeft size={16} />
          Retour
        </button>
      </div>
    </div>
  );
}
