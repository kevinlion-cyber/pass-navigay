import { useEffect, useState, useRef } from 'react';
import { Outlet, NavLink, useNavigate, useLocation } from 'react-router-dom';
import {
  Menu, LogOut, BarChart3, Store, CalendarDays, Tag,
  CreditCard, User, MessageSquare, Sun, Moon, ExternalLink,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { supabase } from '../../lib/supabase';
import { useTheme } from '../../contexts/ThemeContext';
import type { Establishment } from '../../lib/types';
import LoadingSpinner from '../ui/LoadingSpinner';

interface NavBadges {
  events: number;
  promos: number;
  photos: number;
}

const NAV_ITEMS = [
  { to: '/pros/tableau-de-bord', label: 'Dashboard', icon: BarChart3, group: 'main' },
  { to: '/pros/mon-etablissement', label: 'Mon établissement', icon: Store, group: 'main' },
  { to: '/pros/evenements', label: 'Événements', icon: CalendarDays, group: 'main' },
  { to: '/pros/promotions', label: 'Promotions', icon: Tag, group: 'main' },
  { to: '/pros/avis', label: 'Avis', icon: MessageSquare, group: 'main' },
  { to: '/pros/abonnement', label: 'Abonnement', icon: CreditCard, group: 'sub' },
];

export default function PartnerLayout() {
  const navigate = useNavigate();
  const location = useLocation();
  const { theme, toggleTheme } = useTheme();
  const [loading, setLoading] = useState(true);
  // Un gérant peut posséder PLUSIEURS établissements (deux bars, par exemple).
  // Avant, on lisait avec `maybeSingle()` : au-delà d'un établissement, la requête
  // renvoyait une erreur, donc « aucun établissement », donc renvoi à l'accueil en
  // boucle et sans un mot. On charge la liste et on propose de choisir.
  const [establishments, setEstablishments] = useState<Establishment[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const establishment = establishments.find((e) => e.id === activeId) || establishments[0] || null;
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [avatarOpen, setAvatarOpen] = useState(false);
  const [badges, setBadges] = useState<NavBadges>({ events: 0, promos: 0, photos: 0 });
  const avatarRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const check = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        navigate('/pros/connexion', { replace: true });
        return;
      }

      const { data, error } = await supabase
        .from('etablissements_publics')
        .select('*')
        .eq('owner_id', session.user.id)
        .order('created_at', { ascending: true });

      // Une panne de réseau ne doit pas être confondue avec « pas d'établissement » :
      // avant, toute erreur renvoyait le gérant sur la page d'accueil commerciale.
      if (error) {
        toast.error('Impossible de charger votre établissement. Vérifiez votre connexion.');
        setLoading(false);
        return;
      }

      const list = (data as Establishment[]) || [];
      if (list.length === 0) {
        navigate('/pros/inscription', { replace: true });
        return;
      }
      setEstablishments(list);
      setActiveId(list[0].id);
      setOwnerId(session.user.id);
      setLoading(false);
    };
    check();
    // Volontaire : vérification faite une fois à l'arrivée dans l'espace pro. « navigate »
    // change à chaque page : l'ajouter relancerait la vérification et remettrait le premier
    // établissement à chaque clic dans le menu.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ⚠️ Le navigateur PARTAGE la session entre tous les onglets d'un même site.
  // Se connecter avec un autre compte ailleurs (l'administration, un compte membre)
  // remplace donc silencieusement la session de cet onglet : l'espace partenaire
  // reste affiché, mais tout enregistrement est refusé par la base, avec un message
  // incompréhensible. On surveille le compte actif et on le dit franchement.
  const [ownerId, setOwnerId] = useState<string | null>(null);
  const [sessionMismatch, setSessionMismatch] = useState<null | 'autre-compte' | 'deconnecte'>(null);

  useEffect(() => {
    if (!ownerId) return;
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!session) { setSessionMismatch('deconnecte'); return; }
      setSessionMismatch(session.user.id === ownerId ? null : 'autre-compte');
    });
    return () => sub.subscription.unsubscribe();
  }, [ownerId]);

  useEffect(() => {
    if (!establishment) return;
    const loadBadges = async () => {
      const now = new Date().toISOString();
      const [evRes, prRes, phRes] = await Promise.all([
        supabase.from('events').select('*', { count: 'exact', head: true })
          .eq('establishment_id', establishment.id).gte('event_date', now),
        supabase.from('promotions').select('*', { count: 'exact', head: true })
          .eq('establishment_id', establishment.id).gte('valid_until', now),
        supabase.from('establishment_photos').select('*', { count: 'exact', head: true })
          .eq('establishment_id', establishment.id),
      ]);
      setBadges({
        events: evRes.count ?? 0,
        promos: prRes.count ?? 0,
        photos: phRes.count ?? 0,
      });
    };
    loadBadges();
  }, [establishment, location.pathname]);

  useEffect(() => {
    setSidebarOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (avatarRef.current && !avatarRef.current.contains(e.target as Node)) {
        setAvatarOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const handleLogout = async () => {
    await supabase.auth.signOut();
    navigate('/pros');
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-light-bg dark:bg-dark-bg flex items-center justify-center">
        <LoadingSpinner size={32} />
      </div>
    );
  }

  // Le compte actif n'est plus celui du gérant : on arrête tout de suite, avant
  // qu'il ne remplisse un formulaire que la base refusera.
  if (sessionMismatch) {
    return (
      <div className="min-h-screen bg-light-bg dark:bg-dark-bg flex flex-col items-center justify-center gap-4 p-6 text-center">
        <div className="w-14 h-14 rounded-full flex items-center justify-center" style={{ background: 'rgba(192,57,43,0.12)' }}>
          <LogOut size={26} style={{ color: '#c0392b' }} />
        </div>
        <div className="space-y-1 max-w-md">
          <p className="text-base font-semibold text-gray-900 dark:text-white">
            {sessionMismatch === 'deconnecte'
              ? 'Vous avez été déconnecté'
              : 'Vous êtes maintenant connecté avec un autre compte'}
          </p>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            {sessionMismatch === 'deconnecte'
              ? 'Reconnectez-vous à votre espace partenaire pour continuer.'
              : "Ce compte n'est pas le propriétaire de cet établissement, vos modifications seraient refusées. Cela arrive en se connectant avec un autre compte dans un autre onglet : le navigateur ne garde qu'une seule session à la fois."}
          </p>
        </div>
        <button onClick={() => navigate('/pros')} className="btn-primary py-2.5 px-5 text-sm">
          Me reconnecter à mon espace partenaire
        </button>
      </div>
    );
  }

  // Un établissement peut ne plus exister (supprimé côté administration pendant
  // la session) : on renvoie sur l'accueil plutôt que de planter la page.
  if (!establishment) {
    return (
      <div className="min-h-screen bg-light-bg dark:bg-dark-bg flex flex-col items-center justify-center gap-4 p-6 text-center">
        <p className="text-sm text-gray-500 dark:text-gray-400">
          Nous n'avons pas retrouvé votre établissement.
        </p>
        <button onClick={() => navigate('/pros')} className="btn-primary py-2.5 px-5 text-sm">
          Retour à l'accueil
        </button>
      </div>
    );
  }

  const est = establishment;
  // Un double espace dans le nom produisait « undefined » dans les initiales.
  const initials = est.name.split(/\s+/).filter(Boolean).map(w => w[0]).join('').slice(0, 2).toUpperCase();

  const getBadge = (to: string): { value: string; color: string } | null => {
    if (to === '/pros/evenements' && badges.events > 0) {
      return { value: badges.events > 9 ? '9+' : String(badges.events), color: '#7B2D8B' };
    }
    if (to === '/pros/promotions' && badges.promos > 0) {
      return { value: badges.promos > 9 ? '9+' : String(badges.promos), color: '#7B2D8B' };
    }
    return null;
  };

  const mainItems = NAV_ITEMS.filter(i => i.group === 'main');
  const subItems = NAV_ITEMS.filter(i => i.group === 'sub');

  return (
    <div className="min-h-screen partner-scope" style={{ background: 'var(--pn-bg)' }}>
      {/* Header */}
      <header className="fixed top-0 left-0 right-0 z-[100] h-14 flex items-center justify-between px-4"
        style={{ background: 'var(--pn-bg2)', borderBottom: '1px solid var(--pn-border)' }}>
        <div className="flex items-center gap-3">
          <button onClick={() => setSidebarOpen(true)}
            className="lg:hidden text-gray-400 hover:text-gray-900 dark:text-white transition-colors">
            <Menu size={24} />
          </button>
          <span className="text-[15px] font-semibold">
            <span className="text-gray-900 dark:text-white">Pass</span>
            <span style={{ color: '#7B2D8B' }}> Navigay</span>
            <span style={{ color: '#606070' }}> · Espace Partenaire</span>
          </span>
        </div>
        <div className="flex items-center gap-3" ref={avatarRef}>
          {/* Le gérant doit pouvoir aller voir le résultat de ce qu'il publie :
              sans ce lien, il n'avait aucun moyen d'atteindre sa fiche publique. */}
          <a
            href={`/lieu/${est.slug || est.id}`}
            target="_blank"
            rel="noopener noreferrer"
            className="hidden sm:inline-flex items-center gap-1.5 text-[13px] font-medium transition-colors hover:underline"
            style={{ color: '#7B2D8B' }}
          >
            <ExternalLink size={14} /> Voir ma fiche publique
          </a>
          {establishments.length > 1 ? (
            <select
              value={est.id}
              onChange={(e) => setActiveId(e.target.value)}
              aria-label="Choisir l'établissement à gérer"
              className="hidden sm:block text-[13px] rounded-input px-2 py-1 bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border text-gray-900 dark:text-white"
            >
              {establishments.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
            </select>
          ) : (
            <span className="text-[13px] text-gray-500 hidden sm:block">{est.name}</span>
          )}
          <button onClick={toggleTheme} aria-label="Basculer le thème"
            className="text-gray-500 hover:text-primary transition-colors">
            {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
          </button>
          <button onClick={() => setAvatarOpen(!avatarOpen)}
            className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold text-white shrink-0"
            style={{ background: '#7B2D8B' }}>
            {initials}
          </button>
          {avatarOpen && (
            <div className="absolute top-12 right-4 rounded-input overflow-hidden shadow-xl z-[110]"
              style={{ background: 'var(--pn-surface)', border: '1px solid var(--pn-border2)', minWidth: 200 }}>
              <button onClick={() => { setAvatarOpen(false); navigate('/profil/parametres'); }}
                className="w-full flex items-center gap-2.5 px-4 py-3 text-sm text-gray-300 hover:bg-gray-200 dark:bg-dark-border transition-colors text-left">
                <User size={15} /> Mon profil Pass Navigay
              </button>
              <button onClick={() => { setAvatarOpen(false); handleLogout(); }}
                className="w-full flex items-center gap-2.5 px-4 py-3 text-sm transition-colors text-left"
                style={{ color: '#c0392b' }}
                onMouseEnter={e => e.currentTarget.style.background = 'rgba(192,57,43,0.08)'}
                onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
                <LogOut size={15} /> Se déconnecter
              </button>
            </div>
          )}
        </div>
      </header>

      {/* Mobile overlay */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-[105] bg-black/60 lg:hidden" onClick={() => setSidebarOpen(false)} />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed top-14 left-0 z-[106] h-[calc(100vh-56px)] overflow-y-auto transition-transform duration-[250ms] ease-in-out
          lg:translate-x-0 ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'}`}
        style={{ width: 240, background: 'var(--pn-bg2)', borderRight: '1px solid var(--pn-border)' }}>

        {/* Sidebar header */}
        <div className="p-4 flex items-center gap-3" style={{ borderBottom: '1px solid var(--pn-border)' }}>
          {est.logo_url ? (
            <img src={est.logo_url} alt="" className="w-10 h-10 rounded-[8px] object-cover shrink-0" />
          ) : (
            <div className="w-10 h-10 rounded-[8px] flex items-center justify-center text-sm font-bold text-gray-900 dark:text-white shrink-0"
              style={{ background: '#7B2D8B' }}>
              {initials}
            </div>
          )}
          <div className="min-w-0">
            <p className="text-sm font-bold text-gray-900 dark:text-white truncate leading-tight">{est.name}</p>
            {est.is_pro ? (
              <span className="text-[11px] font-semibold" style={{ color: '#7B2D8B' }}>Pro</span>
            ) : (
              <span className="text-[11px] font-medium text-gray-500">Gratuit</span>
            )}
          </div>
        </div>

        {/* Nav items */}
        <nav className="p-2 flex flex-col" style={{ minHeight: 'calc(100% - 80px - 56px)' }}>
          <div className="space-y-0.5">
            {mainItems.map(({ to, label, icon: Icon }) => {
              const badge = getBadge(to);
              return (
                <NavLink key={to} to={to} className={({ isActive }) =>
                  `flex items-center gap-2.5 rounded-[8px] text-sm font-medium transition-all duration-150 relative ${
                    isActive
                      ? 'text-gray-900 dark:text-white border-l-[3px] pl-[9px] pr-3 py-2.5'
                      : 'text-[#a0a0b0] hover:text-gray-900 dark:text-white hover:bg-[var(--pn-surface2)] px-3 py-2.5'
                  }`
                } style={({ isActive }) => isActive ? { background: 'rgba(123,45,139,0.15)', borderLeftColor: '#7B2D8B' } : {}}>
                  <span className="relative">
                    <Icon size={18} />
                    {badge && (
                      <span className="absolute -top-1.5 -right-2 min-w-[18px] h-[18px] rounded-full flex items-center justify-center text-[10px] font-bold text-gray-900 dark:text-white px-1"
                        style={{ background: badge.color }}>
                        {badge.value}
                      </span>
                    )}
                  </span>
                  <span>{label}</span>
                </NavLink>
              );
            })}
          </div>

          <div className="mx-3 my-2" style={{ borderTop: '1px solid var(--pn-border)' }} />

          <div className="space-y-0.5">
            {subItems.map(({ to, label, icon: Icon }) => (
              <NavLink key={to} to={to} className={({ isActive }) =>
                `flex items-center gap-2.5 rounded-[8px] text-sm font-medium transition-all duration-150 ${
                  isActive
                    ? 'text-gray-900 dark:text-white border-l-[3px] pl-[9px] pr-3 py-2.5'
                    : 'text-[#a0a0b0] hover:text-gray-900 dark:text-white hover:bg-[var(--pn-surface2)] px-3 py-2.5'
                }`
              } style={({ isActive }) => isActive ? { background: 'rgba(123,45,139,0.15)', borderLeftColor: '#7B2D8B' } : {}}>
                <Icon size={18} />
                <span>{label}</span>
              </NavLink>
            ))}
          </div>

          <div className="flex-1" />
        </nav>

        {/* Sidebar bottom */}
        <div className="p-2" style={{ borderTop: '1px solid var(--pn-border)' }}>
          {/* Repris ici pour le mobile, où le lien de l'en-tête est masqué. */}
          <a
            href={`/lieu/${est.slug || est.id}`}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full flex items-center gap-2.5 rounded-[8px] px-3 py-2.5 text-sm font-medium transition-colors hover:bg-[var(--pn-surface2)]"
            style={{ color: '#7B2D8B' }}
          >
            <ExternalLink size={18} />
            <span>Voir ma fiche publique</span>
          </a>
          <button onClick={handleLogout}
            className="w-full flex items-center gap-2.5 rounded-[8px] px-3 py-2.5 text-sm font-medium transition-colors"
            style={{ color: '#c0392b' }}
            onMouseEnter={e => e.currentTarget.style.background = 'rgba(192,57,43,0.08)'}
            onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
            <LogOut size={18} />
            <span>Se déconnecter</span>
          </button>
        </div>
      </aside>

      {/* Main content */}
      <main className="mt-14 lg:ml-[240px] min-h-[calc(100vh-56px)] p-4 lg:p-8">
        {/* `key` sur l'établissement actif : les écrans enfants initialisent leurs
            champs à partir de lui une seule fois. Sans ce remontage, changer
            d'établissement gardait les valeurs du précédent dans le formulaire,
            et un enregistrement aurait écrasé la seconde fiche avec la première. */}
        <Outlet key={est.id} context={{ establishment: est, reload: () => window.location.reload() }} />
      </main>
    </div>
  );
}
