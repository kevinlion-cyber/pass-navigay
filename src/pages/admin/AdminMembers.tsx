import { useEffect, useState, useCallback } from 'react';
import { Search, X, Eye, Trash2, ShieldCheck, Plus } from 'lucide-react';
import toast from 'react-hot-toast';
import { supabase } from '../../lib/supabase';
import type { Profile } from '../../lib/types';
import MemberSidebar from './MemberSidebar';
import ConfirmModal from '../../components/admin/ConfirmModal';
import { motifRecherche } from '../../lib/recherche';

// Fiches gérées par chaque compte (10/12/2026) : un « pro » est un compte qui gère au
// moins un établissement (establishments.owner_id). Sert à distinguer les membres
// utilisateurs des comptes d'établissement dans la liste.
type FicheGeree = { id: string; name: string; is_pro: boolean | null };

export default function AdminMembers() {
  const [members, setMembers] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [premiumFilter, setPremiumFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState<'all' | 'membre' | 'pro'>('all');
  const [fichesParCompte, setFichesParCompte] = useState<Record<string, FicheGeree[]>>({});
  const [proCount, setProCount] = useState(0);
  const [cityFilter, setCityFilter] = useState('all');
  const [cities, setCities] = useState<string[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [premiumCount, setPremiumCount] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Profile | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [showCreate, setShowCreate] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      // Comptes qui gèrent au moins une fiche.
      const { data: fiches, error: errFiches } = await supabase
        .from('establishments').select('id, name, is_pro, owner_id').not('owner_id', 'is', null);
      if (errFiches) throw errFiches;
      const parCompte: Record<string, FicheGeree[]> = {};
      for (const f of (fiches || []) as (FicheGeree & { owner_id: string })[]) {
        if (!f.owner_id) continue;
        (parCompte[f.owner_id] ||= []).push({ id: f.id, name: f.name, is_pro: f.is_pro });
      }
      setFichesParCompte(parCompte);
      const idsPros = Object.keys(parCompte);
      setProCount(idsPros.length);

      let query = supabase.from('profiles').select('*', { count: 'exact' }).order('created_at', { ascending: false });
      if (premiumFilter === 'premium') query = query.eq('is_premium', true);
      if (premiumFilter === 'free') query = query.eq('is_premium', false);
      if (cityFilter !== 'all') query = query.eq('city', cityFilter);
      if (typeFilter === 'pro') query = query.in('id', idsPros.length ? idsPros : ['00000000-0000-0000-0000-000000000000']);
      if (typeFilter === 'membre' && idsPros.length) query = query.not('id', 'in', `(${idsPros.join(',')})`);
      const m = motifRecherche(search);
      if (m) query = query.or(`username.ilike.${m},email.ilike.${m},prenom.ilike.${m},nom.ilike.${m}`);

      const { data, count } = await query;
      setMembers((data as Profile[]) || []);
      setTotalCount(count ?? 0);

      const { count: pc } = await supabase.from('profiles').select('*', { count: 'exact', head: true }).eq('is_premium', true);
      setPremiumCount(pc ?? 0);
    } catch {
      toast.error('Impossible de charger les membres.');
    }
    setLoading(false);
  }, [cityFilter, premiumFilter, typeFilter, search]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    supabase.from('profiles').select('city').then(({ data }) => {
      setCities([...new Set((data || []).map((r: { city: string | null }) => r.city).filter(Boolean) as string[])].sort());
    });
  }, []);

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      // Suppression COMPLÈTE (30/11/2026) : même fonction que le bouton de la fiche membre
      // (MemberSidebar). Avant, seule la ligne `profiles` était effacée : le compte de
      // connexion restait, et la fiche était recréée à la reconnexion suivante.
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/admin-delete-account`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: import.meta.env.VITE_SUPABASE_ANON_KEY,
          Authorization: `Bearer ${session?.access_token ?? ''}`,
        },
        body: JSON.stringify({ userId: deleteTarget.id }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Erreur lors de la suppression');
      toast.success(`Compte de ${deleteTarget.username} supprimé.`);
      setDeleteTarget(null);
      load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erreur');
    }
    setDeleting(false);
  };

  const toggleVerified = async (member: Profile) => {
    const newVal = !member.is_verified;
    const { error } = await supabase.from('profiles').update({ is_verified: newVal }).eq('id', member.id);
    if (error) {
      toast.error('Erreur');
      return;
    }
    toast.success(newVal ? 'Compte vérifié' : 'Vérification retirée');
    load();
  };

  const pct = totalCount > 0 ? Math.round((premiumCount / totalCount) * 100) : 0;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold text-gray-900 dark:text-white">Membres</h1>
        <button onClick={() => setShowCreate(true)} className="btn-primary text-sm flex items-center gap-1.5 py-2 px-4">
          <Plus size={16} /> Créer un membre
        </button>
      </div>

      <div className="bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border rounded-card p-4">
        <p className="text-sm text-gray-400">
          <span className="text-primary font-semibold">{premiumCount}</span> membres Premium sur{' '}
          <span className="text-gray-900 dark:text-white font-semibold">{totalCount}</span> total ({pct}%)
          {' · '}<span className="text-gray-900 dark:text-white font-semibold">{proCount}</span> compte{proCount > 1 ? 's' : ''} pro (gérant au moins une fiche)
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value as 'all' | 'membre' | 'pro')} aria-label="Type de compte" className="input-field bg-light-surface dark:bg-dark-surface border-light-border dark:border-dark-border text-gray-900 dark:text-white text-sm w-auto py-2">
          <option value="all">Membres et pros</option>
          <option value="membre">Membres utilisateurs</option>
          <option value="pro">Pros (gèrent une fiche)</option>
        </select>
        <select value={premiumFilter} onChange={(e) => setPremiumFilter(e.target.value)} className="input-field bg-light-surface dark:bg-dark-surface border-light-border dark:border-dark-border text-gray-900 dark:text-white text-sm w-auto py-2">
          <option value="all">Tous</option>
          <option value="premium">Premium</option>
          <option value="free">Gratuit</option>
        </select>
        {cities.length > 0 && (
          <select value={cityFilter} onChange={(e) => setCityFilter(e.target.value)} className="input-field bg-light-surface dark:bg-dark-surface border-light-border dark:border-dark-border text-gray-900 dark:text-white text-sm w-auto py-2">
            <option value="all">Toutes les villes</option>
            {cities.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        )}
        <div className="relative flex-1 min-w-[200px]">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Rechercher par nom, prénom ou e-mail…" className="input-field bg-light-surface dark:bg-dark-surface border-light-border dark:border-dark-border text-gray-900 dark:text-white text-sm pl-9 py-2" />
          {search && <button onClick={() => setSearch('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-900 dark:hover:text-white"><X size={14} /></button>}
        </div>
      </div>

      {loading ? (
        <div className="space-y-2">{[1, 2, 3, 4, 5].map((i) => <div key={i} className="skeleton h-16 rounded-card" />)}</div>
      ) : members.length === 0 ? (
        <p className="text-center text-gray-500 py-12">Aucun membre trouvé.</p>
      ) : (
        <>
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead>
                <tr className="text-gray-500 text-xs uppercase tracking-wide border-b border-light-border dark:border-dark-border">
                  <th className="py-3 px-3">Avatar</th>
                  <th className="py-3 px-3">Prénom</th>
                  <th className="py-3 px-3">Nom</th>
                  <th className="py-3 px-3">E-mail</th>
                  <th className="py-3 px-3">Type</th>
                  <th className="py-3 px-3">Premium</th>
                  <th className="py-3 px-3">Vérifié</th>
                  <th className="py-3 px-3">Inscrit le</th>
                  <th className="py-3 px-3">Actions</th>
                </tr>
              </thead>
              <tbody>
                {members.map((m) => (
                  <tr key={m.id} className="border-b border-light-border dark:border-dark-border/50 hover:bg-light-surface dark:bg-dark-surface/50">
                    <td className="py-2.5 px-3">
                      <div className="w-8 h-8 rounded-full bg-primary/20 overflow-hidden flex items-center justify-center">
                        {m.avatar_url ? <img loading="lazy" decoding="async" src={m.avatar_url} alt="" className="w-full h-full object-cover" /> : <span className="text-primary text-xs font-medium">{(m.prenom || m.username)?.charAt(0).toUpperCase()}</span>}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-gray-900 dark:text-white font-medium">{m.prenom || '-'}</td>
                    <td className="py-2.5 px-3 text-gray-900 dark:text-white font-medium">{m.nom || '-'}</td>
                    <td className="py-2.5 px-3 text-[13px] text-[#a0a0b0] max-w-[180px] truncate">{m.email || '-'}</td>
                    <td className="py-2.5 px-3"><TypeCompte fiches={fichesParCompte[m.id]} /></td>
                    <td className="py-2.5 px-3">{m.is_premium ? <span className="badge-sponsor text-xs">Premium</span> : <span className="text-gray-500 text-xs">Gratuit</span>}</td>
                    <td className="py-2.5 px-3">
                      <button
                        onClick={() => toggleVerified(m)}
                        className={`w-10 h-5 rounded-full transition-colors relative ${m.is_verified ? 'bg-emerald-500' : 'bg-dark-border'}`}
                      >
                        <span className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition-transform ${m.is_verified ? 'left-5' : 'left-0.5'}`} />
                      </button>
                    </td>
                    <td className="py-2.5 px-3 text-gray-500 text-xs">{new Date(m.created_at).toLocaleDateString('fr-FR')}</td>
                    <td className="py-2.5 px-3">
                      <div className="flex items-center gap-1">
                        <button onClick={() => setSelectedId(m.id)} title="Voir le profil" className="p-1.5 text-gray-500 hover:text-gray-900 dark:hover:text-white transition-colors">
                          <Eye size={16} />
                        </button>
                        <button onClick={() => setDeleteTarget(m)} title="Supprimer" className="p-1.5 text-gray-500 hover:text-alert transition-colors">
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="md:hidden space-y-3">
            {members.map((m) => (
              <div key={m.id} className="bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border rounded-card p-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-primary/20 overflow-hidden flex items-center justify-center shrink-0">
                    {m.avatar_url ? <img loading="lazy" decoding="async" src={m.avatar_url} alt="" className="w-full h-full object-cover" /> : <span className="text-primary text-sm font-medium">{(m.prenom || m.username)?.charAt(0).toUpperCase()}</span>}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-gray-900 dark:text-white truncate">{m.prenom || ''} {m.nom || ''}</p>
                    <p className="text-xs text-gray-500 truncate">{m.email || '-'}</p>
                    <div className="mt-1"><TypeCompte fiches={fichesParCompte[m.id]} /></div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {m.is_verified && <ShieldCheck size={14} className="text-emerald-500" />}
                    {m.is_premium && <span className="badge-sponsor text-xs">Premium</span>}
                    <button onClick={() => setSelectedId(m.id)} className="p-1.5 text-gray-500 hover:text-gray-900 dark:hover:text-white transition-colors">
                      <Eye size={16} />
                    </button>
                    <button onClick={() => setDeleteTarget(m)} className="p-1.5 text-gray-500 hover:text-alert transition-colors">
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      <MemberSidebar
        memberId={selectedId}
        onClose={() => setSelectedId(null)}
        onRefresh={load}
      />

      <ConfirmModal
        open={!!deleteTarget}
        title={`Supprimer le compte de ${deleteTarget?.username} ?`}
        message="Cette action est irréversible. Toutes les données de ce membre seront définitivement supprimées, y compris ses établissements. Ses abonnements Stripe en cours (Premium et Pro) sont arrêtés immédiatement, sans remboursement automatique."
        confirmLabel="Supprimer définitivement"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        loading={deleting}
      />

      {showCreate && <CreateMemberModal onClose={() => setShowCreate(false)} onCreated={() => { setShowCreate(false); load(); }} />}
    </div>
  );
}

function CreateMemberModal({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  const handleCreate = async () => {
    if (!email || !username || !password) {
      toast.error('Tous les champs sont requis');
      return;
    }
    setLoading(true);
    try {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: { data: { username } },
      });
      if (error) throw error;
      if (data.user) {
        await supabase.from('profiles').upsert({
          id: data.user.id,
          username,
          email,
        });
      }
      toast.success('Membre créé !');
      onCreated();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erreur');
    }
    setLoading(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60" onClick={onClose} />
      <div className="relative bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border rounded-card p-6 w-full max-w-md space-y-4">
        <h2 className="text-lg font-bold text-gray-900 dark:text-white">Créer un membre</h2>
        <div>
          <label className="block text-sm text-gray-400 mb-1">E-mail</label>
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="input-field bg-light-bg dark:bg-dark-bg border-light-border dark:border-dark-border text-gray-900 dark:text-white" />
        </div>
        <div>
          <label className="block text-sm text-gray-400 mb-1">Nom d'utilisateur</label>
          <input value={username} onChange={(e) => setUsername(e.target.value)} className="input-field bg-light-bg dark:bg-dark-bg border-light-border dark:border-dark-border text-gray-900 dark:text-white" />
        </div>
        <div>
          <label className="block text-sm text-gray-400 mb-1">Mot de passe</label>
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} className="input-field bg-light-bg dark:bg-dark-bg border-light-border dark:border-dark-border text-gray-900 dark:text-white" />
        </div>
        <div className="flex items-center gap-3 pt-2">
          <button onClick={onClose} className="flex-1 py-2.5 rounded-input border border-light-border dark:border-dark-border text-gray-400 hover:text-gray-900 dark:hover:text-white text-sm font-medium transition-colors">Annuler</button>
          <button onClick={handleCreate} disabled={loading} className="flex-1 btn-primary text-sm py-2.5">{loading ? 'Création…' : 'Créer'}</button>
        </div>
      </div>
    </div>
  );
}

function TypeCompte({ fiches }: { fiches?: FicheGeree[] }) {
  if (!fiches || fiches.length === 0) {
    return <span className="text-gray-500 text-xs">Membre</span>;
  }
  const payant = fiches.some((f) => f.is_pro);
  const noms = fiches.map((f) => f.name).join(', ');
  return (
    <div className="flex flex-col gap-0.5 min-w-0">
      <span className={`w-fit ${payant ? 'badge-pro' : 'badge bg-gray-500/10 text-gray-500'}`}>
        {payant ? 'Pro payant' : 'Pro gratuit'}
      </span>
      <span className="text-[11px] text-gray-500 max-w-[180px] truncate" title={noms}>{noms}</span>
    </div>
  );
}
