import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { useStudyData } from '../hooks/useStudyData';
import { DEFAULT_WEEKLY_SLOTS, saveAvailability, saveUserProfile } from '../services/studyDb';

export default function OnboardingPage() {
  const { user, profile, isAdmin, signOut } = useAuth();
  const { platformSettings } = useStudyData();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState(profile?.fullName || user?.displayName || '');
  const [educationLevel, setEducationLevel] = useState(profile?.educationLevel || 'Undergraduate');
  const [gradeOrClass, setGradeOrClass] = useState(profile?.gradeOrClass || 'Year 2');
  const [subjectsText, setSubjectsText] = useState(
    profile?.subjects?.join(', ') || 'Physics, Mathematics, Chemistry'
  );
  const [preferredLanguage, setPreferredLanguage] = useState(
    profile?.preferredLanguage || 'English'
  );
  const [dailyStudyTargetHours, setDailyStudyTargetHours] = useState(
    profile?.dailyStudyTargetHours ?? 3
  );
  const [learningPreferences, setLearningPreferences] = useState(
    profile?.learningPreferences || 'Concept-first explanations with formula sheets and practice problems'
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setError(null);
    setSaving(true);
    try {
      const subjects = subjectsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      await saveUserProfile(
        user.uid,
        user.email || '',
        {
          fullName: fullName.trim() || 'Student',
          educationLevel,
          gradeOrClass,
          subjects: subjects.length ? subjects : ['General Studies'],
          preferredLanguage,
          dailyStudyTargetHours: Number(dailyStudyTargetHours) || 3,
          learningPreferences,
          onboardingCompleted: true,
          role: profile?.role,
          accountStatus: profile?.accountStatus,
          loginCount: profile?.loginCount,
          lastLoginAt: profile?.lastLoginAt,
        },
        !profile
      );

      // Initialize default availability schedule if not present yet
      await saveAvailability(
        user.uid,
        {
          weeklySlots: DEFAULT_WEEKLY_SLOTS,
          schoolHoursStart: '09:00',
          schoolHoursEnd: '15:00',
          sleepStart: '23:00',
          sleepEnd: '07:00',
          preferredStudyDurationMin: 60,
          breakDurationMin: 15,
          maxDailyStudyHours: Math.max(2, Math.min(12, Math.round(dailyStudyTargetHours) + 1)),
          preferredStudyTime: 'evening',
          weeklyHolidays: ['Friday'],
        },
        true
      ).catch(() => {
        // Ignore if availability document already exists
      });

      navigate('/app', { replace: true });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to save profile.');
    } finally {
      setSaving(false);
    }
  };

  const registrationsPaused =
    !platformSettings.allowNewRegistrations && !profile?.onboardingCompleted && !isAdmin;

  if (registrationsPaused) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] py-16 px-6">
        <div className="max-w-lg mx-auto bg-white border border-amber-200 rounded-xl p-8 text-center">
          <p className="text-xs font-semibold uppercase tracking-wide text-amber-700 mb-2">
            Registration Notice
          </p>
          <h1 className="font-display text-xl font-bold text-slate-900">
            New Student Sign-Ups Paused
          </h1>
          <p className="text-sm text-slate-600 mt-2 leading-relaxed">
            New student registration and onboarding is currently paused by the platform administrator. Please check back later or contact your institution administrator.
          </p>
          <div className="mt-6 flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => void signOut().then(() => navigate('/', { replace: true }))}
              className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer"
            >
              Sign Out &amp; Return Home
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] py-12 px-6">
      <div className="max-w-2xl mx-auto bg-white border border-slate-200 rounded-xl p-8">
        <p className="text-xs font-medium text-indigo-700 mb-2">Student Onboarding</p>
        <h1 className="font-display text-2xl font-bold text-slate-900 mb-2">
          Configure your academic profile
        </h1>
        <p className="text-sm text-slate-600 mb-8">
          StudyGenius AI uses your education level, subjects, language, and daily study target to
          tailor chapter difficulty estimates, notes, and schedules.
        </p>

        {error && (
          <div className="mb-6 p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Full Name
              </label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Alex Rivera"
                className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Education Level
              </label>
              <select
                value={educationLevel}
                onChange={(e) => setEducationLevel(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-indigo-600"
              >
                <option value="High School">High School</option>
                <option value="A-Levels / IB">A-Levels / IB</option>
                <option value="Undergraduate">Undergraduate</option>
                <option value="Graduate">Graduate</option>
                <option value="Competitive Exam">Competitive Exam</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Class or Grade
              </label>
              <input
                type="text"
                value={gradeOrClass}
                onChange={(e) => setGradeOrClass(e.target.value)}
                placeholder="Grade 12 / Semester 3"
                className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Preferred Language
              </label>
              <input
                type="text"
                value={preferredLanguage}
                onChange={(e) => setPreferredLanguage(e.target.value)}
                placeholder="English"
                className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Daily Target (Hours)
              </label>
              <input
                type="number"
                min={0.5}
                max={14}
                step={0.5}
                value={dailyStudyTargetHours}
                onChange={(e) => setDailyStudyTargetHours(Number(e.target.value))}
                className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Subjects (comma-separated)
            </label>
            <input
              type="text"
              value={subjectsText}
              onChange={(e) => setSubjectsText(e.target.value)}
              placeholder="Physics, Calculus, Organic Chemistry, Computer Science"
              className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Learning Preferences
            </label>
            <textarea
              rows={3}
              value={learningPreferences}
              onChange={(e) => setLearningPreferences(e.target.value)}
              placeholder="Visual step-by-step derivations, concise summaries, active recall quizzes..."
              className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600"
            />
          </div>

          <div className="pt-2 flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 text-sm font-semibold text-white bg-indigo-700 rounded-lg hover:bg-indigo-800 disabled:opacity-60 transition-colors cursor-pointer"
            >
              {saving ? 'Saving Profile...' : 'Enter Study Workspace'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
