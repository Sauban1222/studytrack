import { useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  BarChart3,
  Bell,
  BookOpen,
  CalendarClock,
  CheckSquare,
  ClipboardCheck,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  MessageSquareText,
  RefreshCw,
  Settings,
  X,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { useStudyData } from '../hooks/useStudyData';

interface NavItem {
  to: string;
  label: string;
  icon: typeof LayoutDashboard;
  badgeCount?: number;
}

export default function StudentLayout() {
  const { user, profile, isAdmin, signOut } = useAuth();
  const { platformSettings, unreadNotificationsCount } = useStudyData();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const STUDENT_NAV: NavItem[] = [
    { to: '/student/dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { to: '/student/library', label: 'My Library', icon: BookOpen },
    { to: '/student/study-planner', label: 'Study Planner', icon: CalendarClock },
    { to: '/student/examinations', label: 'My Examinations', icon: GraduationCap },
    { to: '/student/test-preparation', label: 'AI Test Preparation', icon: ClipboardCheck },
    { to: '/student/quizzes', label: 'Quiz Center', icon: CheckSquare },
    { to: '/student/notes', label: 'My Notes', icon: FileText },
    { to: '/student/revision', label: 'Revision Center', icon: RefreshCw },
    { to: '/student/ai-assistant', label: 'AI Study Assistant', icon: MessageSquareText },
    { to: '/student/analytics', label: 'My Analytics', icon: BarChart3 },
    {
      to: '/student/notifications',
      label: 'Notifications',
      icon: Bell,
      badgeCount: unreadNotificationsCount,
    },
    { to: '/student/settings', label: 'Profile & Settings', icon: Settings },
  ];

  const isRouteEnabled = (to: string): boolean => {
    if (to.startsWith('/student/exam-paper')) return platformSettings.enableExamPaperBuilder;
    if (to.startsWith('/student/ai-assistant')) return platformSettings.enableAssistant;
    if (to.startsWith('/student/quizzes')) return platformSettings.enableQuizGenerator;
    if (to.startsWith('/student/notes') || to.startsWith('/student/test-preparation')) {
      return platformSettings.enableNotesGenerator;
    }
    if (to.startsWith('/student/study-planner') || to.startsWith('/student/timetable')) {
      return platformSettings.enableTimetableGenerator;
    }
    return true;
  };

  const isCurrentRouteEnabled = isRouteEnabled(location.pathname);

  const currentItem =
    STUDENT_NAV.find((item) => location.pathname.startsWith(item.to)) ||
    (location.pathname.startsWith('/student/exam-paper')
      ? { to: '/student/exam-paper', label: 'Exam Paper Builder', icon: FileSpreadsheet }
      : STUDENT_NAV[0]);

  const handleSignOut = async () => {
    await signOut();
    navigate('/login', { replace: true });
  };

  const renderNavLinks = (closeMobile?: boolean) => (
    <div className="space-y-0.5">
      {STUDENT_NAV.map((item) => {
        const Icon = item.icon;
        const enabled = isRouteEnabled(item.to);
        return (
          <NavLink
            key={item.to}
            to={item.to}
            onClick={closeMobile ? () => setMobileNavOpen(false) : undefined}
            className={({ isActive }) =>
              `flex items-center justify-between gap-2 px-3 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                isActive
                  ? 'bg-indigo-50 text-indigo-800'
                  : enabled
                    ? 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                    : 'text-slate-400 hover:bg-slate-50'
              }`
            }
          >
            <span className="flex items-center gap-3 min-w-0">
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </span>
            {typeof item.badgeCount === 'number' && item.badgeCount > 0 ? (
              <span className="text-[11px] font-mono tabular-nums font-semibold text-indigo-700 shrink-0">
                {item.badgeCount}
              </span>
            ) : !enabled ? (
              <span className="text-[10px] font-mono text-slate-400 shrink-0">Paused</span>
            ) : null}
          </NavLink>
        );
      })}
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col w-64 bg-white border-r border-slate-200 shrink-0">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <Link
            to="/student/dashboard"
            className="font-display text-base font-bold tracking-tight text-slate-900 whitespace-nowrap"
          >
            StudyGenius AI
          </Link>
          <span className="text-[11px] font-mono text-slate-500">
            {profile?.studentId || 'Student'}
          </span>
        </div>

        <nav className="flex-1 p-3 overflow-y-auto">
          <p className="px-3 mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Student Workspace
          </p>
          {renderNavLinks()}

          <div className="mt-4 pt-3 border-t border-slate-100">
            <NavLink
              to="/student/exam-paper"
              className={({ isActive }) =>
                `flex items-center gap-3 px-3 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-indigo-50 text-indigo-800'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                }`
              }
            >
              <FileSpreadsheet className="w-4 h-4 shrink-0" />
              <span className="truncate">Exam Paper Builder</span>
            </NavLink>
          </div>
        </nav>

        <div className="p-4 border-t border-slate-200 space-y-3">
          <div>
            <p className="text-sm font-medium text-slate-900 truncate">
              {profile?.fullName || user?.displayName || 'Student'}
            </p>
            <p className="text-xs text-slate-500 font-mono truncate">
              {profile?.username ? `@${profile.username}` : profile?.educationLevel || 'Workspace'}
            </p>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:text-rose-700 hover:border-rose-200 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Logout
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-900/40" onClick={() => setMobileNavOpen(false)} />
          <aside className="relative w-64 max-w-[82vw] bg-white h-full border-r border-slate-200 flex flex-col z-10">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <span className="font-display text-base font-bold text-slate-900">
                StudyGenius AI
              </span>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer"
                aria-label="Close navigation"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 overflow-y-auto">{renderNavLinks(true)}</nav>
            <div className="p-4 border-t border-slate-200">
              <button
                type="button"
                onClick={handleSignOut}
                className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                Logout
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="bg-white border-b border-slate-200 px-6 py-3.5 flex items-center justify-between gap-4 print:hidden">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-1.5 rounded-lg border border-slate-200 text-slate-700 cursor-pointer"
              aria-label="Open navigation"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 text-sm text-slate-500 truncate">
              <span>StudyGenius AI</span>
              <span aria-hidden="true">/</span>
              <span className="font-semibold text-slate-900 truncate">{currentItem.label}</span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {isAdmin && (
              <Link
                to="/admin/dashboard"
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-indigo-800 bg-indigo-50 border border-indigo-200 rounded-lg hover:bg-indigo-100 whitespace-nowrap"
              >
                Admin Console
              </Link>
            )}
            <Link
              to="/student/notifications"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap"
            >
              <Bell className="w-3.5 h-3.5 text-indigo-700" />
              <span className="font-mono tabular-nums">{unreadNotificationsCount}</span>
            </Link>
            <Link
              to="/student/library"
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-indigo-700 rounded-lg hover:bg-indigo-800 whitespace-nowrap"
            >
              Upload Book
            </Link>
          </div>
        </header>

        <main className="flex-1 p-6 lg:p-8 max-w-7xl w-full mx-auto space-y-6">
          {platformSettings.announcementEnabled && platformSettings.announcementMessage.trim() && (
            <div
              className={`rounded-xl border px-4 py-3 flex items-start gap-3 text-xs print:hidden ${
                platformSettings.announcementTone === 'critical'
                  ? 'bg-rose-50 border-rose-200 text-rose-900'
                  : platformSettings.announcementTone === 'warning'
                    ? 'bg-amber-50 border-amber-200 text-amber-900'
                    : 'bg-indigo-50 border-indigo-200 text-indigo-950'
              }`}
            >
              <Megaphone className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">
                  {platformSettings.announcementTitle.trim() || 'Platform Announcement'}
                </p>
                <p className="mt-0.5 opacity-90">{platformSettings.announcementMessage}</p>
              </div>
            </div>
          )}

          {profile?.accountStatus && profile.accountStatus !== 'active' && !isAdmin ? (
            <div className="bg-white border border-rose-200 rounded-xl p-8 max-w-lg mx-auto mt-10 text-center">
              <h2 className="font-display text-lg font-bold text-slate-900">
                Account Access Paused
              </h2>
              <p className="text-sm text-slate-600 mt-2">
                Your student workspace is currently {profile.accountStatus}. Contact your institution
                administrator to restore access.
              </p>
              <button
                type="button"
                onClick={handleSignOut}
                className="mt-5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer"
              >
                Logout
              </button>
            </div>
          ) : platformSettings.maintenanceMode && !isAdmin ? (
            <div className="bg-white border border-amber-200 rounded-xl p-8 max-w-lg mx-auto mt-10 text-center">
              <AlertTriangle className="w-8 h-8 text-amber-600 mx-auto mb-3" />
              <h2 className="font-display text-lg font-bold text-slate-900">
                Workspace Maintenance in Progress
              </h2>
              <p className="text-sm text-slate-600 mt-2">{platformSettings.maintenanceMessage}</p>
            </div>
          ) : !isCurrentRouteEnabled && !isAdmin ? (
            <div className="bg-white border border-slate-200 rounded-xl p-8 max-w-lg mx-auto mt-10 text-center">
              <AlertTriangle className="w-8 h-8 text-amber-600 mx-auto mb-3" />
              <h2 className="font-display text-lg font-bold text-slate-900">
                {currentItem.label} Temporarily Paused
              </h2>
              <p className="text-sm text-slate-600 mt-2">
                This module has been paused by the platform administrator. Your existing library,
                schedules, and progress remain preserved.
              </p>
              <Link
                to="/student/dashboard"
                className="inline-block mt-5 px-4 py-2 text-xs font-semibold text-white bg-indigo-700 rounded-lg hover:bg-indigo-800"
              >
                Return to Dashboard
              </Link>
            </div>
          ) : (
            <Outlet />
          )}
        </main>
      </div>
    </div>
  );
}
