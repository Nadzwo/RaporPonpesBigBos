'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import type { StaffMember } from '@/types/db';
import {
  AttendanceIcon,
  HomeIcon,
  LogoutIcon,
  PatchIcon,
  SantriIcon,
  SettingsIcon
} from '@/components/Icons';

const ROLE_LABELS: Record<StaffMember['role'], string> = {
  admin: 'Admin',
  wali_pamong: 'Wali Pamong',
  guru: 'Guru / Pengajar'
};

const NAV_ITEMS = [
  { href: '/', label: 'Ringkasan', shortLabel: 'Ringkasan', Icon: HomeIcon },
  { href: '/absensi', label: 'Absensi & WA', shortLabel: 'Absensi', Icon: AttendanceIcon },
  { href: '/nambal', label: 'Nambal', shortLabel: 'Nambal', Icon: PatchIcon },
  { href: '/santri', label: 'Santri & Rapot', shortLabel: 'Rapot', Icon: SantriIcon },
  { href: '/pengaturan', label: 'Pengaturan', shortLabel: 'Atur', Icon: SettingsIcon }
];

export function AppShell({
  staff,
  children
}: {
  staff: StaffMember;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);

  function isActive(href: string) {
    if (href === '/') return pathname === '/';
    return pathname === href || pathname.startsWith(`${href}/`);
  }

  async function handleSignOut() {
    if (signingOut) return;
    setSigningOut(true);
    try {
      const supabase = createClient();
      await supabase.auth.signOut();
      router.push('/login');
      router.refresh();
    } catch {
      setSigningOut(false);
    }
  }

  return (
    <div className="min-h-dvh flex flex-col">
      <a href="#main-content" className="skip-link">
        Lewati ke konten utama
      </a>

      <header
        className="sticky top-0 z-40 bg-white/95 backdrop-blur-sm border-b border-[var(--border-soft)] shadow-[0_1px_2px_rgba(24,34,29,0.06)]"
        style={{ borderTop: '4px solid var(--green)' }}
      >
        <div className="ledger-container py-3 flex items-center justify-between gap-3">
          <Link href="/" className="flex items-center gap-3 min-w-0 no-underline text-inherit">
            <img
              src="/assets/logo_ponpes.png"
              alt="Logo Ponpes Bina Indonesia Gemilang"
              width={40}
              height={40}
              className="w-10 h-10 object-contain shrink-0"
            />
            <div className="min-w-0">
              <div
                className="font-bold text-base sm:text-lg leading-tight truncate text-[var(--ink)]"
                style={{ fontFamily: 'var(--font-serif)' }}
              >
                Ponpes BIG
              </div>
              <div className="text-xs text-[var(--ink-muted)] truncate">
                Monitoring Pengajian &amp; Rapot
              </div>
            </div>
          </Link>

          <nav aria-label="Navigasi utama" className="hidden md:flex items-center gap-1">
            {NAV_ITEMS.map(({ href, label, Icon }) => {
              const active = isActive(href);
              return (
                <Link
                  key={href}
                  href={href}
                  aria-current={active ? 'page' : undefined}
                  className={`inline-flex items-center gap-2 min-h-[44px] px-3 rounded-[6px] text-sm font-semibold no-underline transition-colors ${
                    active
                      ? 'bg-[var(--green-tint)] text-[var(--green-hover)]'
                      : 'text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]'
                  }`}
                >
                  <Icon size={18} />
                  <span>{label}</span>
                </Link>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <span className="sm:hidden text-xs font-semibold text-[var(--ink)] max-w-[96px] truncate">
              {staff.nama_singkat}
            </span>
            <div className="hidden sm:flex flex-col items-end leading-tight mr-1">
              <span className="text-sm font-semibold text-[var(--ink)]">{staff.nama_singkat}</span>
              <span className="badge-role mt-0.5">{ROLE_LABELS[staff.role]}</span>
            </div>
            <button
              type="button"
              disabled={signingOut}
              onClick={handleSignOut}
              className="btn-secondary px-3 text-sm"
              aria-label="Keluar dari akun"
              title="Keluar"
            >
              <LogoutIcon size={18} />
              <span className="hidden lg:inline">{signingOut ? 'Keluar...' : 'Keluar'}</span>
            </button>
          </div>
        </div>
      </header>

      <main id="main-content" tabIndex={-1} className="ledger-container app-main flex-1 outline-none">
        {children}
      </main>

      <nav aria-label="Navigasi bawah" className="mobile-bottom-nav">
        {NAV_ITEMS.map(({ href, shortLabel, Icon }) => {
          const active = isActive(href);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? 'page' : undefined}
              className="mobile-nav-item"
            >
              <Icon size={20} />
              <span>{shortLabel}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
