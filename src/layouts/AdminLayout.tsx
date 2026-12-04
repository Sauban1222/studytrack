import { useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  BarChart2,
  Bell,
  BookOpen,
  CheckSquare,
  Cpu,
  FolderKanban,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  Shield,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';

const ADMIN_NAV = [
  { to: '/admin/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/admin/students', label: 'Students', icon: Users },
  { to: '/admin/books', label: 'Book Monitor', icon: BookOpen },
  { to: '/admin/subjects', label: 'Subjects', icon: FolderKanban },
  { to: '/admin/ai-management', label: 'AI Usage & Quotas', icon: Cpu },
  { to: '/admin/quiz-management', label: 'Quiz Oversight', icon: CheckSquare },
  { to: '/admin/activity', label: 'Student Activity', icon: Activity },
  { to: '/admin/reports', label: 'Reports & Export', icon: BarChart2 },
  { to: '/admin/notifications', label: 'Notifications', icon: Bell },
  { to: '/admin/settings', label: 'Platform Settings', icon: Settings },
];

export default function AdminLayout() {
  const { user, profile, isSuperAdmin, signOut } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);

  const currentItem =
    ADMIN_NAV.find((i) => location.pathname.startsWith(i.to)) || ADMIN_NAV[0];

  const handleLogout = async () => {
    await signOut();
    navigate('/login?mode=admin', { replace: true });
  };

  const renderLinks = (close?: boolean) => (
    <div className="space-y-0.5">
      {ADMIN_NAV.map((item) => {
        const Icon = item.icon;
        return (
          <NavLink
            key={item.to}
            to={item.to}
            onClick={close ? () => setMobileOpen(false) : undefined}
            className={({ isActive }) =>
              `flex items-center gap-3 px-3 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                isActive
                  ? 'bg-indigo-50 text-indigo-800'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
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
      <aside className="hidden lg:flex lg:flex-col w-64 bg-white border-r border-slate-200 shrink-0">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <Link
            to="/admin/dashboard"
            className="font-display text-base font-bold tracking-tight text-slate-900"
          >
            StudyGenius AI
          </Link>
          <span className="text-[11px] font-semibold uppercase tracking-wide text-indigo-700">
            Admin
          </span>
        </div>

        <nav className="flex-1 p-3 overflow-y-auto">
          <p className="px-3 mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Administration
          </p>
          {renderLinks()}

          {isSuperAdmin && (
            <div className="mt-5 pt-4 border-t border-slate-200">
              <p className="px-3 mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Governance
              </p>
              <Link
                to="/super-admin/dashboard"
                className="flex items-center gap-3 px-3 py-2 text-sm font-medium text-slate-800 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors"
              >
                <Shield className="w-4 h-4 text-indigo-700 shrink-0" />
                <span>Super Admin Console</span>
              </Link>
            </div>
          )}
        </nav>

        <div className="p-4 border-t border-slate-200 space-y-3">
          <div>
            <p className="text-sm font-medium text-slate-900 truncate">
              {profile?.fullName || user?.displayName || 'Administrator'}
            </p>
            <p className="text-xs text-slate-500 truncate">{profile?.email || user?.email}</p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:text-rose-700 hover:border-rose-200 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Logout
          </button>
        </div>
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-900/40" onClick={() => setMobileOpen(false)} />
          <aside className="relative w-64 max-w-[82vw] bg-white h-full border-r border-slate-200 flex flex-col z-10">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <span className="font-display text-base font-bold text-slate-900">Admin Console</span>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="p-1 text-slate-500 cursor-pointer"
                aria-label="Close navigation"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 overflow-y-auto">{renderLinks(true)}</nav>
            <div className="p-4 border-t border-slate-200">
              <button
                type="button"
                onClick={handleLogout}
                className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg cursor-pointer"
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
              <span>Admin Console</span>
              <span aria-hidden="true">/</span>
              <span className="font-semibold text-slate-900 truncate">{currentItem.label}</span>
            </div>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            {isSuperAdmin && (
              <Link
                to="/super-admin/dashboard"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-900 bg-slate-100 border border-slate-200 rounded-lg hover:bg-slate-200"
              >
                <Shield className="w-3.5 h-3.5 text-indigo-700" />
                Super Admin
              </Link>
            )}
            <Link
              to="/admin/students?create=1"
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-indigo-700 rounded-lg hover:bg-indigo-800"
            >
              + Add Student
            </Link>
          </div>
        </header>

        <main className="flex-1 p-6 lg:p-8 max-w-7xl w-full mx-auto space-y-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
