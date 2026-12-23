import { redirect } from 'next/navigation';
import { getCurrentStaff } from '@/lib/auth';
import { LoginButton } from '@/components/LoginButton';
import { PendingApproval } from '@/components/PendingApproval';

const ERROR_MESSAGES: Record<string, string> = {
  missing_code: 'Kode otentikasi Google tidak ditemukan. Silakan ulangi login.',
  oauth_failed: 'Login Google gagal diproses. Pastikan akun Anda aktif dan coba kembali.'
};

export default async function LoginPage({
  searchParams
}: {
  searchParams: Promise<{ error?: string; next?: string }>;
}) {
  const params = await searchParams;
  const { user, staff } = await getCurrentStaff();

  if (staff) {
    redirect('/');
  }

  if (user && !staff) {
    return <PendingApproval email={user.email || '(email tidak tersedia)'} />;
  }

  const errorMessage = params.error ? ERROR_MESSAGES[params.error] || 'Terjadi kendala saat login.' : '';

  return (
    <div className="min-h-dvh flex items-center justify-center p-4 bg-[var(--canvas)]">
      <main
        className="w-full max-w-md card-ledger p-6 sm:p-8"
        style={{ borderTop: '4px solid var(--green)' }}
      >
        <div className="flex flex-col items-center text-center mb-6">
          <img
            src="/assets/logo_ponpes.png"
            alt="Logo Pondok Pesantren Bina Indonesia Gemilang"
            width={88}
            height={88}
            fetchPriority="high"
            className="w-22 h-22 object-contain mb-4"
          />
          <h1 className="page-title">Rapot &amp; Pengajian Ponpes BIG</h1>
          <p className="page-subtitle mt-2">
            Pondok Pesantren Bina Indonesia Gemilang, Limo, Depok
          </p>
        </div>

        {errorMessage ? (
          <div
            role="alert"
            className="mb-4 p-3 rounded-[6px] text-sm font-medium bg-[var(--danger-bg)] text-[var(--danger-text)] border border-[var(--danger-text)]"
          >
            {errorMessage}
          </div>
        ) : null}

        <LoginButton nextPath={params.next || '/'} />

        <p className="mt-5 text-xs text-center text-[var(--ink-muted)] leading-relaxed">
          Masuk dengan akun Google Anda. Admin, Guru, dan Wali Pamong langsung diarahkan sesuai
          perannya; Wali Pamong baru dapat langsung memilih santri binaan.
        </p>
      </main>
    </div>
  );
}
