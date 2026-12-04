import { useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  FileSpreadsheet,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings2,
  Shield,
  UserCog,
  X,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';

const SUPER_ADMIN_NAV = [
  { to: '/super-admin/dashboard', label: 'System Overview', icon: LayoutDashboard },
  { to: '/super-admin/admins', label: 'Admin Accounts', icon: UserCog },
  { to: '/super-admin/permissions', label: 'Permissions Matrix', icon: KeyRound },
  { to: '/super-admin/system-settings', label: 'System & Schema', icon: Settings2 },
  { to: '/super-admin/audit-logs', label: 'Audit Logs', icon: FileSpreadsheet },
];

export default function SuperAdminLayout() {
  const { user, profile, signOut } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);

  const currentItem =
    SUPER_ADMIN_NAV.find((i) => location.pathname.startsWith(i.to)) || SUPER_ADMIN_NAV[0];

  const handleLogout = async () => {
    await signOut();
    navigate('/login?mode=admin', { replace: true });
  };

  const renderLinks = (close?: boolean) => (
    <div className="space-y-0.5">
      {SUPER_ADMIN_NAV.map((item) => {
        const Icon = item.icon;
        return (
          <NavLink
            key={item.to}
            to={item.to}
            onClick={close ? () => setMobileOpen(false) : undefined}
            className={({ isActive }) =>
              `flex items-center gap-3 px-3 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                isActive
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-300 hover:text-white hover:bg-slate-800'
              }`
            }
          >
            <Icon className="w-4 h-4 shrink-0" />
            <span className="truncate">{item.label}</span>
          </NavLink>
        );
      })}
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex">
      <aside className="hidden lg:flex lg:flex-col w-64 bg-slate-900 text-slate-100 shrink-0">
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
          <Link
            to="/super-admin/dashboard"
            className="font-display text-base font-bold tracking-tight text-white"
          >
            StudyGenius AI
          </Link>
          <span className="text-[10px] font-mono uppercase tracking-wider text-indigo-300">
            Super Admin
          </span>
        </div>

        <nav className="flex-1 p-3 overflow-y-auto">
          <p className="px-3 mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Root Governance
          </p>
          {renderLinks()}

          <div className="mt-6 pt-4 border-t border-slate-800">
            <p className="px-3 mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Operations
            </p>
            <Link
              to="/admin/dashboard"
              className="flex items-center gap-3 px-3 py-2 text-sm font-medium text-slate-300 rounded-lg hover:text-white hover:bg-slate-800 transition-colors"
            >
              <Shield className="w-4 h-4 text-indigo-400 shrink-0" />
              <span>Admin Operations</span>
            </Link>
          </div>
        </nav>

        <div className="p-4 border-t border-slate-800 space-y-3">
          <div>
            <p className="text-sm font-medium text-white truncate">
              {profile?.fullName || user?.displayName || 'Super Admin'}
            </p>
            <p className="text-xs text-slate-400 truncate">{profile?.email || user?.email}</p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-200 border border-slate-700 rounded-lg hover:bg-slate-800 hover:text-white cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Logout
          </button>
        </div>
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-950/60" onClick={() => setMobileOpen(false)} />
          <aside className="relative w-64 max-w-[82vw] bg-slate-900 text-slate-100 h-full flex flex-col z-10">
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
              <span className="font-display text-base font-bold text-white">Super Admin</span>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="p-1 text-slate-400 hover:text-white cursor-pointer"
                aria-label="Close navigation"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 overflow-y-auto">{renderLinks(true)}</nav>
            <div className="p-4 border-t border-slate-800">
              <button
                type="button"
                onClick={handleLogout}
                className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-200 border border-slate-700 rounded-lg cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                Logout
              </button>
            </div>
          </aside>
        </div>
      )}

      <div className="flex-1 flex flex-col min-w-0">
        <header className="bg-white border-b border-slate-200 px-6 py-3.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-1.5 rounded-lg border border-slate-200 text-slate-700 cursor-pointer"
              aria-label="Open navigation"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 text-sm text-slate-500 truncate">
              <span>Super Admin</span>
              <span aria-hidden="true">/</span>
              <span className="font-semibold text-slate-900 truncate">{currentItem.label}</span>
            </div>
          </div>

          <Link
            to="/admin/dashboard"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-indigo-800 bg-indigo-50 border border-indigo-200 rounded-lg hover:bg-indigo-100"
          >
            <Shield className="w-3.5 h-3.5" />
            Open Admin Portal
          </Link>
        </header>

        <main className="flex-1 p-6 lg:p-8 max-w-7xl w-full mx-auto space-y-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
