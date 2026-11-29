import { useEffect, useRef, useState } from 'react';
import { ImagePlus, X, Loader2, Images } from 'lucide-react';
import toast from 'react-hot-toast';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';
import type { Profile } from '../../lib/types';
import { BUCKET_GALERIE, estAncienneAdresse, estChemin, useGalerie } from '../../lib/galerie';
import { reduireImage } from '../../lib/recadrage';

const MAX_PHOTOS = 8;

// Galerie photos réservée aux membres Premium (comme les pros).
export default function ProfileGallery({ profile }: { profile: Profile }) {
  const { user, refreshProfile } = useAuth();
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const gallery = profile.gallery_urls ?? [];
  const photos = useGalerie(gallery);

  // Audit externe A04 : les anciennes photos, rangées dans le dossier public « avatars »,
  // sont déplacées une fois dans le dossier privé « galeries » quand le membre ouvre son profil.
  const anciennes = gallery.filter(estAncienneAdresse);
  const deplacementLance = useRef(false);
  useEffect(() => {
    if (!user || anciennes.length === 0 || deplacementLance.current) return;
    deplacementLance.current = true;
    (async () => {
      const remplacements = new Map<string, string>();
      for (const [i, ancienne] of anciennes.entries()) {
        try {
          const r = await fetch(ancienne);
          if (!r.ok) continue;
          const blob = await r.blob();
          const chemin = `${user.id}/${Date.now()}_${i}.jpg`;
          const { error } = await supabase.storage.from(BUCKET_GALERIE).upload(chemin, blob, { contentType: blob.type || 'image/jpeg' });
          if (error) continue;
          remplacements.set(ancienne, chemin);
        } catch { /* on réessaiera à la prochaine visite */ }
      }
      if (remplacements.size === 0) return;
      const suivante = gallery.map((e) => remplacements.get(e) ?? e);
      const { error } = await supabase.from('profiles').update({ gallery_urls: suivante }).eq('id', user.id);
      if (error) return;
      const aSupprimer = [...remplacements.keys()].map((u) => u.slice(u.indexOf('/avatars/') + '/avatars/'.length).split('?')[0]);
      await supabase.storage.from('avatars').remove(aSupprimer);
      await refreshProfile();
    })();
  }, [user, anciennes, gallery, refreshProfile]);

  const handleFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (!user || files.length === 0) return;
    const room = MAX_PHOTOS - gallery.length;
    if (room <= 0) { toast.error(`Maximum ${MAX_PHOTOS} photos.`); return; }

    setUploading(true);
    const added: string[] = [];
    const stamp = Date.now();
    for (let i = 0; i < Math.min(files.length, room); i++) {
      const file = files[i];
      if (!file.type.startsWith('image/')) continue;
      // Photo réduite avant l'envoi (1600 px de côté maximum) : plus rapide à envoyer et à afficher.
      const photo = await reduireImage(file, 1600);
      if (photo.size > 5 * 1024 * 1024) { toast.error('Photo trop lourde (5 Mo maximum).'); continue; }
      // Dossier privé : on garde le chemin, jamais une adresse publique.
      const path = `${user.id}/${stamp}_${i}.jpg`;
      const { error } = await supabase.storage.from(BUCKET_GALERIE).upload(path, photo, {
        contentType: photo.type || 'image/jpeg',
        upsert: true,
      });
      if (error) { toast.error('Erreur lors de l’envoi d’une photo'); continue; }
      added.push(path);
    }

    if (added.length) {
      const next = [...gallery, ...added];
      const { error } = await supabase.from('profiles').update({ gallery_urls: next }).eq('id', user.id);
      if (error) { toast.error(error.message); } else { await refreshProfile(); toast.success('Galerie mise à jour'); }
    }
    setUploading(false);
  };

  const removePhoto = async (entree: string) => {
    if (!user) return;
    if (estChemin(entree)) {
      await supabase.storage.from(BUCKET_GALERIE).remove([entree]);
    } else if (estAncienneAdresse(entree)) {
      const path = entree.slice(entree.indexOf('/avatars/') + '/avatars/'.length).split('?')[0];
      await supabase.storage.from('avatars').remove([path]);
    }
    const next = gallery.filter((u) => u !== entree);
    const { error } = await supabase.from('profiles').update({ gallery_urls: next }).eq('id', user.id);
    if (error) { toast.error(error.message); } else { await refreshProfile(); }
  };

  return (
    <div className="card p-4 space-y-4">
      <div className="flex items-center gap-2">
        <Images size={16} className="text-primary" />
        <h3 className="text-sm font-semibold text-gray-900 dark:text-white">Ma galerie photos</h3>
        <span className="text-xs text-gray-400">{gallery.length}/{MAX_PHOTOS}</span>
      </div>

      <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
        {photos.map(({ entree, url }) => (
          <div key={entree} className="relative aspect-square rounded-lg overflow-hidden group">
            <img loading="lazy" decoding="async" src={url} alt="" className="w-full h-full object-cover" />
            <button
              onClick={() => removePhoto(entree)}
              className="absolute top-1 right-1 w-6 h-6 rounded-full bg-black/60 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
              aria-label="Supprimer la photo"
            >
              <X size={14} />
            </button>
          </div>
        ))}

        {gallery.length < MAX_PHOTOS && (
          <button
            onClick={() => fileRef.current?.click()}
            disabled={uploading}
            className="aspect-square rounded-lg border-2 border-dashed border-light-border dark:border-dark-border flex flex-col items-center justify-center gap-1 text-gray-400 hover:border-primary hover:text-primary transition-colors"
          >
            {uploading ? <Loader2 size={20} className="animate-spin" /> : <ImagePlus size={20} />}
            <span className="text-[10px]">Ajouter</span>
          </button>
        )}
      </div>

      <input
        ref={fileRef}
        type="file"
        accept=".jpg,.jpeg,.png,.webp"
        multiple
        className="hidden"
        onChange={handleFiles}
        disabled={uploading}
      />
    </div>
  );
}
