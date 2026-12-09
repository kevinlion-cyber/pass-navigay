import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Search, Loader2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { supabase } from '../lib/supabase';
import { geocodeFirst } from '../lib/geocode';
import { useAuth } from '../contexts/AuthContext';
import type { Establishment, CategoryKey } from '../lib/types';
import { DEFAULT_CENTER, PAGE_SIZE } from '../lib/constants';
import CategoryFilters from '../components/explore/CategoryFilters';
import CityFilter, { type CityOption } from '../components/explore/CityFilter';
import EstablishmentCard from '../components/explore/EstablishmentCard';
import LiensLegaux, { PiedDePageOrdinateur } from '../components/layout/LiensLegaux';
import InscriptionGateModal from '../components/ui/InscriptionGateModal';
import { FICHES_GRATUITES, ouvrirFicheGratuite } from '../lib/fichesGratuites';
import { useEcranLarge } from '../lib/useEcranLarge';
import FeaturedEvents from '../components/explore/FeaturedEvents';
// Carte chargée à part (Google Maps + regroupement des repères, ~45 Ko compressés) : la liste
// des lieux s'affiche sans attendre ce morceau (premier chargement plus rapide, surtout sur mobile).
const MapView = lazyAvecRelance(() => import('../components/explore/MapView'));
const carteEnAttente = <div className="w-full h-full rounded-card bg-light-secondary dark:bg-dark-surface animate-pulse" aria-hidden="true" />;
import DisclaimerModal from '../components/ui/DisclaimerModal';
import LoadingSpinner from '../components/ui/LoadingSpinner';
import { lazyAvecRelance } from '../lib/lazyAvecRelance';
import { motifRecherche } from '../lib/recherche';
// Questionnaire Premium : ouvert rarement, chargé seulement quand il s'affiche.
const PremiumQuestionnaireModal = lazyAvecRelance(() => import('../components/ui/PremiumQuestionnaireModal'));
import { trackSearch } from '../lib/analytics';

type Bounds = { north: number; south: number; east: number; west: number };

/** Même règle que côté administration : sert à reconnaître la commune qui donne son nom à la ville. */
const slugify = (s: string) =>
  (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

/** Au-delà, on considère qu'aucune ville couverte n'est « autour » du visiteur. */
const AROUND_ME_KM = 60;

/** La ville suit la carte quand le centre de la carte est à moins de cette distance d'une ville couverte. */
const VILLE_SUIVIE_KM = 15;
/** Au-delà de cette diagonale visible (vue d'une région entière), la ville ne suit plus la carte. */
const VUE_MAX_KM = 120;

/** Distance à vol d'oiseau, en km. */
function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const la1 = (a.lat * Math.PI) / 180;
  const la2 = (b.lat * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export default function Explore() {
  const navigate = useNavigate();
  const { user, profile, refreshProfile } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [questionnaireOpen, setQuestionnaireOpen] = useState(false);
  const [establishments, setEstablishments] = useState<Establishment[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchLoading, setSearchLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<CategoryKey | null>(null);
  const [selectedSubcategories, setSelectedSubcategories] = useState<string[]>([]);
  // On arrive sur la ville la mieux fournie (voir plus bas), pas sur la position
  // du visiteur : ouvrir la carte sur une zone sans aucun lieu ne sert à rien.
  // « Autour de moi » redonne la main à sa position quand il la demande.
  /**
   * Point à montrer, venu d'une fiche événement (« Voir sur la carte », demande de Kévin,
   * 26/11/2026) : /explorer?lat=…&lng=…&repere=Titre. La carte s'ouvre centrée dessus,
   * avec un repère, au lieu de la ville la mieux fournie ; la ville et la liste suivent
   * ensuite la carte comme d'habitude.
   */
  const [pointCible] = useState<{ lat: number; lng: number; titre: string } | null>(() => {
    const lat = Number(searchParams.get('lat'));
    const lng = Number(searchParams.get('lng'));
    if (!searchParams.get('lat') || !searchParams.get('lng')) return null;
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
    return { lat, lng, titre: (searchParams.get('repere') || '').slice(0, 120) };
  });
  const [userLocation, setUserLocation] = useState<{ lat: number; lng: number } | null>(() =>
    pointCible ? { lat: pointCible.lat, lng: pointCible.lng } : DEFAULT_CENTER,
  );
  const [cities, setCities] = useState<CityOption[]>([]);
  const [citySlug, setCitySlug] = useState<string | null>(null);
  /**
   * Demande de cadrage de la carte sur une ville (« slug#numéro »). Séparé de `citySlug` :
   * quand c'est la carte qui change de ville (on a glissé jusqu'à Béziers), il ne faut
   * surtout pas la recadrer, sinon elle sauterait sous le doigt de l'utilisateur.
   */
  const [fitKey, setFitKey] = useState<string | null>(null);
  const fitCountRef = useRef(0);
  // Après un choix explicite (menu, « Autour de moi »), la carte se déplace puis se
  // recadre : pendant ce temps, la ville ne doit pas « suivre » la carte, sinon une
  // position intermédiaire la ramenait sur l'ancienne ville.
  const suiviBloqueJusquaRef = useRef(0);
  const demanderCadrage = (slug: string) => {
    suiviBloqueJusquaRef.current = Date.now() + 3000;
    fitCountRef.current += 1;
    setFitKey(`${slug}#${fitCountRef.current}`);
  };
  const [aroundMe, setAroundMe] = useState(false);
  const [locating, setLocating] = useState(false);
  /** Renseigné quand aucune ville couverte n'est à portée du visiteur. */
  const [aroundInfo, setAroundInfo] = useState<{ km: number; city: CityOption; pos: { lat: number; lng: number } } | null>(null);
  const [bounds, setBounds] = useState<Bounds | null>(null);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(true);
  const [selectedPinId, setSelectedPinId] = useState<string | null>(null);
  /** Le lieu touché sur la carte, montré en tête de liste même s'il n'est pas dans la page chargée. */
  const [lieuEpingle, setLieuEpingle] = useState<Establishment | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [mapFlyTo, setMapFlyTo] = useState<{ lng: number; lat: number } | null>(() =>
    pointCible ? { lat: pointCible.lat, lng: pointCible.lng } : null,
  );
  const pointCibleRef = useRef(pointCible);
  const [emptyText, setEmptyText] = useState('');

  const cardRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const listContainerRef = useRef<HTMLDivElement>(null);
  // Une seule mise en page construite (ordinateur OU téléphone). Avant, les deux
  // l'étaient, l'une cachée par le CSS : deux cartes Google chargées (quota compté
  // double), deux fois les points et la liste (optimisation du 26/11/2026).
  const ordinateur = useEcranLarge();
  const ordinateurRef = useRef(ordinateur);
  ordinateurRef.current = ordinateur;
  const debounceRef = useRef<ReturnType<typeof setTimeout>>();

  useEffect(() => {
    supabase.from('app_settings').select('value').eq('key', 'explore_empty_text').maybeSingle()
      .then(({ data }) => { if (data?.value) setEmptyText(data.value); });
  }, []);

  // Villes couvertes : une ligne par commune dans la vue, qu'on regroupe par
  // ville de rattachement. Une ville ajoutée en administration apparaît ici
  // toute seule. Le centre est la moyenne pondérée de ses communes.
  useEffect(() => {
    supabase.from('public_city_list').select('city_slug,city,n,lat,lng')
      .then(({ data }) => {
        const rows = (data as { city_slug: string; city: string; n: number; lat: number; lng: number }[]) || [];
        const by = new Map<string, { slug: string; name: string; n: number; lat: number; lng: number }>();
        for (const r of rows) {
          const g = by.get(r.city_slug) || { slug: r.city_slug, name: '', n: 0, lat: 0, lng: 0 };
          g.lat += r.lat * r.n;
          g.lng += r.lng * r.n;
          g.n += r.n;
          // Nom affiché : la commune qui porte le nom de la ville, sinon la plus fournie.
          if (!g.name || slugify(r.city) === r.city_slug) g.name = r.city;
          by.set(r.city_slug, g);
        }
        const list = [...by.values()]
          .map((g) => ({ ...g, lat: g.lat / g.n, lng: g.lng / g.n }))
          .sort((a, b) => b.n - a.n);
        setCities(list);
        // Au premier chargement on ouvre sur la ville la mieux fournie.
        setCitySlug((s) => {
          const slug = s ?? list[0]?.slug ?? null;
          // Arrivée depuis un événement : pas de recadrage sur la ville, la carte reste
          // sur le point demandé (la ville suivra la carte toute seule).
          if (!s && slug && !pointCibleRef.current) demanderCadrage(slug);
          return slug;
        });
        if (list[0] && !pointCibleRef.current) setUserLocation({ lat: list[0].lat, lng: list[0].lng });
      });
  }, []);

  const selectCity = (c: CityOption) => {
    setAroundMe(false);
    setAroundInfo(null);
    setCitySlug(c.slug);
    demanderCadrage(c.slug);
    setMapFlyTo({ lat: c.lat, lng: c.lng });
  };

  /**
   * « Autour de moi ».
   *
   * ⛔ Version précédente : on recentrait la carte sur le visiteur et on laissait
   * le cadrage décider. Résultat pour quelqu'un près d'Angers : un écran sur une
   * zone où l'annuaire n'a aucun lieu, sans un mot d'explication.
   * Ici on regarde d'abord si une ville couverte est à portée. Sinon on le DIT,
   * avec la distance, et on propose la ville la plus proche.
   */
  const goAroundMe = () => {
    if (!navigator.geolocation) { toast.error("Votre navigateur ne partage pas votre position."); return; }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const p = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setUserLocation(p);
        setAroundMe(true);
        setLocating(false);
        // La carte va sur le visiteur DANS TOUS LES CAS, même s'il n'y a aucun
        // lieu à côté : il doit voir où il est, pas rester sur la vue d'avant.
        setMapFlyTo(p);

        const nearest = cities
          .map((c) => ({ c, km: distanceKm(p, c) }))
          .sort((a, b) => a.km - b.km)[0];

        if (nearest && nearest.km <= AROUND_ME_KM) {
          // Une ville couverte est à portée : on l'affiche entièrement.
          setCitySlug(nearest.c.slug);
          demanderCadrage(nearest.c.slug);
          setAroundInfo(null);
        } else {
          // Rien à proximité : on l'annonce plutôt que de montrer un écran vide.
          setCitySlug(null);
          setAroundInfo(nearest ? { km: Math.round(nearest.km), city: nearest.c, pos: p } : null);
        }
      },
      () => {
        setLocating(false);
        toast.error("Position indisponible. Autorisez la localisation pour utiliser « Autour de moi ».");
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 },
    );
  };

  useEffect(() => {
    const premiumParam = searchParams.get('premium');
    if (premiumParam === 'success') {
      toast.success('Bienvenue dans Pass Navigay Premium !');
      searchParams.delete('premium');
      setSearchParams(searchParams, { replace: true });
      refreshProfile().then(() => {
        if (!profile?.questionnaire_completed) {
          setQuestionnaireOpen(true);
        }
      });
    } else if (premiumParam === 'cancelled') {
      toast('Paiement annule. Tu peux passer Premium a tout moment depuis ton profil.', { icon: '!' });
      searchParams.delete('premium');
      setSearchParams(searchParams, { replace: true });
    }
    // Volontaire : lu une seule fois, au retour de la page de paiement Stripe.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (search.trim()) {
      setSearchLoading(true);
    }
    clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      setDebouncedSearch(search);
    }, 300);
    return () => clearTimeout(debounceRef.current);
  }, [search]);

  // Analytics : une recherche par terme stabilisé (alimente le top des recherches).
  useEffect(() => { trackSearch(debouncedSearch); }, [debouncedSearch]);

  const fetchEstablishments = useCallback(async (reset = false) => {
    // Aucune ville couverte à portée du visiteur : on vide la liste au lieu de
    // laisser les lieux du cadrage précédent, qui faisaient croire que
    // « Autour de moi » affichait n'importe quoi (Avignon depuis Angers).
    if (aroundInfo) {
      setEstablishments([]);
      setHasMore(false);
      setLoading(false);
      setSearchLoading(false);
      return;
    }

    setLoading(true);
    const currentPage = reset ? 0 : page;

    let query = supabase
      .from('etablissements_publics')
      .select('*')
      .range(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE - 1)
      // Priorité d'affichage : Sponsors → Pros → ordre alphabétique.
      // (Avant : « plus récents d'abord » → un lot fraîchement ajouté d'une seule
      //  catégorie monopolisait les 1res pages, ex. les maisons d'hôtes du 07/08.)
      .order('is_sponsor', { ascending: false })
      .order('is_pro', { ascending: false })
      .order('name', { ascending: true });

    if (selectedCategory) {
      query = query.eq('category', selectedCategory);
    }
    if (selectedSubcategories.length > 0) {
      query = query.in('subcategory', selectedSubcategories);
    }
    if (debouncedSearch.trim()) {
      const m = motifRecherche(debouncedSearch) ?? '"%%"';
      query = query.or(
        `name.ilike.${m},city.ilike.${m},address.ilike.${m},description.ilike.${m}`
      );
    }
    // Une ville choisie prime sur le cadrage de la carte : on veut TOUS ses
    // lieux, pas seulement ceux visibles à l'écran. « Autour de moi » fait
    // l'inverse et laisse la carte décider.
    if (citySlug) {
      query = query.eq('city_slug', citySlug);
    } else if (bounds && !debouncedSearch.trim()) {
      query = query
        .gte('latitude', bounds.south)
        .lte('latitude', bounds.north)
        .gte('longitude', bounds.west)
        .lte('longitude', bounds.east);
    }

    const { data } = await query;

    if (data) {
      // Notes de toute la page en UNE demande (avant : une demande par lieu, soit
      // 21 allers-retours pour 20 lieux).
      const ids = data.map((e) => e.id);
      const { data: avis } = ids.length
        ? await supabase.from('avis_publics').select('establishment_id, rating, safety_rating').in('establishment_id', ids)
        : { data: [] as { establishment_id: string; rating: number; safety_rating: number | null }[] };
      const parLieu = new Map<string, { rating: number; safety_rating: number | null }[]>();
      for (const a of avis || []) {
        const l = parLieu.get(a.establishment_id) || [];
        l.push(a);
        parLieu.set(a.establishment_id, l);
      }
      const withRatings = data.map((est) => {
        const ratings = parLieu.get(est.id) || [];
        const avg = ratings.length > 0
          ? ratings.reduce((sum, r) => sum + r.rating, 0) / ratings.length
          : 0;
        const safety = ratings.filter((r) => r.safety_rating && r.safety_rating > 0);
        const avgSafety = safety.length > 0
          ? safety.reduce((sum, r) => sum + (r.safety_rating || 0), 0) / safety.length
          : 0;
        return { ...est, avg_rating: avg, review_count: ratings.length, avg_safety_rating: avgSafety };
      });

      if (reset) {
        setEstablishments(withRatings);
        setPage(0);
      } else {
        setEstablishments((prev) => [...prev, ...withRatings]);
      }
      setHasMore(data.length === PAGE_SIZE);

      if (debouncedSearch.trim()) {
        // Centrer sur le 1er établissement aux coords valides ; sinon géocoder
        // la recherche (ex. « Paris ») pour afficher la ville même sans résultat.
        const firstValid = withRatings.find(
          (e) => Math.abs(e.latitude) > 0.0001 && Math.abs(e.longitude) > 0.0001
        );
        if (firstValid) {
          setMapFlyTo({ lng: firstValid.longitude, lat: firstValid.latitude });
        } else {
          const c = await geocodeFirst(debouncedSearch.trim());
          if (c) setMapFlyTo({ lng: c[0], lat: c[1] });
        }
      }
    }
    setLoading(false);
    setSearchLoading(false);
  }, [page, selectedCategory, selectedSubcategories, debouncedSearch, bounds, citySlug, aroundInfo]);

  useEffect(() => {
    // Changer de ville, de catégorie ou lancer une recherche, c'est repartir d'une autre
    // intention : le lieu touché sur la carte n'a plus de raison de rester en tête.
    setLieuEpingle(null);
    setSelectedPinId(null);
    fetchEstablishments(true);
    // Volontaire : on recharge quand l'INTENTION change (catégorie, recherche, ville),
    // pas à chaque mouvement de carte (fetchEstablishments dépend du cadrage).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedCategory, selectedSubcategories, debouncedSearch, citySlug, aroundInfo]);

  // Les valeurs courantes, lues au moment où la carte s'arrête de bouger.
  const etatCarteRef = useRef({ cities, citySlug, search: debouncedSearch, aroundInfo });
  etatCarteRef.current = { cities, citySlug, search: debouncedSearch, aroundInfo };

  /**
   * La ville suit la carte (demande de Kévin, 25/11/2026) : en glissant ou en zoomant
   * jusqu'à Béziers, le choix de ville et la liste passent sur Béziers.
   *
   * Règle : la ville couverte la plus proche du CENTRE de la carte, si elle est à moins
   * de VILLE_SUIVIE_KM et que la carte n'est pas dézoomée sur toute une région.
   * Entre deux villes, ou en vue très large, on ne change rien.
   * Calcul fait dans le navigateur : aucun appel en plus à Google ni à Supabase
   * (hormis le chargement normal de la liste de la nouvelle ville).
   */
  const handleBoundsChange = useCallback((newBounds: Bounds) => {
    setBounds(newBounds);
    const { cities: villes, citySlug: actuelle, search: recherche, aroundInfo: horsZone } = etatCarteRef.current;
    if (recherche.trim() || horsZone || villes.length === 0) return;
    if (Date.now() < suiviBloqueJusquaRef.current) return;
    const centre = { lat: (newBounds.north + newBounds.south) / 2, lng: (newBounds.east + newBounds.west) / 2 };
    const largeur = distanceKm(
      { lat: newBounds.south, lng: newBounds.west },
      { lat: newBounds.north, lng: newBounds.east },
    );
    if (largeur > VUE_MAX_KM) return;
    const proche = villes
      .map((c) => ({ c, km: distanceKm(centre, c) }))
      .sort((a, b) => a.km - b.km)[0];
    if (!proche || proche.km > VILLE_SUIVIE_KM || proche.c.slug === actuelle) return;
    setAroundMe(false);
    setCitySlug(proche.c.slug);
  }, []);

  // Le cadrage ne compte que sans ville choisie (« Autour de moi ») : avec une ville,
  // la liste contient tous ses lieux quel que soit le cadrage, la recharger à chaque
  // mouvement de carte ne faisait que refaire la même demande.
  useEffect(() => {
    if (bounds && !debouncedSearch.trim() && !citySlug) {
      fetchEstablishments(true);
    }
    // Volontaire (optimisation du 26/11/2026) : seul le cadrage déclenche ce rechargement,
    // et seulement sans ville ni recherche ; sinon la même liste était redemandée à chaque
    // mouvement de carte.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bounds]);

  const handleCategoryChange = (category: CategoryKey | null) => {
    setSelectedCategory(category);
    setSelectedSubcategories([]);
  };

  const handleSubcategoryToggle = (sub: string) => {
    setSelectedSubcategories((prev) =>
      prev.includes(sub) ? prev.filter((s) => s !== sub) : [...prev, sub]
    );
  };

  const loadMore = () => {
    setPage((p) => p + 1);
    fetchEstablishments();
  };

  /**
   * La fiche du lieu touché sur la carte, amenée sous la carte.
   *
   * La carte pose un point pour TOUS les lieux du cadrage ; la liste n'en charge que les
   * premiers, par pages. Toucher un point au-delà de la première page ne donnait donc rien
   * en dessous : ni fiche, ni défilement.
   *
   * On ne peut pas se contenter d'ajouter le lieu à la liste : sélectionner un point
   * recentre la carte, le nouveau cadrage relance le chargement et l'ajout disparaît
   * aussitôt. Le lieu touché est donc gardé à part et affiché en tête, quoi qu'il arrive
   * à la liste en dessous.
   */
  const carteDuLieu = (id: string) =>
    Array.from(document.querySelectorAll<HTMLElement>(`[data-est-id="${id}"]`))
      // Les deux colonnes (ordinateur et téléphone) sont montées en même temps :
      // on ne garde que celle qui est réellement affichée.
      .find((el) => el.getBoundingClientRect().width > 0) || null;

  const handlePinSelect = useCallback(async (id: string | null) => {
    setSelectedPinId(id);
    if (!id) { setLieuEpingle(null); return; }

    const { data } = await supabase.from('etablissements_publics').select('*').eq('id', id).maybeSingle();
    if (data) setLieuEpingle(data as Establishment);
    // Le temps que la fiche soit posée par React.
    // Sur téléphone (page qui défile en entier), « nearest » amène la fiche sans faire
    // disparaître la carte quand elle est déjà visible juste en dessous.
    setTimeout(() => carteDuLieu(id)?.scrollIntoView({ behavior: 'smooth', block: ordinateurRef.current ? 'start' : 'nearest' }), 150);
  }, []);

  const registerCardRef = useCallback((id: string, el: HTMLDivElement | null) => {
    if (el) {
      cardRefs.current.set(id, el);
    } else {
      cardRefs.current.delete(id);
    }
  }, []);

  /**
   * Ouverture d'une fiche depuis la carte ou la liste. Un visiteur sans compte en ouvre
   * FICHES_GRATUITES librement ; au-delà, l'invitation à créer un compte s'ouvre et la
   * fiche reste fermée (règle décidée par Kévin le 25/11/2026).
   */
  const [gateFiche, setGateFiche] = useState<string | null>(null);
  const ouvrirFiche = useCallback((id: string, path: string) => {
    if (user || ouvrirFicheGratuite(id)) { navigate(path); return; }
    setGateFiche(path);
  }, [user, navigate]);

  const handleCardClick = useCallback((est: Establishment) => {
    setSelectedPinId(est.id);
    setMapFlyTo({ lng: est.longitude, lat: est.latitude });
  }, []);

  // Mobile : pas de survol souris. Au toucher/glissement dans la liste, on met en avant
  // l'établissement sous le doigt → son pin zoome sur la carte (comme le hover sur PC).
  const handleListTouch = useCallback((e: React.TouchEvent) => {
    const t = e.touches[0];
    if (!t) return;
    const el = document.elementFromPoint(t.clientX, t.clientY) as HTMLElement | null;
    const id = el?.closest('[data-est-id]')?.getAttribute('data-est-id');
    if (id) setHoveredId(id);
  }, []);

  const activeSearch = debouncedSearch.trim();

  const establishmentList = (
    <div className="space-y-3" onTouchStart={handleListTouch} onTouchMove={handleListTouch}>
      {activeSearch && !loading && (
        <p className="text-xs text-gray-500 dark:text-gray-400 px-1">
          {establishments.length} résultat{establishments.length !== 1 ? 's' : ''} pour &laquo;&nbsp;{activeSearch}&nbsp;&raquo;
        </p>
      )}

      {(lieuEpingle ? [lieuEpingle, ...establishments.filter((e) => e.id !== lieuEpingle.id)] : establishments).map((est) => (
        <div
          key={est.id}
          data-est-id={est.id}
          ref={(el) => registerCardRef(est.id, el)}
          onClick={() => handleCardClick(est)}
          onMouseEnter={() => setHoveredId(est.id)}
          onMouseLeave={() => setHoveredId(null)}
          className={`rounded-card transition-all duration-300 cursor-pointer ${
            selectedPinId === est.id
              ? 'ring-2 ring-primary ring-offset-2 dark:ring-offset-dark-bg'
              : hoveredId === est.id
                ? 'ring-2 ring-primary/50'
                : ''
          }`}
        >
          <EstablishmentCard establishment={est} onOpen={(path) => ouvrirFiche(est.id, path)} />
        </div>
      ))}

      {loading && (
        <div className="flex justify-center py-8">
          <LoadingSpinner size={32} />
        </div>
      )}

      {/* Rien près du visiteur : on l'explique et on l'emmène ailleurs, plutôt
          que de le laisser devant une carte muette. */}
      {!loading && aroundInfo && establishments.length === 0 && (
        <div className="text-center py-10 px-4 space-y-3">
          <p className="text-gray-900 dark:text-white font-medium">Aucun lieu près de vous pour l'instant.</p>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            La ville couverte la plus proche est <strong>{aroundInfo.city.name}</strong>, à environ {aroundInfo.km} km.
          </p>
          <button onClick={() => { setAroundInfo(null); selectCity(aroundInfo.city); }} className="btn-primary text-sm">
            Voir les {aroundInfo.city.n} lieux de {aroundInfo.city.name}
          </button>
          <p className="text-xs text-gray-400">
            Position utilisée : {aroundInfo.pos.lat.toFixed(3)}, {aroundInfo.pos.lng.toFixed(3)}.
            Sur ordinateur, elle vient du réseau et peut être imprécise.
          </p>
        </div>
      )}

      {!loading && !aroundInfo && establishments.length === 0 && (
        <div className="text-center py-12 px-4 text-gray-500 dark:text-gray-400 space-y-3">
          <p className="whitespace-pre-line">
            {emptyText || 'Aucun établissement ici pour le moment.\nEnregistre-toi pour être la première Safe place du coin.'}
          </p>
          <button onClick={() => navigate('/pros')} className="btn-primary text-sm">
            Référencer mon établissement
          </button>
        </div>
      )}

      {hasMore && !loading && establishments.length > 0 && (
        <button onClick={loadMore} className="btn-secondary w-full">
          Charger plus
        </button>
      )}
    </div>
  );

  return (
    <>
    {/* Sur téléphone, toute la page défile (demande de Kévin, 26/11/2026) : en faisant
        glisser la liste vers le haut, la carte remonte et la liste prend l'écran entier,
        quelle que soit la taille du téléphone. Sur ordinateur, carte et liste restent
        côte à côte, chacune dans sa colonne. */}
    <div
      className={`flex flex-col ${ordinateur ? 'overflow-hidden' : 'overflow-y-auto overscroll-contain'}`}
      // Bas de l'écran : barre d'onglets (4 rem) sur téléphone, pied de page (3 rem) sur ordinateur.
      style={{ height: ordinateur ? 'calc(100dvh - 3.5rem - 3rem)' : 'calc(100dvh - 3.5rem - 4rem)' }}
    >
      <DisclaimerModal />

      <FeaturedEvents />

      <div className="shrink-0 px-4 pt-0.5 pb-1.5 lg:pt-2 lg:pb-2">
        {/* Une seule ligne quand la place le permet (filtres compacts sur téléphone, pour
            remonter la carte et la liste) ; si la recherche devait descendre sous 120 px
            (une sous-catégorie choisie, très petit écran), les filtres passent à la ligne. */}
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <div className="relative flex-1 min-w-[120px]">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            {searchLoading && (
              <Loader2 size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-primary animate-spin" />
            )}
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher un lieu, une ville..."
              enterKeyHint="search"
              className="input-field pl-9 pr-9 text-sm sm:text-xs w-full"
              style={{ height: 36, paddingTop: 6, paddingBottom: 6 }}
            />
          </div>
          <div className="flex items-center justify-end gap-1.5 sm:gap-2 ml-auto">
            <CityFilter
              cities={cities}
              value={citySlug}
              onSelectCity={selectCity}
              onAroundMe={goAroundMe}
              aroundMe={aroundMe}
              locating={locating}
            />
            <CategoryFilters
              selectedCategory={selectedCategory}
              selectedSubcategories={selectedSubcategories}
              onCategoryChange={handleCategoryChange}
              onSubcategoryToggle={handleSubcategoryToggle}
            />
          </div>
        </div>
      </div>

      {ordinateur ? (
      <div className="hidden lg:flex flex-1 min-h-0 gap-0">
        <div className="shrink-0 h-full" style={{ width: '55%' }}>
          <div className="h-full px-2 pb-2">
            <Suspense fallback={carteEnAttente}><MapView
              establishments={establishments}
              userLocation={userLocation}
              onBoundsChange={handleBoundsChange}
              onEstablishmentClick={(id) => ouvrirFiche(id, `/establishment/${id}`)}
              onPinSelect={handlePinSelect}
              flyTo={mapFlyTo}
              repere={pointCible}
              fitToCity={fitKey}
              category={selectedCategory}
              subcategories={selectedSubcategories}
              selectedId={selectedPinId} highlightId={hoveredId}
            /></Suspense>
          </div>
        </div>

        <div
          className="h-full overflow-y-auto px-4 pb-4 space-y-4"
          style={{ width: '45%' }}
          ref={listContainerRef}
        >
          {establishmentList}
        </div>
      </div>
      ) : (
      <div className="lg:hidden flex flex-col shrink-0">
        <div className="shrink-0 overflow-hidden border-b border-light-border dark:border-dark-border" style={{ height: '30dvh' }}>
          <Suspense fallback={carteEnAttente}><MapView
            establishments={establishments}
            userLocation={userLocation}
            onBoundsChange={handleBoundsChange}
            onEstablishmentClick={(id) => ouvrirFiche(id, `/establishment/${id}`)}
            onPinSelect={handlePinSelect}
            flyTo={mapFlyTo}
            repere={pointCible}
            fitToCity={fitKey}
            category={selectedCategory}
            subcategories={selectedSubcategories}
            selectedId={selectedPinId} highlightId={hoveredId}
            hauteurMin={0}
          /></Suspense>
        </div>

        <div className="space-y-4 p-4">
          {establishmentList}
          <LiensLegaux className="pt-2" />
        </div>
      </div>
      )}

      <InscriptionGateModal
        open={gateFiche !== null}
        onClose={() => setGateFiche(null)}
        redirect={gateFiche ?? undefined}
        intro={`Tu as découvert ${FICHES_GRATUITES} lieux. Crée ton compte pour voir toutes les fiches, enregistrer tes favoris et laisser des avis.`}
      />

      {questionnaireOpen && profile?.is_premium && (
        <Suspense fallback={null}>
          <PremiumQuestionnaireModal
            onClose={() => {
              setQuestionnaireOpen(false);
              refreshProfile();
            }}
          />
        </Suspense>
      )}
    </div>
    {/* Ordinateur : pied de page dans la bande laissée libre sous la carte et la liste. */}
    {ordinateur && <PiedDePageOrdinateur />}
    </>
  );
}
