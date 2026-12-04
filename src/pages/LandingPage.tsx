import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, BookOpen, CalendarClock, ChevronDown, FileText, Check } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';

type PreviewTab = 'library' | 'timetable' | 'quiz';

const FAQS = [
  {
    q: 'How does StudyGenius AI use my actual textbooks?',
    a: 'When you upload a PDF textbook or syllabus, StudyGenius AI extracts text page-by-page (including OCR for scanned pages) and organizes chapters, topics, definitions, formulas, and practice questions anchored to the source document.',
  },
  {
    q: 'Will the timetable ever schedule sessions when I am in class or unavailable?',
    a: 'Never. Every generated study block is strictly validated against your weekly availability windows, school hours, weekly holidays, and daily study capacity. If your exam scope exceeds available hours, the planner explains the conflict instead of inventing an impossible schedule.',
  },
  {
    q: 'How do quizzes and notes stay grounded in my books?',
    a: 'Quiz generation, test preparation guides, formula sheets, and the Study Assistant retrieve the relevant extracted passages from your selected chapter first and clearly distinguish textbook content from any supplementary explanation.',
  },
  {
    q: 'What happens if I miss a scheduled study session?',
    a: 'You can mark any session as missed and ask the rescheduler to find the next conflict-free slot in your upcoming availability while respecting exam priorities, asking for your confirmation before updating the timetable.',
  },
];

export default function LandingPage() {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState<PreviewTab>('library');
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [selectedQuizOption, setSelectedQuizOption] = useState<number | null>(1);

  const primaryCtaPath = user ? '/app' : '/auth';

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A]">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-30 bg-[#F8FAFC]/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-6 py-4 flex items-center justify-between gap-8">
          <Link
            to="/"
            className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            StudyGenius AI
          </Link>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <a
              href="#how-it-works"
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              How It Works
            </a>
            <a
              href="#features"
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Features
            </a>
            <a
              href="#preview"
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Preview
            </a>
            <a
              href="#faq"
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              FAQ
            </a>
          </nav>

          <div className="shrink-0 flex items-center gap-3">
            <Link
              to="/app/admin"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-indigo-800 bg-indigo-50 border border-indigo-200 rounded-lg hover:bg-indigo-100 transition-colors whitespace-nowrap shrink-0"
            >
              Admin Dashboard
            </Link>
            <Link
              to={primaryCtaPath}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-indigo-700 rounded-lg hover:bg-indigo-800 transition-colors whitespace-nowrap shrink-0"
            >
              {user ? 'Open Workspace' : 'Start Studying'}
            </Link>
          </div>
        </div>
      </header>

      <main>
        {/* Split Hero */}
        <section className="max-w-6xl mx-auto px-6 pt-12 pb-10">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center py-2">
              <p className="text-sm font-medium text-indigo-700 mb-3">
                Your Books. Your Schedule. Your Success.
              </p>
              <h1
                className="font-display font-bold tracking-tight text-slate-900 leading-[1.08] mb-5 text-balance"
                style={{ fontSize: 'clamp(2.25rem, 4vw, 3.5rem)' }}
              >
                Your Entire Study Life, Powered by AI.
              </h1>
              <p className="text-base text-slate-600 leading-relaxed max-w-[54ch] mb-8">
                Upload your textbooks, tell us when you&apos;re available, and let AI create your
                personalized study plan and exam preparation materials.
              </p>
              <div className="flex flex-wrap items-center gap-5">
                <Link
                  to={primaryCtaPath}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-indigo-700 rounded-lg hover:bg-indigo-800 transition-colors whitespace-nowrap shrink-0"
                >
                  Start Studying
                  <ArrowRight className="w-4 h-4" />
                </Link>
                <a
                  href="#features"
                  className="text-sm font-medium text-slate-700 hover:text-indigo-700 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
                >
                  Explore Features
                </a>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="relative h-72 sm:h-96 lg:h-full min-h-[340px] w-full rounded-xl overflow-hidden border border-slate-200 bg-slate-100 flex items-center justify-center">
                <img
                  src="/src/assets/images/hero_study_workspace_1796360411573.jpg"
                  alt="Sunlit university study desk with physics and calculus textbooks and structured notes"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
          </div>

          {/* 4-column workflow summary strip directly below Hero */}
          <div className="mt-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border border-slate-200 bg-white rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
            <div className="p-5">
              <p className="text-xs font-medium text-slate-500 mb-1">01 · Textbook Grounding</p>
              <p className="text-sm font-semibold text-slate-900">PDF &amp; Scanned OCR Extraction</p>
            </div>
            <div className="p-5">
              <p className="text-xs font-medium text-slate-500 mb-1">02 · Real Availability</p>
              <p className="text-sm font-semibold text-slate-900">Zero Overlapping Slots</p>
            </div>
            <div className="p-5">
              <p className="text-xs font-medium text-slate-500 mb-1">03 · Exam Readiness</p>
              <p className="text-sm font-semibold text-slate-900">Chapter Quizzes &amp; Mock Tests</p>
            </div>
            <div className="p-5">
              <p className="text-xs font-medium text-slate-500 mb-1">04 · Retention Engine</p>
              <p className="text-sm font-semibold text-slate-900">Spaced-Repetition Revisions</p>
            </div>
          </div>
        </section>

        {/* How It Works */}
        <section id="how-it-works" className="max-w-6xl mx-auto px-6 py-16 border-t border-slate-200">
          <div className="max-w-2xl mb-10">
            <p className="text-xs font-medium text-indigo-700 mb-2">How It Works</p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 text-balance">
              Built around your actual books and weekly hours
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
            {[
              {
                num: '01. Upload Books',
                body: 'Drop PDF textbooks, syllabi, or study notes. Chapter titles, topics, definitions, and formulas are extracted and indexed by page.',
              },
              {
                num: '02. Set Availability',
                body: 'Specify exact daily free windows, school hours, break lengths, max daily study hours, and weekly holidays.',
              },
              {
                num: '03. Add Examinations',
                body: 'Link upcoming test dates to specific books and chapters with clear priority levels so urgent topics move to the front.',
              },
              {
                num: '04. Execute & Revise',
                body: 'Follow your validated timetable, generate chapter quizzes and printable PDF notes, and complete spaced revisions.',
              },
            ].map((step) => (
              <div key={step.num} className="bg-white border border-slate-200 rounded-xl p-6">
                <h3 className="font-display text-base font-semibold text-slate-900 mb-2">{step.num}</h3>
                <p className="text-sm text-slate-600 leading-relaxed">{step.body}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Interactive Product Preview */}
        <section id="preview" className="max-w-6xl mx-auto px-6 py-16 border-t border-slate-200">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-8">
            <div className="max-w-xl">
              <p className="text-xs font-medium text-indigo-700 mb-2">Interactive Preview</p>
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 text-balance">
                See how StudyGenius AI structures your study workflow
              </h2>
            </div>

            <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg self-start">
              <button
                type="button"
                onClick={() => setActiveTab('library')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === 'library'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Book Extraction
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('timetable')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === 'timetable'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Smart Timetable
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('quiz')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === 'quiz'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Quiz Generator
              </button>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8">
            {activeTab === 'library' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
                <div className="lg:col-span-5">
                  <div className="flex items-center gap-2 text-xs font-medium text-slate-500 mb-2">
                    <BookOpen className="w-4 h-4 text-indigo-700" />
                    <span>Physics Vol. II · 312 Pages</span>
                  </div>
                  <h3 className="font-display text-xl font-semibold text-slate-900 mb-3">
                    Chapter 2: Mechanical Waves &amp; Acoustics
                  </h3>
                  <p className="text-sm text-slate-600 leading-relaxed mb-5">
                    Extracted directly from pages 24–51. Topics, definitions, and formulas are
                    indexed so you can launch a quiz or formula sheet in one click.
                  </p>
                  <div className="border-t border-slate-200 pt-4 space-y-2 text-sm text-slate-700">
                    <div className="flex justify-between">
                      <span className="text-slate-500">Estimated Effort</span>
                      <span className="font-mono tabular-nums font-medium">90 min</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Difficulty</span>
                      <span className="font-medium">Medium</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Extracted Formulas</span>
                      <span className="font-mono tabular-nums font-medium">6 formulas</span>
                    </div>
                  </div>
                </div>
                <div className="lg:col-span-7 border-t lg:border-t-0 lg:border-l border-slate-200 pt-6 lg:pt-0 lg:pl-8 space-y-5">
                  <div>
                    <p className="text-xs font-medium text-slate-500 mb-2">Extracted Topics</p>
                    <p className="text-sm text-slate-800">
                      Transverse vs. Longitudinal Waves · Wave Speed on a String · Superposition &amp;
                      Standing Waves · Doppler Effect
                    </p>
                  </div>
                  <div className="border-t border-slate-100 pt-4">
                    <p className="text-xs font-medium text-slate-500 mb-2">Formula Sheet</p>
                    <div className="font-mono text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-1.5 text-slate-800">
                      <p>v = f · λ   (Wave propagation speed)</p>
                      <p>v = √(T / μ)   (Speed on a stretched string)</p>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'timetable' && (
              <div>
                <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-200">
                  <div>
                    <div className="flex items-center gap-2 text-xs text-slate-500 mb-1">
                      <CalendarClock className="w-4 h-4 text-indigo-700" />
                      <span>Monday Window: 16:00 – 19:00 · Physics Exam in 9 Days</span>
                    </div>
                    <h3 className="font-display text-lg font-semibold text-slate-900">
                      Sample Validated Monday Schedule
                    </h3>
                  </div>
                  <span className="text-xs font-medium text-emerald-700">
                    Validated · 0 Conflicts · Within Daily Target
                  </span>
                </div>
                <div className="divide-y divide-slate-200">
                  {[
                    {
                      time: '16:00 – 17:00',
                      subject: 'Physics',
                      detail: 'Chapter 2: Waves · Core Concepts & Derivations',
                      type: 'Study Session',
                    },
                    {
                      time: '17:00 – 17:15',
                      subject: 'Break',
                      detail: 'Scheduled recovery interval',
                      type: 'Break',
                    },
                    {
                      time: '17:15 – 18:00',
                      subject: 'Mathematics',
                      detail: 'Exercise 4 · Differential Equations Practice',
                      type: 'Practice',
                    },
                    {
                      time: '18:00 – 19:00',
                      subject: 'Chemistry',
                      detail: 'Chapter 3 · Spaced Revision & Flash Review',
                      type: 'Revision',
                    },
                  ].map((row) => (
                    <div
                      key={row.time}
                      className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm"
                    >
                      <div className="flex items-center gap-6">
                        <span className="font-mono tabular-nums text-xs sm:text-sm text-slate-600 w-28 shrink-0">
                          {row.time}
                        </span>
                        <div>
                          <p className="font-semibold text-slate-900">{row.subject}</p>
                          <p className="text-slate-600 text-xs sm:text-sm">{row.detail}</p>
                        </div>
                      </div>
                      <span className="text-xs font-medium text-slate-500">{row.type}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {activeTab === 'quiz' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
                <div className="lg:col-span-7">
                  <div className="flex items-center gap-2 text-xs text-slate-500 mb-2">
                    <FileText className="w-4 h-4 text-indigo-700" />
                    <span>Physics · Chapter 2: Waves · Question 2 of 10</span>
                  </div>
                  <h3 className="font-display text-lg font-semibold text-slate-900 mb-4">
                    If the tension T in a stretched string is quadrupled while linear mass density μ
                    stays constant, what happens to the wave speed?
                  </h3>
                  <div className="space-y-2.5">
                    {[
                      'Wave speed remains unchanged',
                      'Wave speed doubles',
                      'Wave speed quadruples',
                      'Wave speed is halved',
                    ].map((opt, idx) => {
                      const active = selectedQuizOption === idx;
                      return (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => setSelectedQuizOption(idx)}
                          className={`w-full text-left px-4 py-3 rounded-lg border text-sm transition-colors flex items-center justify-between cursor-pointer ${
                            active
                              ? 'border-indigo-700 bg-indigo-50/60 text-slate-900 font-medium'
                              : 'border-slate-200 hover:border-slate-300 text-slate-700'
                          }`}
                        >
                          <span>{opt}</span>
                          {active && <Check className="w-4 h-4 text-indigo-700" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="lg:col-span-5 border-t lg:border-t-0 lg:border-l border-slate-200 pt-6 lg:pt-0 lg:pl-8">
                  <p className="text-xs font-medium text-slate-500 mb-2">Instant Feedback</p>
                  {selectedQuizOption === 1 ? (
                    <div className="space-y-2">
                      <p className="text-sm font-semibold text-emerald-700">
                        Correct · Grounded in Section 2.3 (v = √(T / μ))
                      </p>
                      <p className="text-sm text-slate-600 leading-relaxed">
                        Because wave speed is proportional to √T, multiplying tension by 4 multiplies
                        the propagation speed by √4 = 2.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <p className="text-sm font-semibold text-amber-700">
                        Review Formula · v = √(T / μ)
                      </p>
                      <p className="text-sm text-slate-600 leading-relaxed">
                        Select option 2 to verify how tension scales square-root propagation velocity
                        in Chapter 2.
                      </p>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Asymmetric Bento Feature Section */}
        <section id="features" className="max-w-6xl mx-auto px-6 py-16 border-t border-slate-200">
          <div className="max-w-2xl mb-10">
            <p className="text-xs font-medium text-indigo-700 mb-2">Capabilities</p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 text-balance">
              Every tool required for disciplined exam preparation
            </h2>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl overflow-hidden grid grid-cols-1 md:grid-cols-2 items-stretch">
              <div className="p-6 flex flex-col justify-between">
                <div>
                  <p className="text-xs font-medium text-slate-500 mb-2">Digital Library</p>
                  <h3 className="font-display text-xl font-semibold text-slate-900 mb-3">
                    Structured chapter intelligence from your own PDFs
                  </h3>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    Extract text in chunks, run OCR on scanned pages, edit detected chapters, and
                    search across every passage without re-uploading.
                  </p>
                </div>
                <p className="text-xs text-slate-500 mt-6">
                  PDF.js extraction · Multimodal OCR · Chapter editing
                </p>
              </div>
              <div className="h-56 md:h-auto bg-slate-100">
                <img
                  src="/src/assets/images/feature_library_books_1796360410959.jpg"
                  alt="Clothbound academic textbooks arranged in clean architectural lighting"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
              <div>
                <p className="text-xs font-medium text-slate-500 mb-2">Missed Session Recovery</p>
                <h3 className="font-display text-xl font-semibold text-slate-900 mb-3">
                  Automatic rescheduling without conflicts
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Fall behind on Tuesday? StudyGenius finds your next open availability window,
                  weighs exam dates, and asks before moving sessions.
                </p>
              </div>
              <p className="text-xs text-slate-500 mt-6">
                Availability-checked · Exam-prioritized
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
              <div>
                <p className="text-xs font-medium text-slate-500 mb-2">Spaced Repetition</p>
                <h3 className="font-display text-xl font-semibold text-slate-900 mb-3">
                  Adaptive 1, 3, 7, 14-day review cadence
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Intervals tighten automatically when quiz scores drop or chapter difficulty is
                  high, keeping weak topics fresh until test day.
                </p>
              </div>
              <p className="text-xs text-slate-500 mt-6">
                Performance-calibrated · Confidence tracking
              </p>
            </div>

            <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl overflow-hidden grid grid-cols-1 md:grid-cols-2 items-stretch">
              <div className="h-56 md:h-auto bg-slate-100 order-2 md:order-1">
                <img
                  src="/src/assets/images/feature_exam_prep_1796360411380.jpg"
                  alt="Overhead flatlay of structured vector calculus formula sheet and ruler"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="p-6 flex flex-col justify-between order-1 md:order-2">
                <div>
                  <p className="text-xs font-medium text-slate-500 mb-2">
                    Exam Paper Builder &amp; PDF Notes
                  </p>
                  <h3 className="font-display text-xl font-semibold text-slate-900 mb-3">
                    Full MCQ, short &amp; long question papers, notes, and printable PDFs
                  </h3>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    Instruct AI to generate custom examination papers with MCQs, short answers, and
                    long questions alongside answer keys, save them to your archive, and export
                    formatted PDFs anytime.
                  </p>
                </div>
                <p className="text-xs text-slate-500 mt-6">
                  Custom paper setter · Saved archive · Instant PDF download
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" className="max-w-6xl mx-auto px-6 py-16 border-t border-slate-200">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
            <div className="lg:col-span-4">
              <p className="text-xs font-medium text-indigo-700 mb-2">FAQ</p>
              <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900">
                Common questions
              </h2>
            </div>
            <div className="lg:col-span-8 divide-y divide-slate-200 border-t border-b border-slate-200 bg-white rounded-xl px-6">
              {FAQS.map((item, idx) => {
                const isOpen = openFaq === idx;
                return (
                  <div key={item.q} className="py-5">
                    <button
                      type="button"
                      onClick={() => setOpenFaq(isOpen ? null : idx)}
                      className="w-full flex items-center justify-between gap-4 text-left cursor-pointer"
                    >
                      <span className="font-medium text-slate-900 text-sm sm:text-base">
                        {item.q}
                      </span>
                      <ChevronDown
                        className={`w-4 h-4 text-slate-500 shrink-0 transition-transform ${
                          isOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>
                    {isOpen && (
                      <p className="mt-3 text-sm text-slate-600 leading-relaxed">{item.a}</p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-slate-200 bg-white">
        <div className="max-w-6xl mx-auto px-6 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <div className="flex items-center gap-3">
            <span className="font-display font-semibold text-slate-900 text-sm">
              StudyGenius AI
            </span>
            <span>·</span>
            <span>Your Books. Your Schedule. Your Success.</span>
          </div>
          <div className="flex items-center gap-6">
            <a href="#how-it-works" className="hover:text-slate-900">
              How It Works
            </a>
            <a href="#features" className="hover:text-slate-900">
              Features
            </a>
            <Link to={primaryCtaPath} className="hover:text-slate-900 font-medium text-indigo-700">
              {user ? 'Open Workspace' : 'Start Studying'}
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
