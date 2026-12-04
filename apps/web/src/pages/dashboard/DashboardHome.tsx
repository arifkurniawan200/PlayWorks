import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { PLANS, createBasicLayout, type MapData, type WorkspaceSummaryDTO } from '@playworks/shared';
import { api, ApiClientError } from '../../lib/api';
import { useAuthStore } from '../../lib/auth';
import { drawMapPreview } from '../../engine/preview';
import { BrandMark, Modal, PixelAvatarBadge, RoleBadge } from '../../components/ui/Primitives';
import { IconArrowUpRight, IconLogout, IconPlus } from '../../components/ui/Icons';

export function DashboardHome() {
  const navigate = useNavigate();
  const { user, loaded, refresh, logout } = useAuthStore();
  const [workspaces, setWorkspaces] = useState<WorkspaceSummaryDTO[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const defaultMap = useMemo(() => createBasicLayout(), []);

  useEffect(() => {
    if (!loaded) {
      void refresh();
    }
  }, [loaded, refresh]);

  useEffect(() => {
    if (!loaded) return;
    if (!user) {
      navigate('/', { replace: true });
      return;
    }
    setLoadingList(true);
    api.workspaces
      .list()
      .then((res) => setWorkspaces(res.workspaces))
      .catch(() => setWorkspaces([]))
      .finally(() => setLoadingList(false));
  }, [loaded, user, navigate]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    setError(null);
    try {
      const res = await api.workspaces.create({
        name: name.trim(),
        slug: slug.trim() || undefined,
      });
      setCreateOpen(false);
      setName('');
      setSlug('');
      navigate(`/dashboard/${res.workspace.slug}`);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Gagal membuat kantor.');
    } finally {
      setCreating(false);
    }
  }

  async function handleLogout() {
    await logout();
    navigate('/');
  }

  if (!loaded || !user) {
    return (
      <div className="flex h-full items-center justify-center text-sm text-fog-400">
        Memuat akun...
      </div>
    );
  }

  const slugPreview =
    slug.trim() ||
    name
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');

  return (
    <div className="min-h-full text-fog-50">
      <header className="sticky top-0 z-20 border-b border-white/6 bg-ink-900/75 backdrop-blur-xl">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-5 py-3.5">
          <Link to="/">
            <BrandMark />
          </Link>
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2 rounded-xl border border-white/8 bg-white/4 px-2.5 py-1.5">
              <PixelAvatarBadge appearance={user.avatar} size={26} />
              <span className="hidden text-xs font-semibold text-fog-50 sm:inline">{user.name}</span>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              aria-label="Keluar"
              className="btn-ghost h-9 px-3 text-xs"
            >
              <IconLogout size={15} />
              <span className="hidden sm:inline">Keluar</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-5 py-10">
        <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="eyebrow">Workspace Portal</div>
            <h1 className="text-2xl font-bold text-fog-50 sm:text-3xl">Ruang Kantor Anda</h1>
            <p className="text-sm text-fog-400">
              Kelola kapasitas karyawan, keamanan tamu, dan masuk ke kantor virtual Anda.
            </p>
          </div>
          <button type="button" onClick={() => setCreateOpen(true)} className="btn-gold">
            <IconPlus size={16} />
            Buat Kantor Baru
          </button>
        </div>

        {loadingList ? (
          <div className="grid gap-5 sm:grid-cols-2">
            {[0, 1].map((i) => (
              <div key={i} className="card h-64 animate-pulse bg-ink-800/60" />
            ))}
          </div>
        ) : workspaces.length === 0 ? (
          <div className="card flex flex-col items-center justify-center gap-4 py-16 text-center">
            <div className="text-lg font-bold text-fog-50">Belum ada ruang kantor</div>
            <p className="max-w-sm text-sm text-fog-400">
              Buat kantor pertama Anda — langsung terisi dengan Basic Layout Lantai 1 yang siap
              digunakan tim.
            </p>
            <button type="button" onClick={() => setCreateOpen(true)} className="btn-gold">
              <IconPlus size={16} />
              Buat Kantor Pertama
            </button>
          </div>
        ) : (
          <div className="grid gap-5 sm:grid-cols-2">
            {workspaces.map((ws) => (
              <div
                key={ws.id}
                className="card card-hover flex flex-col justify-between overflow-hidden"
              >
                <div className="relative aspect-[44/28] w-full overflow-hidden border-b border-white/6 bg-ink-950">
                  <MiniFloorThumb map={defaultMap} />
                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-ink-800 via-transparent to-transparent" />
                  <div className="absolute right-3 top-3 rounded-full bg-ink-900/85 backdrop-blur-md">
                    <RoleBadge role={ws.myRole} />
                  </div>
                </div>

                <div className="space-y-4 p-5">
                  <div className="space-y-1">
                    <h2 className="text-lg font-bold text-fog-50">{ws.name}</h2>
                    <div className="flex items-center gap-2 text-xs text-fog-400">
                      <span className="font-mono text-fog-300">/room/{ws.slug}</span>
                      <span>·</span>
                      <span className="font-semibold text-gold-300">
                        Paket {PLANS[ws.planId]?.name ?? ws.planId}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <Link to={`/room/${ws.slug}`} className="btn-gold flex-1 text-xs">
                      Masuk Kantor
                      <IconArrowUpRight size={15} />
                    </Link>
                    {(ws.myRole === 'owner' || ws.myRole === 'admin') && (
                      <Link to={`/dashboard/${ws.slug}`} className="btn-ghost text-xs">
                        Kelola
                      </Link>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>

      <Modal open={createOpen} title="Buat Kantor Baru" onClose={() => setCreateOpen(false)}>
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-fog-400">Nama Kantor</label>
            <input
              required
              minLength={2}
              maxLength={60}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Contoh: Kantor Pusat PlayWorks"
              className="input"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-fog-400">
              Slug URL (opsional)
            </label>
            <input
              value={slug}
              onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))}
              placeholder={slugPreview || 'kantor-pusat'}
              className="input font-mono text-xs"
            />
            <p className="mt-1.5 text-[11px] text-fog-500">
              Tautan masuk: <span className="text-gold-300">/room/{slugPreview || 'kantor-anda'}</span>
            </p>
          </div>
          {error && (
            <div className="rounded-xl border border-rose-400/40 bg-rose-400/10 px-3 py-2 text-xs text-rose-400">
              {error}
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setCreateOpen(false)} className="btn-ghost">
              Batal
            </button>
            <button type="submit" disabled={creating} className="btn-gold">
              {creating ? 'Membuat...' : 'Buat Kantor'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

function MiniFloorThumb({ map }: { map: MapData }) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    if (ref.current) drawMapPreview(ref.current, map, []);
  }, [map]);
  return (
    <canvas
      ref={ref}
      width={660}
      height={420}
      className="pixelated block h-full w-full opacity-95"
    />
  );
}
