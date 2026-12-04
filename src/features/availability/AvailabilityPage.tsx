import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Save, Trash2 } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { useStudyData } from '../../hooks/useStudyData';
import { DEFAULT_WEEKLY_SLOTS, saveAvailability } from '../../services/studyDb';
import type { AvailabilityProfile, DayOfWeek, TimeWindow } from '../../types/study';

const DAYS: DayOfWeek[] = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
];

function slotMinutes(slot: TimeWindow): number {
  const [sh, sm] = slot.start.split(':').map(Number);
  const [eh, em] = slot.end.split(':').map(Number);
  return Math.max(0, eh * 60 + em - (sh * 60 + sm));
}

export default function AvailabilityPage() {
  const { user } = useAuth();
  const { availability } = useStudyData();

  const [weeklySlots, setWeeklySlots] = useState<Record<DayOfWeek, TimeWindow[]>>(
    DEFAULT_WEEKLY_SLOTS
  );
  const [schoolHoursStart, setSchoolHoursStart] = useState('09:00');
  const [schoolHoursEnd, setSchoolHoursEnd] = useState('15:00');
  const [sleepStart, setSleepStart] = useState('23:00');
  const [sleepEnd, setSleepEnd] = useState('07:00');
  const [preferredStudyDurationMin, setPreferredStudyDurationMin] = useState(60);
  const [breakDurationMin, setBreakDurationMin] = useState(15);
  const [maxDailyStudyHours, setMaxDailyStudyHours] = useState(4);
  const [preferredStudyTime, setPreferredStudyTime] =
    useState<AvailabilityProfile['preferredStudyTime']>('evening');
  const [weeklyHolidays, setWeeklyHolidays] = useState<DayOfWeek[]>(['Friday']);

  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!availability) return;
    setWeeklySlots(availability.weeklySlots);
    setSchoolHoursStart(availability.schoolHoursStart || '09:00');
    setSchoolHoursEnd(availability.schoolHoursEnd || '15:00');
    setSleepStart(availability.sleepStart || '23:00');
    setSleepEnd(availability.sleepEnd || '07:00');
    setPreferredStudyDurationMin(availability.preferredStudyDurationMin || 60);
    setBreakDurationMin(availability.breakDurationMin || 15);
    setMaxDailyStudyHours(availability.maxDailyStudyHours || 4);
    setPreferredStudyTime(availability.preferredStudyTime || 'evening');
    setWeeklyHolidays((availability.weeklyHolidays as DayOfWeek[]) || []);
  }, [availability]);

  const totalWeeklyMinutes = useMemo(() => {
    return DAYS.reduce((sum, day) => {
      if (weeklyHolidays.includes(day)) return sum;
      const dayMins = (weeklySlots[day] || []).reduce((acc, s) => acc + slotMinutes(s), 0);
      return sum + dayMins;
    }, 0);
  }, [weeklySlots, weeklyHolidays]);

  const handleAddSlot = (day: DayOfWeek) => {
    setWeeklySlots((prev) => ({
      ...prev,
      [day]: [...(prev[day] || []), { start: '18:00', end: '19:30' }],
    }));
  };

  const handleUpdateSlot = (
    day: DayOfWeek,
    idx: number,
    field: 'start' | 'end',
    value: string
  ) => {
    setWeeklySlots((prev) => ({
      ...prev,
      [day]: (prev[day] || []).map((slot, i) =>
        i === idx ? { ...slot, [field]: value } : slot
      ),
    }));
  };

  const handleRemoveSlot = (day: DayOfWeek, idx: number) => {
    setWeeklySlots((prev) => ({
      ...prev,
      [day]: (prev[day] || []).filter((_, i) => i !== idx),
    }));
  };

  const toggleHoliday = (day: DayOfWeek) => {
    setWeeklyHolidays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setError(null);
    setSavedNotice(null);

    for (const day of DAYS) {
      if (weeklyHolidays.includes(day)) continue;
      for (const s of weeklySlots[day] || []) {
        if (slotMinutes(s) <= 0) {
          setError(`${day}: End time (${s.end}) must be later than start time (${s.start}).`);
          return;
        }
      }
    }

    setSaving(true);
    try {
      await saveAvailability(
        user.uid,
        {
          weeklySlots,
          schoolHoursStart,
          schoolHoursEnd,
          sleepStart,
          sleepEnd,
          preferredStudyDurationMin: Number(preferredStudyDurationMin),
          breakDurationMin: Number(breakDurationMin),
          maxDailyStudyHours: Number(maxDailyStudyHours),
          preferredStudyTime,
          weeklyHolidays,
        },
        !availability
      );
      setSavedNotice('Weekly availability and study constraints saved.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to save availability.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSave} className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            Student Availability Management
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Define your free study windows, school hours, breaks, and weekly holidays. The AI
            timetable never schedules outside these intervals.
          </p>
        </div>

        <div className="flex items-center gap-4">
          <div className="text-right">
            <p className="text-xs text-slate-500">Weekly Available Time</p>
            <p className="font-mono tabular-nums text-lg font-semibold text-indigo-700">
              {(totalWeeklyMinutes / 60).toFixed(1)} hrs / week
            </p>
          </div>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-indigo-700 rounded-lg hover:bg-indigo-800 disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Saving...' : 'Save Schedule'}
          </button>
        </div>
      </div>

      {savedNotice && (
        <div className="px-4 py-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-800">
          {savedNotice}
        </div>
      )}
      {error && (
        <div className="px-4 py-3 rounded-lg bg-rose-50 border border-rose-200 text-xs font-medium text-rose-800">
          {error}
        </div>
      )}

      {/* Visual Weekly Availability Editor */}
      <section className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
        {DAYS.map((day) => {
          const isHoliday = weeklyHolidays.includes(day);
          const slots = weeklySlots[day] || [];
          const dayMins = isHoliday ? 0 : slots.reduce((sum, s) => sum + slotMinutes(s), 0);

          return (
            <div
              key={day}
              className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
            >
              <div className="flex items-center justify-between lg:w-56 shrink-0">
                <div>
                  <p className="text-sm font-semibold text-slate-900">{day}</p>
                  <p className="font-mono tabular-nums text-xs text-slate-500">
                    {isHoliday ? 'Unavailable / Holiday' : `${(dayMins / 60).toFixed(1)} hrs`}
                  </p>
                </div>

                <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isHoliday}
                    onChange={() => toggleHoliday(day)}
                    className="rounded border-slate-300 text-indigo-700 focus:ring-indigo-600"
                  />
                  Holiday
                </label>
              </div>

              <div className="flex-1 flex flex-wrap items-center gap-3">
                {isHoliday ? (
                  <p className="text-xs text-slate-400">
                    No sessions will be scheduled on {day}.
                  </p>
                ) : slots.length === 0 ? (
                  <p className="text-xs text-slate-500">No study periods added.</p>
                ) : (
                  slots.map((slot, idx) => (
                    <div
                      key={`${day}-${idx}`}
                      className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50"
                    >
                      <input
                        type="time"
                        value={slot.start}
                        onChange={(e) => handleUpdateSlot(day, idx, 'start', e.target.value)}
                        className="font-mono text-xs bg-transparent text-slate-900 focus:outline-none"
                      />
                      <span className="text-xs text-slate-400">to</span>
                      <input
                        type="time"
                        value={slot.end}
                        onChange={(e) => handleUpdateSlot(day, idx, 'end', e.target.value)}
                        className="font-mono text-xs bg-transparent text-slate-900 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => handleRemoveSlot(day, idx)}
                        className="p-1 text-slate-400 hover:text-rose-700 cursor-pointer"
                        title="Remove slot"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))
                )}

                {!isHoliday && (
                  <button
                    type="button"
                    onClick={() => handleAddSlot(day)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-indigo-700 border border-indigo-200 rounded-lg hover:bg-indigo-50 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Period
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </section>

      {/* Study & Constraint Preferences */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <h2 className="font-display text-base font-semibold text-slate-900 mb-4">
          Daily Routine &amp; Session Preferences
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              School / College Hours
            </label>
            <div className="flex items-center gap-2">
              <input
                type="time"
                value={schoolHoursStart}
                onChange={(e) => setSchoolHoursStart(e.target.value)}
                className="w-full px-2.5 py-2 text-xs font-mono border border-slate-200 rounded-lg"
              />
              <span className="text-xs text-slate-400">–</span>
              <input
                type="time"
                value={schoolHoursEnd}
                onChange={(e) => setSchoolHoursEnd(e.target.value)}
                className="w-full px-2.5 py-2 text-xs font-mono border border-slate-200 rounded-lg"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Sleep Schedule
            </label>
            <div className="flex items-center gap-2">
              <input
                type="time"
                value={sleepStart}
                onChange={(e) => setSleepStart(e.target.value)}
                className="w-full px-2.5 py-2 text-xs font-mono border border-slate-200 rounded-lg"
              />
              <span className="text-xs text-slate-400">–</span>
              <input
                type="time"
                value={sleepEnd}
                onChange={(e) => setSleepEnd(e.target.value)}
                className="w-full px-2.5 py-2 text-xs font-mono border border-slate-200 rounded-lg"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Preferred Study Block (min)
            </label>
            <input
              type="number"
              min={20}
              max={180}
              step={5}
              value={preferredStudyDurationMin}
              onChange={(e) => setPreferredStudyDurationMin(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Break Duration (min)
            </label>
            <input
              type="number"
              min={5}
              max={45}
              step={5}
              value={breakDurationMin}
              onChange={(e) => setBreakDurationMin(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Max Daily Study Hours
            </label>
            <input
              type="number"
              min={1}
              max={14}
              step={0.5}
              value={maxDailyStudyHours}
              onChange={(e) => setMaxDailyStudyHours(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Preferred Study Time
            </label>
            <select
              value={preferredStudyTime}
              onChange={(e) =>
                setPreferredStudyTime(
                  e.target.value as AvailabilityProfile['preferredStudyTime']
                )
              }
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            >
              <option value="morning">Morning</option>
              <option value="afternoon">Afternoon</option>
              <option value="evening">Evening</option>
              <option value="night">Night</option>
              <option value="flexible">Flexible</option>
            </select>
          </div>
        </div>
      </section>
    </form>
  );
}
