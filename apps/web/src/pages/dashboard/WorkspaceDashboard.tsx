import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import {
  DASHBOARD_ROLES,
  PLANS,
  PLAN_ORDER,
  createBasicLayout,
  type FloorDTO,
  type InviteDTO,
  type MapData,
  type MemberDTO,
  type PlanId,
  type Role,
  type WorkspaceDetailDTO,
  type WorkspaceHeartbeatResponse,
  type WorkspaceSummaryDTO,
} from '@playworks/shared';
import { api, ApiClientError } from '../../lib/api';
import { useAuthStore } from '../../lib/auth';
import { drawMapPreview } from '../../engine/preview';
import {
  BrandMark,
  PixelAvatarBadge,
  QuotaMeter,
  RoleBadge,
  ToggleSwitch,
} from '../../components/ui/Primitives';
import {
  IconArrowUpRight,
  IconCheck,
  IconCopy,
  IconCreditCard,
  IconLock,
  IconMap,
  IconPlus,
  IconPulse,
  IconShield,
  IconTrash,
  IconUsers,
} from '../../components/ui/Icons';

type TabKey = 'overview' | 'team' | 'security' | 'layout' | 'plan';

const TABS: Array<{ key: TabKey; label: string; icon: React.ReactNode }> = [
  { key: 'overview', label: 'Pulse & Overview', icon: <IconPulse size={16} /> },
  { key: 'team', label: 'Tim & Role', icon: <IconUsers size={16} /> },
  { key: 'security', label: 'Keamanan & Tamu', icon: <IconShield size={16} /> },
  { key: 'layout', label: 'Tata Ruang', icon: <IconMap size={16} /> },
  { key: 'plan', label: 'Paket & Kuota', icon: <IconCreditCard size={16} /> },
];

export function WorkspaceDashboard() {
  const { slug = '' } = useParams();
  const navigate = useNavigate();
  const { user, loaded, refresh } = useAuthStore();

  const [tab, setTab] = useState<TabKey>('overview');
  const [allWorkspaces, setAllWorkspaces] = useState<WorkspaceSummaryDTO[]>([]);
  const [ws, setWs] = useState<WorkspaceDetailDTO | null>(null);
  const [members, setMembers] = useState<MemberDTO[]>([]);
  const [invites, setInvites] = useState<InviteDTO[]>([]);
  const [floors, setFloors] = useState<FloorDTO[]>([]);
  const [floorMap, setFloorMap] = useState<MapData | null>(null);
  const [heartbeat, setHeartbeat] = useState<WorkspaceHeartbeatResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [accessError, setAccessError] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ text: string; tone: 'mint' | 'gold' | 'danger' } | null>(null);

  // Forms
  const [seatInput, setSeatInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [domainInput, setDomainInput] = useState('');
  const [newFloorName, setNewFloorName] = useState('');
  const [inviteRole, setInviteRole] = useState<Exclude<Role, 'owner'>>('member');

  const notify = useCallback((text: string, tone: 'mint' | 'gold' | 'danger' = 'mint') => {
    setBanner({ text, tone });
    window.setTimeout(() => setBanner(null), 4200);
  }, []);

  useEffect(() => {
    if (!loaded) void refresh();
  }, [loaded, refresh]);

  const loadWorkspace = useCallback(async () => {
    if (!slug) return;
    setLoading(true);
    setAccessError(null);
    try {
      const [listRes, detailRes] = await Promise.all([
        api.workspaces.list(),
        api.workspaces.get(slug),
      ]);
      setAllWorkspaces(listRes.workspaces);
      const detail = detailRes.workspace;
      setWs(detail);
      setSeatInput(detail.settings.customSeatLimit?.toString() ?? '');

      if (!DASHBOARD_ROLES.includes(detail.myRole)) {
        setAccessError('Halaman manajemen ini khusus untuk Owner atau Admin kantor.');
        return;
      }

      const [memRes, invRes, flRes, mapRes, hbRes] = await Promise.all([
        api.members.list(slug),
        api.invites.list(slug),
        api.floors.list(slug),
        api.floors.get(slug, 0),
        api.workspaces.heartbeat(slug).catch(() => null),
      ]);
      setMembers(memRes.members);
      setInvites(invRes.invites);
      setFloors(flRes.floors);
      setFloorMap(mapRes.map);
      if (hbRes) setHeartbeat(hbRes);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setAccessError(err.message);
      } else {
        setAccessError('Gagal memuat dashboard kantor.');
      }
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    if (!loaded) return;
    if (!user) {
      navigate('/', { replace: true });
      return;
    }
    void loadWorkspace();
  }, [loaded, user, navigate, loadWorkspace]);

  // Live Office Heartbeat polling every 4 seconds
  useEffect(() => {
    if (!ws || !DASHBOARD_ROLES.includes(ws.myRole)) return;
    const id = window.setInterval(() => {
      api.workspaces
        .heartbeat(slug)
        .then((hb) => setHeartbeat(hb))
        .catch(() => {});
    }, 4000);
    return () => window.clearInterval(id);
  }, [ws, slug]);

  async function patchSettings(patch: Parameters<typeof api.workspaces.update>[1], successMsg: string) {
    try {
      const res = await api.workspaces.update(slug, patch);
      setWs(res.workspace);
      notify(successMsg, 'mint');
    } catch (err) {
      if (err instanceof ApiClientError) {
        notify(err.message, err.code === 'FEATURE_LOCKED' || err.code === 'QUOTA_EXCEEDED' ? 'gold' : 'danger');
      } else {
        notify('Gagal menyimpan pengaturan.', 'danger');
      }
    }
  }

  async function handleRoleChange(userId: string, role: Exclude<Role, 'owner'>) {
    try {
      const { member } = await api.members.update(slug, userId, { role });
      setMembers((prev) => prev.map((m) => (m.userId === userId ? member : m)));
      notify(`Peran ${member.name} diubah menjadi ${role}.`, 'mint');
    } catch (err) {
      notify(err instanceof ApiClientError ? err.message : 'Gagal mengubah peran.', 'danger');
    }
  }

  async function handleDeskChange(userId: string, deskLabel: string) {
    try {
      const { member } = await api.members.update(slug, userId, {
        deskLabel: deskLabel.trim() || null,
      });
      setMembers((prev) => prev.map((m) => (m.userId === userId ? member : m)));
    } catch (err) {
      notify(err instanceof ApiClientError ? err.message : 'Gagal memperbarui meja.', 'danger');
    }
  }

  async function handleRemoveMember(m: MemberDTO) {
    if (!window.confirm(`Hapus ${m.name} dari kantor ini?`)) return;
    try {
      await api.members.remove(slug, m.userId);
      setMembers((prev) => prev.filter((item) => item.userId !== m.userId));
      notify(`${m.name} dihapus dari kantor.`, 'info' as 'mint');
      void loadWorkspace();
    } catch (err) {
      notify(err instanceof ApiClientError ? err.message : 'Gagal menghapus anggota.', 'danger');
    }
  }

  async function handleCreateInvite() {
    try {
      const { invite } = await api.invites.create(slug, { role: inviteRole, expiresInHours: 168 });
      setInvites((prev) => [invite, ...prev]);
      await navigator.clipboard?.writeText(invite.url).catch(() => {});
      notify('Link undangan dibuat dan disalin ke clipboard!', 'mint');
    } catch (err) {
      notify(err instanceof ApiClientError ? err.message : 'Gagal membuat undangan.', 'danger');
    }
  }

  async function handleRevokeInvite(inviteId: string) {
    await api.invites.remove(slug, inviteId);
    setInvites((prev) => prev.filter((i) => i.id !== inviteId));
    notify('Link undangan dicabut.', 'gold');
  }

  async function handleAddFloor(e: React.FormEvent) {
    e.preventDefault();
    if (!newFloorName.trim()) return;
    try {
      const { floor } = await api.floors.create(slug, newFloorName.trim());
      setFloors((prev) => [...prev, floor]);
      setNewFloorName('');
      notify(`${floor.name} berhasil ditambahkan!`, 'mint');
      void loadWorkspace();
    } catch (err) {
      notify(
        err instanceof ApiClientError ? err.message : 'Gagal menambah lantai.',
        err instanceof ApiClientError && err.code === 'QUOTA_EXCEEDED' ? 'gold' : 'danger',
      );
    }
  }

  async function handleResetBasicLayout() {
    if (!window.confirm('Reset Lantai 1 kembali ke Basic Layout bawaan?')) return;
    try {
      const basic = createBasicLayout();
      await api.floors.save(slug, 0, { map: basic });
      setFloorMap(basic);
      notify('Lantai 1 dikembalikan ke Basic Layout.', 'mint');
    } catch (err) {
      notify(err instanceof ApiClientError ? err.message : 'Gagal reset peta.', 'danger');
    }
  }

  async function handleChangePlan(planId: PlanId) {
    try {
      const { workspace } = await api.workspaces.changePlan(slug, { planId });
      setWs(workspace);
      notify(`Paket kantor berhasil diubah ke ${PLANS[planId].name}!`, 'gold');
    } catch (err) {
      notify(err instanceof ApiClientError ? err.message : 'Gagal mengubah paket.', 'danger');
    }
  }

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center bg-ink-900 text-sm text-fog-400">
        Memuat Command Center...
      </div>
    );
  }

  if (accessError || !ws) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 bg-ink-900 p-6 text-center">
        <BrandMark />
        <p className="text-sm text-fog-200">{accessError ?? 'Kantor tidak ditemukan.'}</p>
        <div className="flex gap-2">
          <Link to="/dashboard" className="btn-ghost">
            Semua Kantor
          </Link>
          {slug && (
            <Link to={`/room/${slug}`} className="btn-gold">
              Masuk Kantor
            </Link>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-full text-fog-50">
      {/* LEFT RAIL */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-white/6 bg-ink-950/65 p-4 backdrop-blur-xl md:flex">
        <Link to="/dashboard" className="mb-6 px-1">
          <BrandMark />
        </Link>

        <div className="mb-5">
          <label className="mb-1.5 block px-1 text-[10px] font-bold uppercase tracking-wider text-fog-500">
            Workspace Aktif
          </label>
          <select
            aria-label="Pilih workspace"
            value={ws.slug}
            onChange={(e) => navigate(`/dashboard/${e.target.value}`)}
            className="input h-9 text-xs font-semibold"
          >
            {allWorkspaces.map((item) => (
              <option key={item.id} value={item.slug}>
                {item.name}
              </option>
            ))}
          </select>
        </div>

        <nav className="space-y-1">
          {TABS.map((t) => {
            const active = tab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => setTab(t.key)}
                className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-semibold transition-all ${
                  active
                    ? 'border border-gold-400/25 bg-gold-400/10 text-gold-300 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
                    : 'text-fog-400 hover:bg-white/5 hover:text-fog-50'
                }`}
              >
                <span className={active ? 'text-gold-400' : 'text-fog-400'}>{t.icon}</span>
                <span>{t.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="mt-auto rounded-2xl border border-gold-400/20 bg-gradient-to-b from-gold-400/10 to-ink-900/70 p-3.5 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] text-fog-400">Paket Aktif</span>
            <span className="h-1.5 w-1.5 rounded-full bg-gold-400" />
          </div>
          <div className="mt-1 text-sm font-bold text-gold-300">{PLANS[ws.planId].name}</div>
          <button
            type="button"
            onClick={() => setTab('plan')}
            className="mt-2.5 text-[11px] font-semibold text-mint-400 hover:underline"
          >
            Kelola kuota →
          </button>
        </div>
      </aside>

      {/* MAIN CONTENT */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-white/6 bg-ink-900/75 px-5 py-3.5 backdrop-blur-xl">
          <div className="flex items-center gap-3">
            <h1 className="text-lg font-bold text-fog-50 sm:text-xl">{ws.name}</h1>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-mint-400/35 bg-mint-400/10 px-2.5 py-0.5 text-xs font-semibold text-mint-400">
              <span className="h-1.5 w-1.5 rounded-full bg-mint-400 animate-pulse-soft" />
              {heartbeat?.onlineUsers ?? ws.usage.onlineUsers} Online Sekarang
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            {user && <PixelAvatarBadge appearance={user.avatar} size={32} />}
            <Link to={`/room/${ws.slug}`} className="btn-gold h-9 px-3.5 text-xs">
              Masuk Kantor
              <IconArrowUpRight size={15} />
            </Link>
          </div>
        </header>

        {/* Mobile Tabs */}
        <div className="flex gap-1.5 overflow-x-auto border-b border-white/6 px-4 py-2 md:hidden">
          {TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold ${
                tab === t.key ? 'bg-gold-400 text-ink-950' : 'bg-white/5 text-fog-400'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {banner && (
          <div
            className={`mx-5 mt-4 rounded-xl border px-4 py-2.5 text-xs font-medium animate-fade-up ${
              banner.tone === 'gold'
                ? 'border-gold-400/50 bg-gold-400/10 text-gold-300'
                : banner.tone === 'danger'
                  ? 'border-rose-400/50 bg-rose-400/10 text-rose-400'
                  : 'border-mint-400/40 bg-mint-400/10 text-mint-400'
            }`}
          >
            {banner.text}
          </div>
        )}

        <main className="mx-auto w-full max-w-6xl flex-1 p-5 space-y-5">
          {tab === 'overview' && (
            <div className="space-y-5">
              {/* KPI SUMMARY STRIP */}
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <KpiCard
                  label="Online Sekarang"
                  value={String(heartbeat?.onlineUsers ?? ws.usage.onlineUsers)}
                  sub="Sinkron real-time"
                  tone="mint"
                />
                <KpiCard
                  label="Karyawan Terdaftar"
                  value={`${ws.usage.members}/${ws.usage.seatLimit ?? '∞'}`}
                  sub={`Paket ${PLANS[ws.planId].name}`}
                  tone="gold"
                />
                <KpiCard
                  label="Tamu Aktif"
                  value={`${ws.usage.onlineGuests}/${ws.limits.maxGuestsConcurrent ?? '∞'}`}
                  sub={ws.settings.allowGuests ? 'Akses tamu aktif' : 'Hanya anggota'}
                  tone="cyan"
                />
                <KpiCard
                  label="Ruang & Lantai"
                  value={`${ws.usage.privateZones} privat · ${ws.usage.floors} lt`}
                  sub="Siap dipakai tim"
                  tone="fog"
                />
              </div>

              <div className="grid gap-5 lg:grid-cols-12">
                {/* HERO: LIVE OFFICE HEARTBEAT */}
                <div className="card p-5 lg:col-span-8 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <h2 className="text-base font-bold text-fog-50">Live Office Heartbeat</h2>
                        <span className="chip text-[10px] text-mint-400">
                          <span className="h-1.5 w-1.5 rounded-full bg-mint-400" />
                          LIVE
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-fog-400">
                        Pantau tata ruang & zona aktif di Lantai 1 secara langsung.
                      </p>
                    </div>
                    <Link
                      to={`/studio/${ws.slug}`}
                      className="btn-ghost h-8 px-3 text-xs hover:border-gold-400/50 hover:text-gold-300"
                    >
                      Buka Mapmaker
                    </Link>
                  </div>

                  {floorMap && <HeartbeatPreview map={floorMap} heartbeat={heartbeat} />}
                </div>

                {/* KUOTA & PAKET AKTIF */}
                <div className="card flex flex-col justify-between p-5 lg:col-span-4 space-y-4">
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-fog-400">Kuota & Paket Aktif</span>
                      <span className="rounded-full border border-gold-400/35 bg-gold-400/15 px-2.5 py-0.5 text-[11px] font-bold text-gold-300">
                        {PLANS[ws.planId].name}
                      </span>
                    </div>

                  <QuotaMeter
                    label="Karyawan (Seat)"
                    current={ws.usage.members}
                    limit={ws.usage.seatLimit}
                  />
                  <QuotaMeter
                    label="Tamu Online"
                    current={ws.usage.onlineGuests}
                    limit={ws.limits.maxGuestsConcurrent}
                    accent="mint"
                  />
                  <QuotaMeter
                    label="Lantai Kantor"
                    current={ws.usage.floors}
                    limit={ws.limits.maxFloors}
                  />
                  <QuotaMeter
                    label="Ruang Rapat Privat"
                    current={ws.usage.privateZones}
                    limit={ws.limits.maxPrivateZones}
                  />
                </div>

                <button type="button" onClick={() => setTab('plan')} className="btn-gold w-full text-xs">
                  Kelola / Upgrade Paket
                </button>
              </div>

              {/* QUICK TEAM PREVIEW */}
              <div className="card p-5 lg:col-span-7 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-fog-50">Tim & Peran</h3>
                  <button
                    type="button"
                    onClick={() => setTab('team')}
                    className="text-xs font-semibold text-gold-300 hover:underline"
                  >
                    Kelola semua →
                  </button>
                </div>
                <div className="divide-y divide-line-soft">
                  {members.slice(0, 5).map((m) => (
                    <div key={m.userId} className="flex items-center justify-between gap-3 py-2.5">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <PixelAvatarBadge appearance={m.avatar} size={32} />
                        <div className="min-w-0">
                          <div className="truncate text-xs font-semibold text-fog-50">{m.name}</div>
                          <div className="truncate text-[11px] text-fog-400">
                            {m.deskLabel ?? m.email ?? 'Belum ada meja'}
                          </div>
                        </div>
                      </div>
                      <RoleBadge role={m.role} />
                    </div>
                  ))}
                </div>
              </div>

              {/* QUICK ACCESS TOGGLES */}
              <div className="card p-5 lg:col-span-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-fog-50">Kontrol Akses & Tamu</h3>
                  <button
                    type="button"
                    onClick={() => setTab('security')}
                    className="text-xs font-semibold text-gold-300 hover:underline"
                  >
                    Detail →
                  </button>
                </div>
                <div className="space-y-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-fog-200">Izinkan Guest Tanpa Login</span>
                    <ToggleSwitch
                      label="Izinkan Guest Tanpa Login"
                      checked={ws.settings.allowGuests}
                      onChange={(next) =>
                        void patchSettings(
                          { allowGuests: next },
                          next ? 'Akses tamu diaktifkan.' : 'Akses tamu dinonaktifkan.',
                        )
                      }
                    />
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-fog-200">
                      Guest Check-In Approval
                      {!ws.limits.guestCheckinApproval && (
                        <IconLock size={12} className="text-gold-400" />
                      )}
                    </span>
                    <ToggleSwitch
                      label="Guest Check-In Approval"
                      checked={ws.settings.guestCheckinEnabled}
                      onChange={(next) =>
                        void patchSettings(
                          { guestCheckinEnabled: next },
                          'Pengaturan Guest Check-In diperbarui.',
                        )
                      }
                    />
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-fog-200">Password Ruangan</span>
                    <span className="font-semibold text-fog-400">
                      {ws.settings.hasPassword ? 'Aktif' : 'Nonaktif'}
                    </span>
                  </div>
                </div>
              </div>
              </div>
            </div>
          )}

          {tab === 'team' && (
            <div className="space-y-5">
              {/* Seat cap + Invite bar */}
              <div className="grid gap-4 lg:grid-cols-2">
                <div className="card p-5 space-y-3">
                  <h2 className="text-sm font-bold text-fog-50">Batas Kursi Karyawan</h2>
                  <p className="text-xs text-fog-400">
                    Saat ini {ws.usage.members} anggota terdaftar. Paket {PLANS[ws.planId].name}{' '}
                    mendukung maksimal {ws.limits.maxMembers ?? 'Unlimited'} kursi.
                  </p>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const num = seatInput.trim() === '' ? null : Number(seatInput);
                      void patchSettings({ customSeatLimit: num }, 'Batas kursi diperbarui.');
                    }}
                    className="flex gap-2"
                  >
                    <input
                      type="number"
                      min={1}
                      max={ws.limits.maxMembers ?? 10000}
                      value={seatInput}
                      onChange={(e) => setSeatInput(e.target.value)}
                      placeholder={`Default paket (${ws.limits.maxMembers ?? '∞'})`}
                      className="input h-9 text-xs"
                    />
                    <button type="submit" className="btn-gold h-9 shrink-0 text-xs">
                      Simpan
                    </button>
                  </form>
                </div>

                <div className="card p-5 space-y-3">
                  <h2 className="text-sm font-bold text-fog-50">Undang Karyawan Baru</h2>
                  <div className="flex gap-2">
                    <select
                      aria-label="Peran undangan"
                      value={inviteRole}
                      onChange={(e) => setInviteRole(e.target.value as Exclude<Role, 'owner'>)}
                      className="input h-9 w-36 text-xs"
                    >
                      <option value="member">Member</option>
                      <option value="mapmaker">Mapmaker</option>
                      <option value="admin">Admin</option>
                    </select>
                    <button type="button" onClick={handleCreateInvite} className="btn-gold h-9 flex-1 text-xs">
                      <IconPlus size={15} />
                      Buat & Salin Link Undangan
                    </button>
                  </div>
                  {invites.length > 0 && (
                    <div className="space-y-1.5 pt-1">
                      {invites.map((inv) => (
                        <div
                          key={inv.id}
                          className="flex items-center justify-between gap-2 rounded-lg border border-line-soft bg-ink-900 px-2.5 py-1.5 text-[11px]"
                        >
                          <span className="truncate font-mono text-fog-200">/invite/{inv.code}</span>
                          <div className="flex shrink-0 items-center gap-1.5">
                            <RoleBadge role={inv.role} />
                            <button
                              type="button"
                              aria-label="Salin undangan"
                              onClick={() => {
                                void navigator.clipboard?.writeText(inv.url);
                                notify('Link disalin!', 'mint');
                              }}
                              className="p-1 text-fog-400 hover:text-fog-50"
                            >
                              <IconCopy size={13} />
                            </button>
                            <button
                              type="button"
                              aria-label="Cabut undangan"
                              onClick={() => void handleRevokeInvite(inv.id)}
                              className="p-1 text-rose-400 hover:opacity-80"
                            >
                              <IconTrash size={13} />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Members table */}
              <div className="card overflow-x-auto p-5">
                <h2 className="mb-3 text-sm font-bold text-fog-50">
                  Daftar Anggota ({members.length})
                </h2>
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-line-soft text-fog-400">
                    <tr>
                      <th className="pb-2 font-medium">Nama</th>
                      <th className="pb-2 font-medium">Peran</th>
                      <th className="pb-2 font-medium">Meja / Label</th>
                      <th className="pb-2 text-right font-medium">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line-soft">
                    {members.map((m) => (
                      <tr key={m.userId}>
                        <td className="py-3 pr-3">
                          <div className="flex items-center gap-2.5">
                            <PixelAvatarBadge appearance={m.avatar} size={32} />
                            <div>
                              <div className="font-semibold text-fog-50">{m.name}</div>
                              <div className="text-[11px] text-fog-400">{m.email ?? '-'}</div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 pr-3">
                          {m.role === 'owner' ? (
                            <RoleBadge role="owner" />
                          ) : (
                            <select
                              aria-label={`Peran ${m.name}`}
                              value={m.role}
                              onChange={(e) =>
                                void handleRoleChange(m.userId, e.target.value as Exclude<Role, 'owner'>)
                              }
                              className="input h-8 w-32 text-xs"
                            >
                              <option value="admin">Admin</option>
                              <option value="mapmaker">Mapmaker</option>
                              <option value="member">Member</option>
                              <option value="guest">Guest</option>
                            </select>
                          )}
                        </td>
                        <td className="py-3 pr-3">
                          <input
                            defaultValue={m.deskLabel ?? ''}
                            placeholder="Contoh: Pod Eng #3"
                            onBlur={(e) => void handleDeskChange(m.userId, e.target.value)}
                            className="input h-8 w-44 text-xs"
                          />
                        </td>
                        <td className="py-3 text-right">
                          {m.role !== 'owner' && (
                            <button
                              type="button"
                              onClick={() => void handleRemoveMember(m)}
                              className="rounded-lg p-1.5 text-rose-400 hover:bg-rose-400/10"
                              aria-label={`Hapus ${m.name}`}
                            >
                              <IconTrash size={15} />
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === 'security' && (
            <div className="grid gap-5 md:grid-cols-2">
              <div className="card space-y-5 p-5">
                <h2 className="text-sm font-bold text-fog-50">Akses Tamu & Keamanan</h2>
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <div className="text-xs font-semibold text-fog-50">Izinkan Guest Tanpa Login</div>
                    <div className="text-[11px] text-fog-400">
                      Tamu cukup memasukkan nama lewat /room/{ws.slug}.
                    </div>
                  </div>
                  <ToggleSwitch
                    label="Izinkan Guest Tanpa Login"
                    checked={ws.settings.allowGuests}
                    onChange={(next) =>
                      void patchSettings({ allowGuests: next }, 'Akses tamu diperbarui.')
                    }
                  />
                </div>

                <div className="flex items-center justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-fog-50">
                      Guest Check-In Approval
                      {!ws.limits.guestCheckinApproval && (
                        <span className="rounded bg-gold-400/15 px-1.5 py-0.5 text-[10px] text-gold-300">
                          Pro
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-fog-400">
                      Tamu memilih rekan yang dituju sebelum diizinkan masuk.
                    </div>
                  </div>
                  <ToggleSwitch
                    label="Guest Check-In Approval"
                    checked={ws.settings.guestCheckinEnabled}
                    onChange={(next) =>
                      void patchSettings({ guestCheckinEnabled: next }, 'Guest Check-In diperbarui.')
                    }
                  />
                </div>

                <div className="space-y-2 border-t border-line-soft pt-4">
                  <div className="text-xs font-semibold text-fog-50">
                    Password Ruangan ({ws.settings.hasPassword ? 'Aktif' : 'Belum diatur'})
                  </div>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (passwordInput.length < 4) return;
                      void patchSettings({ password: passwordInput }, 'Password ruangan disimpan.');
                      setPasswordInput('');
                    }}
                    className="flex gap-2"
                  >
                    <input
                      type="password"
                      minLength={4}
                      value={passwordInput}
                      onChange={(e) => setPasswordInput(e.target.value)}
                      placeholder="Setel password baru (min. 4 karakter)"
                      className="input h-9 text-xs"
                    />
                    <button type="submit" className="btn-gold h-9 shrink-0 text-xs">
                      Simpan
                    </button>
                    {ws.settings.hasPassword && (
                      <button
                        type="button"
                        onClick={() => void patchSettings({ password: null }, 'Password dihapus.')}
                        className="btn-ghost h-9 shrink-0 text-xs text-rose-400"
                      >
                        Hapus
                      </button>
                    )}
                  </form>
                </div>
              </div>

              <div className="card space-y-4 p-5">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-fog-50">Whitelist Domain Email</h2>
                  {!ws.limits.domainWhitelist && (
                    <span className="inline-flex items-center gap-1 rounded bg-gold-400/15 px-2 py-0.5 text-[10px] font-semibold text-gold-300">
                      <IconLock size={11} /> Pro Team
                    </span>
                  )}
                </div>
                <p className="text-xs text-fog-400">
                  Batasi agar hanya email dari domain perusahaan Anda yang dapat menerima undangan.
                </p>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const dom = domainInput.trim().toLowerCase();
                    if (!dom) return;
                    void patchSettings(
                      { allowedDomains: [...ws.settings.allowedDomains, dom] },
                      `Domain ${dom} ditambahkan.`,
                    );
                    setDomainInput('');
                  }}
                  className="flex gap-2"
                >
                  <input
                    value={domainInput}
                    onChange={(e) => setDomainInput(e.target.value)}
                    placeholder="Contoh: perusahaan.com"
                    className="input h-9 text-xs"
                  />
                  <button type="submit" className="btn-gold h-9 shrink-0 text-xs">
                    Tambah
                  </button>
                </form>

                <div className="flex flex-wrap gap-2">
                  {ws.settings.allowedDomains.map((d) => (
                    <span
                      key={d}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-ink-900 px-2.5 py-1 text-xs text-fog-200"
                    >
                      @{d}
                      <button
                        type="button"
                        onClick={() =>
                          void patchSettings(
                            { allowedDomains: ws.settings.allowedDomains.filter((x) => x !== d) },
                            `Domain ${d} dihapus.`,
                          )
                        }
                        className="text-fog-500 hover:text-rose-400"
                      >
                        ✕
                      </button>
                    </span>
                  ))}
                  {ws.settings.allowedDomains.length === 0 && (
                    <span className="text-xs text-fog-500">
                      Belum ada batasan domain (semua email diizinkan).
                    </span>
                  )}
                </div>
              </div>
            </div>
          )}

          {tab === 'layout' && (
            <div className="grid gap-5 lg:grid-cols-12">
              <div className="card p-5 lg:col-span-5 space-y-4">
                <h2 className="text-sm font-bold text-fog-50">
                  Daftar Lantai ({floors.length} / {ws.limits.maxFloors ?? '∞'})
                </h2>
                <div className="space-y-2">
                  {floors.map((f) => (
                    <div
                      key={f.id}
                      className="flex items-center justify-between rounded-xl border border-line bg-ink-900 px-3 py-2.5 text-xs"
                    >
                      <span className="font-semibold text-fog-50">{f.name}</span>
                      <span className="text-[11px] text-fog-400">Index #{f.floorIndex}</span>
                    </div>
                  ))}
                </div>

                <form onSubmit={handleAddFloor} className="flex gap-2 pt-2">
                  <input
                    value={newFloorName}
                    onChange={(e) => setNewFloorName(e.target.value)}
                    placeholder="Nama lantai baru (mis. Lt. 2)"
                    className="input h-9 text-xs"
                  />
                  <button type="submit" className="btn-gold h-9 shrink-0 text-xs">
                    Tambah
                  </button>
                </form>

                <div className="border-t border-line-soft pt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleResetBasicLayout}
                    className="btn-ghost h-9 text-xs"
                  >
                    Reset ke Basic Layout
                  </button>
                </div>
              </div>

              <div className="card p-5 lg:col-span-7 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-fog-50">Pratinjau Lantai 1 (Basic Layout)</h2>
                  <span className="rounded bg-gold-400/15 px-2 py-0.5 text-[11px] font-semibold text-gold-300">
                    Studio Mapmaker — Fase 4
                  </span>
                </div>
                {floorMap && <HeartbeatPreview map={floorMap} />}
              </div>
            </div>
          )}

          {tab === 'plan' && (
            <div className="space-y-5">
              <div className="grid gap-4 md:grid-cols-3">
                {PLAN_ORDER.map((pid) => {
                  const p = PLANS[pid];
                  const active = ws.planId === pid;
                  return (
                    <div
                      key={pid}
                      className={`card card-hover flex flex-col justify-between p-5 ${
                        active ? 'glow-gold bg-ink-800/95' : ''
                      }`}
                    >
                      <div className="space-y-3">
                        <div className="flex items-center justify-between">
                          <h3 className="text-base font-bold text-fog-50">{p.name}</h3>
                          {active && (
                            <span className="rounded-full bg-gold-400 px-2.5 py-0.5 text-[10px] font-bold text-ink-950">
                              Aktif
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-fog-400">{p.tagline}</p>
                        <ul className="space-y-1.5 pt-2 text-xs text-fog-200">
                          <li className="flex items-center gap-1.5">
                            <IconCheck size={14} className="text-mint-400" />
                            {p.limits.maxMembers ?? 'Unlimited'} karyawan •{' '}
                            {p.limits.maxGuestsConcurrent ?? 'Unlimited'} tamu
                          </li>
                          <li className="flex items-center gap-1.5">
                            <IconCheck size={14} className="text-mint-400" />
                            {p.limits.maxFloors ?? 'Unlimited'} lantai •{' '}
                            {p.limits.maxPrivateZones ?? 'Unlimited'} ruang privat
                          </li>
                          <li className="flex items-center gap-1.5">
                            <IconCheck size={14} className="text-mint-400" />
                            Video {p.limits.videoQuality} •{' '}
                            {p.limits.mapmakerLevel === 'basic' ? 'Mapmaker Basic' : 'Full Mapmaker'}
                          </li>
                          <li className="flex items-center gap-1.5">
                            <IconCheck size={14} className="text-mint-400" />
                            {p.limits.domainWhitelist
                              ? 'Guest Check-In & Domain Whitelist'
                              : 'Akses link & password dasar'}
                          </li>
                        </ul>
                      </div>

                      <button
                        type="button"
                        disabled={active}
                        onClick={() => void handleChangePlan(pid)}
                        className={`mt-5 w-full text-xs ${active ? 'btn-ghost' : 'btn-gold'}`}
                      >
                        {active ? 'Paket Saat Ini' : `Gunakan ${p.name}`}
                      </button>
                    </div>
                  );
                })}
              </div>
              <p className="text-xs text-fog-500">
                Mode pengembangan: pergantian paket aktif instan untuk menguji seluruh batasan kuota
                & feature gating sebelum integrasi payment gateway.
              </p>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}

function KpiCard({
  label,
  value,
  sub,
  tone,
}: {
  label: string;
  value: string;
  sub: string;
  tone: 'mint' | 'gold' | 'cyan' | 'fog';
}) {
  const accent =
    tone === 'mint'
      ? 'text-mint-400'
      : tone === 'gold'
        ? 'text-gold-300'
        : tone === 'cyan'
          ? 'text-cyan-400'
          : 'text-fog-50';

  return (
    <div className="card p-4 space-y-1">
      <div className="text-[11px] font-medium text-fog-400">{label}</div>
      <div className={`text-xl font-bold tracking-tight ${accent}`}>{value}</div>
      <div className="text-[11px] text-fog-500">{sub}</div>
    </div>
  );
}

function HeartbeatPreview({
  map,
  heartbeat,
}: {
  map: MapData;
  heartbeat?: WorkspaceHeartbeatResponse | null;
}) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const liveDots =
      heartbeat && heartbeat.peers.length > 0
        ? heartbeat.peers
            .filter((p) => p.floorIndex === 0)
            .map((p) => ({
              x: p.x,
              y: p.y,
              color:
                p.focusEndsAt && p.focusEndsAt > Date.now()
                  ? '#f5b942'
                  : p.zoneId === 'zone_sprint_alpha'
                    ? '#4fd1e8'
                    : '#34d399',
            }))
        : [];
    drawMapPreview(c, map, liveDots);
  }, [map, heartbeat]);

  const highlightZones = map.zones
    .filter((z) => z.kind === 'private' || z.kind === 'focus' || z.kind === 'lounge')
    .slice(0, 3);

  return (
    <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-ink-950 shadow-inner">
      <canvas ref={ref} width={880} height={560} className="block w-full aspect-[44/28] pixelated" />
      {/* Translucent floating zone occupancy pills overlaid cleanly over map edges */}
      <div className="pointer-events-none absolute inset-x-3 bottom-3 flex flex-wrap gap-2">
        {highlightZones.map((z) => {
          const occ = heartbeat?.zoneCounts[z.id] ?? 0;
          return (
            <span
              key={z.id}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/12 bg-ink-900/85 px-2.5 py-1 text-[11px] font-semibold text-fog-50 backdrop-blur-md"
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  z.kind === 'private'
                    ? 'bg-cyan-400'
                    : z.kind === 'focus'
                      ? 'bg-gold-400'
                      : 'bg-mint-400'
                }`}
              />
              <span>{z.name}</span>
              <span className="font-mono text-gold-300">{occ}</span>
            </span>
          );
        })}
      </div>
    </div>
  );
}
