import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { PLANS, PLAN_ORDER, createBasicLayout } from '@playworks/shared';
import { drawMapPreview, type PreviewDot } from '../../engine/preview';
import { useAuthStore } from '../../lib/auth';
import { BrandMark } from '../../components/ui/Primitives';
import {
  IconArrowUpRight,
  IconCheck,
  IconLock,
  IconPulse,
  IconSparkle,
  IconTimer,
} from '../../components/ui/Icons';

const formatIdr = (v: number | null) => {
  if (v === null) return 'Kustom';
  if (v === 0) return 'Gratis';
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(v);
};

export function LandingPage() {
  const navigate = useNavigate();
  const { user, googleEnabled, devLoginEnabled, loaded, refresh, devLogin } = useAuthStore();
  const previewRef = useRef<HTMLCanvasElement | null>(null);
  const basicMap = useMemo(() => createBasicLayout(), []);

  const [devName, setDevName] = useState('');
  const [devBusy, setDevBusy] = useState(false);
  const [devError, setDevError] = useState<string | null>(null);
  const [roomSlug, setRoomSlug] = useState('');

  useEffect(() => {
    if (!loaded) void refresh();
  }, [loaded, refresh]);

  // Animated living preview of the real Basic Layout in the hero
  useEffect(() => {
    const c = previewRef.current;
    if (!c) return;
    let raf = 0;
    const baseDots = [
      { x: 6, y: 12, r: 0.3, phase: 0, color: '#f5b942' },
      { x: 7, y: 12, r: 0.2, phase: 1.5, color: '#f5b942' },
      { x: 31, y: 9.5, r: 0.7, phase: 0.5, color: '#34d399' },
      { x: 33, y: 10.5, r: 0.6, phase: 2.1, color: '#34d399' },
      { x: 36, y: 9.5, r: 0.5, phase: 3.4, color: '#4fd1e8' },
      { x: 9, y: 21.5, r: 0.8, phase: 1.1, color: '#34d399' },
      { x: 21.5, y: 15, r: 2.4, phase: 0.8, color: '#34d399' },
    ];

    const render = (ts: number) => {
      const t = ts * 0.001;
      const dots: PreviewDot[] = baseDots.map((d) => ({
        x: d.x + Math.cos(t * 0.8 + d.phase) * d.r,
        y: d.y + Math.sin(t * 0.65 + d.phase) * d.r,
        color: d.color,
      }));
      drawMapPreview(c, basicMap, dots);
      raf = requestAnimationFrame(render);
    };
    raf = requestAnimationFrame(render);
    return () => cancelAnimationFrame(raf);
  }, [basicMap]);

  async function handleDevLogin(e: React.FormEvent) {
    e.preventDefault();
    if (devName.trim().length < 2) {
      setDevError('Masukkan nama minimal 2 karakter.');
      return;
    }
    setDevBusy(true);
    setDevError(null);
    try {
      await devLogin(devName.trim());
      navigate('/dashboard');
    } catch (err) {
      setDevError(err instanceof Error ? err.message : 'Gagal masuk.');
    } finally {
      setDevBusy(false);
    }
  }

  function handleJoinSlug(e: React.FormEvent) {
    e.preventDefault();
    const clean = roomSlug.trim().toLowerCase().replace(/[^a-z0-9-]/g, '');
    if (clean) navigate(`/room/${clean}`);
  }

  return (
    <div className="relative min-h-full text-fog-50">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[620px] grid-backdrop opacity-40 [mask-image:linear-gradient(to_bottom,black,transparent)]" />

      {/* Translucent Sticky Header */}
      <header className="sticky top-0 z-30 border-b border-white/6 bg-ink-900/75 backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-3.5">
          <BrandMark />
          <nav className="flex items-center gap-5 text-sm">
            <a
              href="#fitur"
              className="hidden text-fog-400 transition-colors hover:text-fog-50 sm:inline"
            >
              Fitur
            </a>
            <a
              href="#paket"
              className="hidden text-fog-400 transition-colors hover:text-fog-50 sm:inline"
            >
              Paket
            </a>
            {user ? (
              <Link to="/dashboard" className="btn-gold h-9 px-4 text-xs">
                Buka Dashboard
                <IconArrowUpRight size={15} />
              </Link>
            ) : googleEnabled ? (
              <a href="/api/auth/google?redirect=/dashboard" className="btn-gold h-9 px-4 text-xs">
                Masuk dengan Google
              </a>
            ) : (
              <a href="#mulai" className="btn-gold h-9 px-4 text-xs">
                Buat Kantor Gratis
              </a>
            )}
          </nav>
        </div>
      </header>

      {/* Editorial Hero */}
      <section className="relative mx-auto grid max-w-6xl items-center gap-10 px-5 pb-20 pt-10 lg:grid-cols-12 lg:pt-14">
        <div className="space-y-6 lg:col-span-5 animate-fade-up" id="mulai">
          <div className="space-y-3">
            <div className="eyebrow">Obsidian Emerald • 2D Spatial Workspace</div>
            <h1 className="text-4xl font-bold leading-[1.1] tracking-tight text-fog-50 sm:text-5xl">
              Kantor virtual 2D yang ringan dan terasa hidup.
            </h1>
            <p className="text-base leading-relaxed text-fog-400">
              Hadirkan kembali obrolan spontan, ruang rapat privat berkunci, dan sesi Co-Focus
              Pomodoro dalam dunia pixel-art 60 FPS tanpa membebani laptop tim Anda.
            </p>
          </div>

          {user ? (
            <div className="flex flex-wrap gap-3">
              <Link to="/dashboard" className="btn-gold h-11 px-5">
                Buka Dashboard ({user.name})
                <IconArrowUpRight size={16} />
              </Link>
            </div>
          ) : (
            <div className="island space-y-4 p-5">
              {googleEnabled && (
                <a href="/api/auth/google?redirect=/dashboard" className="btn-gold h-11 w-full">
                  Masuk dengan Google untuk Buat Kantor
                </a>
              )}

              {devLoginEnabled && (
                <form onSubmit={handleDevLogin} className="space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-fog-200">Masuk Cepat Pembuat Kantor</span>
                    <span className="chip text-[10px] text-gold-300">Mode Lokal</span>
                  </div>
                  <div className="flex gap-2">
                    <input
                      value={devName}
                      onChange={(e) => setDevName(e.target.value)}
                      placeholder="Nama Anda (mis. Arif Kurniawan)"
                      className="input"
                      minLength={2}
                      required
                    />
                    <button type="submit" disabled={devBusy} className="btn-gold shrink-0 px-5">
                      {devBusy ? '...' : 'Mulai'}
                    </button>
                  </div>
                  {devError && <p className="text-xs text-rose-400">{devError}</p>}
                </form>
              )}

              <div className="border-t border-white/8 pt-3.5">
                <form onSubmit={handleJoinSlug} className="flex items-center gap-2">
                  <input
                    value={roomSlug}
                    onChange={(e) => setRoomSlug(e.target.value)}
                    placeholder="Punya kode ruangan? ketik slug..."
                    className="input h-9 text-xs"
                  />
                  <button type="submit" className="btn-ghost h-9 shrink-0 px-3.5 text-xs">
                    Masuk Tamu
                  </button>
                </form>
              </div>
            </div>
          )}

          {/* Crisp technical proof points */}
          <div className="grid grid-cols-3 gap-3 border-t border-white/8 pt-5 text-xs">
            <div>
              <div className="font-pixel text-sm text-gold-300">60 FPS</div>
              <div className="mt-0.5 text-[11px] text-fog-400">Custom Canvas 2D</div>
            </div>
            <div>
              <div className="font-pixel text-sm text-mint-400">SFU</div>
              <div className="mt-0.5 text-[11px] text-fog-400">LiveKit Audio Spasial</div>
            </div>
            <div>
              <div className="font-pixel text-sm text-cyan-400">~147 KB</div>
              <div className="mt-0.5 text-[11px] text-fog-400">Bundle Super Ringan</div>
            </div>
          </div>
        </div>

        {/* Interactive Live Office Showcase */}
        <div className="lg:col-span-7 animate-fade-up">
          <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-ink-850 shadow-[0_32px_70px_-24px_rgba(0,0,0,0.85)]">
            <div className="flex items-center justify-between border-b border-white/6 bg-ink-900/70 px-4 py-2.5 text-xs">
              <div className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full bg-rose-400/80" />
                <span className="h-2.5 w-2.5 rounded-full bg-gold-400/80" />
                <span className="h-2.5 w-2.5 rounded-full bg-mint-400/80" />
                <span className="ml-2 font-semibold text-fog-200">
                  Basic Layout • Lantai 1
                </span>
              </div>
              <div className="chip text-[10px]">
                <span className="h-1.5 w-1.5 rounded-full bg-mint-400" />7 Rekan Aktif
              </div>
            </div>

            <div className="relative aspect-[44/28] w-full bg-ink-950">
              <canvas
                ref={previewRef}
                width={880}
                height={560}
                className="block h-full w-full pixelated"
              />
              {/* Floating HUD Callouts matching our 2D office aesthetic */}
              <div className="pointer-events-none absolute left-3 top-3 flex items-center gap-1.5 rounded-xl border border-gold-400/35 bg-ink-900/85 px-2.5 py-1 text-[10px] font-semibold text-gold-300 backdrop-blur-md">
                <IconTimer size={12} />
                <span>Co-Focus Pods • 18:24</span>
              </div>
              <div className="pointer-events-none absolute right-3 top-3 flex items-center gap-1.5 rounded-xl border border-cyan-400/35 bg-ink-900/85 px-2.5 py-1 text-[10px] font-semibold text-cyan-400 backdrop-blur-md">
                <IconLock size={12} />
                <span>Ruang Sprint Alpha • Privat</span>
              </div>
              <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-2 whitespace-nowrap rounded-xl border border-white/10 bg-ink-900/85 px-3 py-1.5 text-[10px] text-fog-200 backdrop-blur-md">
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-mint-400" />
                <span>Tekan Space untuk Emote • F untuk Fokus • ⌘K Lompat Zona</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Unique Features */}
      <section id="fitur" className="mx-auto max-w-6xl border-t border-white/6 px-5 py-18">
        <div className="mb-10 max-w-xl space-y-2">
          <div className="eyebrow">Mengapa PlayWorks</div>
          <h2 className="text-2xl font-bold text-fog-50 sm:text-3xl">
            Dirancang agar tim betah bekerja bersama setiap hari
          </h2>
          <p className="text-sm text-fog-400">
            Bukan sekadar peta meeting — PlayWorks membawa ritme kerja tim ke ruang 2D yang hangat.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <FeatureCard
            accent="gold"
            icon={<IconTimer size={20} />}
            title="Co-Focus Pomodoro Aura"
            desc="Aktifkan sesi fokus 25 menit di meja Anda — muncul cincin aura hangat & mode senyap agar tim tahu Anda sedang deep work."
          />
          <FeatureCard
            accent="cyan"
            icon={<IconLock size={20} />}
            title="Ruang Privat & Kunci"
            desc="Masuk Ruang Sprint untuk isolasi audio penuh lewat LiveKit SFU. Kunci pintu untuk rapat sensitif dan kelola akses tamu."
          />
          <FeatureCard
            accent="mint"
            icon={<IconSparkle size={20} />}
            title="Emote Radial & Suasana Hidup"
            desc="Tekan Space untuk lambaian, ajakan kopi, atau selebrasi deploy ber-confetti, lengkap dengan cahaya jendela & ambient Lo-Fi."
          />
          <FeatureCard
            accent="gold"
            icon={<IconPulse size={20} />}
            title="Dashboard & Kontrol Kuota"
            desc="Atur kapasitas karyawan, peran tim, keamanan tamu, dan pantau Live Office Heartbeat dari satu Command Center."
          />
        </div>
      </section>

      {/* Pricing Tiers from Shared PLANS */}
      <section id="paket" className="mx-auto max-w-6xl border-t border-white/6 px-5 py-18">
        <div className="mb-10 max-w-xl space-y-2">
          <div className="eyebrow">Paket & Harga Transparan</div>
          <h2 className="text-2xl font-bold text-fog-50 sm:text-3xl">
            Mulai gratis, bertumbuh sesuai ukuran tim
          </h2>
          <p className="text-sm text-fog-400">
            Seluruh paket sudah termasuk Basic Layout siap pakai dan tamu tanpa wajib login.
          </p>
        </div>

        <div className="grid gap-5 md:grid-cols-3">
          {PLAN_ORDER.map((pid) => {
            const p = PLANS[pid];
            const featured = pid === 'pro';
            return (
              <div
                key={p.id}
                className={`card card-hover flex flex-col justify-between p-6 ${
                  featured ? 'glow-gold bg-ink-800/95' : ''
                }`}
              >
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-lg font-bold text-fog-50">{p.name}</h3>
                    {featured && (
                      <span className="rounded-full border border-gold-400/40 bg-gold-400/15 px-2.5 py-0.5 text-[11px] font-bold text-gold-300">
                        Populer
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-fog-400">{p.tagline}</p>
                  <div className="border-y border-white/6 py-3">
                    <span className="text-3xl font-bold tracking-tight text-fog-50">
                      {formatIdr(p.priceMonthlyIdr)}
                    </span>
                    {p.priceMonthlyIdr !== null && p.priceMonthlyIdr > 0 && (
                      <span className="text-xs text-fog-400"> / seat / bulan</span>
                    )}
                  </div>

                  <ul className="space-y-2.5 pt-1 text-xs text-fog-200">
                    <PlanLine text={`${p.limits.maxMembers ?? 'Unlimited'} karyawan terdaftar`} />
                    <PlanLine
                      text={
                        p.limits.maxGuestsConcurrent !== null
                          ? `Hingga ${p.limits.maxGuestsConcurrent} tamu online`
                          : 'Unlimited tamu online'
                      }
                    />
                    <PlanLine text={`${p.limits.maxFloors ?? 'Unlimited'} lantai kantor`} />
                    <PlanLine text={`${p.limits.maxPrivateZones ?? 'Unlimited'} ruang rapat privat`} />
                    <PlanLine
                      text={
                        p.limits.mapmakerLevel === 'basic'
                          ? 'Basic Layout + edit zona dasar'
                          : 'Full PlayWorks Studio Mapmaker'
                      }
                    />
                    <PlanLine
                      text={
                        p.limits.domainWhitelist
                          ? 'Guest Check-In & Domain Whitelist'
                          : 'Akses link & password ruangan'
                      }
                    />
                  </ul>
                </div>

                <div className="mt-6">
                  <a
                    href={user ? '/dashboard' : '#mulai'}
                    className={featured ? 'btn-gold w-full' : 'btn-ghost w-full'}
                  >
                    {pid === 'business' ? 'Hubungi Kami' : 'Mulai Sekarang'}
                  </a>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <footer className="border-t border-white/6 py-8 text-center text-xs text-fog-500">
        PlayWorks Virtual Office • Ringan, real-time, dibangun dengan Canvas 2D + Hono + LiveKit SFU.
      </footer>
    </div>
  );
}

function FeatureCard({
  icon,
  title,
  desc,
  accent,
}: {
  icon: React.ReactNode;
  title: string;
  desc: string;
  accent: 'gold' | 'cyan' | 'mint';
}) {
  const iconCols =
    accent === 'gold'
      ? 'border-gold-400/25 bg-gold-400/10 text-gold-300'
      : accent === 'cyan'
        ? 'border-cyan-400/25 bg-cyan-400/10 text-cyan-400'
        : 'border-mint-400/25 bg-mint-400/10 text-mint-400';

  return (
    <div className="card card-hover space-y-3 p-5">
      <div className={`flex h-10 w-10 items-center justify-center rounded-xl border ${iconCols}`}>
        {icon}
      </div>
      <h3 className="text-sm font-bold text-fog-50">{title}</h3>
      <p className="text-xs leading-relaxed text-fog-400">{desc}</p>
    </div>
  );
}

function PlanLine({ text }: { text: string }) {
  return (
    <li className="flex items-center gap-2">
      <IconCheck size={14} className="shrink-0 text-mint-400" />
      <span>{text}</span>
    </li>
  );
}
