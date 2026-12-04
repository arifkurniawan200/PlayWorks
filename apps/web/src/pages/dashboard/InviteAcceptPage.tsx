import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { api, ApiClientError } from '../../lib/api';
import { useAuthStore } from '../../lib/auth';
import { BrandMark } from '../../components/ui/Primitives';

export function InviteAcceptPage() {
  const { code = '' } = useParams();
  const navigate = useNavigate();
  const { user, googleEnabled, devLoginEnabled, loaded, refresh, devLogin } = useAuthStore();

  const [devName, setDevName] = useState('');
  const [devEmail, setDevEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!loaded) void refresh();
  }, [loaded, refresh]);

  async function acceptNow() {
    setBusy(true);
    setError(null);
    try {
      const { workspace } = await api.invites.accept(code);
      navigate(`/room/${workspace.slug}`, { replace: true });
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Gagal menerima undangan.');
    } finally {
      setBusy(false);
    }
  }

  async function handleDevAccept(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await devLogin(devName.trim(), devEmail.trim() || undefined);
      const { workspace } = await api.invites.accept(code);
      navigate(`/room/${workspace.slug}`, { replace: true });
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Gagal bergabung.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-full items-center justify-center bg-ink-900 p-4">
      <div className="island w-full max-w-md space-y-5 p-6">
        <BrandMark />
        <div>
          <h1 className="text-xl font-bold text-fog-50">Undangan Kantor Virtual</h1>
          <p className="mt-1 text-xs text-fog-400">
            Anda diundang bergabung ke ruang kerja PlayWorks.
          </p>
        </div>

        {error && (
          <div className="rounded-xl border border-rose-400/40 bg-rose-400/10 px-3 py-2 text-xs text-rose-400">
            {error}
          </div>
        )}

        {user ? (
          <div className="space-y-3">
            <p className="text-xs text-fog-200">
              Masuk sebagai <strong className="text-fog-50">{user.name}</strong> ({user.email ?? 'dev'}).
            </p>
            <button type="button" disabled={busy} onClick={acceptNow} className="btn-gold w-full">
              {busy ? 'Bergabung...' : 'Terima Undangan & Masuk Kantor'}
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            {googleEnabled && (
              <a
                href={`/api/auth/google?redirect=${encodeURIComponent(`/invite/${code}`)}`}
                className="btn-gold w-full"
              >
                Masuk dengan Google & Terima Undangan
              </a>
            )}
            {devLoginEnabled && (
              <form onSubmit={handleDevAccept} className="space-y-2.5">
                <input
                  required
                  minLength={2}
                  value={devName}
                  onChange={(e) => setDevName(e.target.value)}
                  placeholder="Nama Anda"
                  className="input"
                />
                <input
                  type="email"
                  value={devEmail}
                  onChange={(e) => setDevEmail(e.target.value)}
                  placeholder="Email (opsional, untuk cek domain)"
                  className="input"
                />
                <button type="submit" disabled={busy} className="btn-gold w-full">
                  {busy ? 'Memproses...' : 'Masuk & Terima Undangan'}
                </button>
              </form>
            )}
          </div>
        )}

        <Link to="/" className="block text-center text-xs text-fog-400 hover:text-fog-50">
          ← Kembali ke Beranda
        </Link>
      </div>
    </div>
  );
}
