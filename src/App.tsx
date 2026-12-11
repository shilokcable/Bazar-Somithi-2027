import React, { useState, useEffect } from 'react';
import { SomitiProvider, useSomiti } from './context/SomitiContext';
import { Header } from './components/Header';
import { NoticeBanner } from './components/NoticeBanner';
import { LoginInterfaceView } from './components/LoginModal';
import { AdminDashboard } from './components/admin/AdminDashboard';
import { CollectorPanel } from './components/collector/CollectorPanel';
import { MemberPassbook } from './components/member/MemberPassbook';
import { GoogleSheetView } from './components/common/GoogleSheetView';
import { SomitiLogo } from './components/common/SomitiLogo';
import { DuesSidebarWidget } from './components/common/DuesSidebarWidget';
import { PublicDuesDashboard } from './components/common/PublicDuesDashboard';
import { UserRole } from './types';
import { toBanglaDigits, formatBanglaDateWithDay } from './utils/dateUtils';
import { safeLocalStorageSetItem } from './utils/safeStorage';
import somitiTrustEmblem from './assets/images/traditional_matir_bank_logo_1796993199212.jpg';
import {
  History,
  ArrowLeft,
  Loader2,
  Megaphone,
  LayoutDashboard,
  Coins,
  BookOpen,
  FileSpreadsheet,
  ArrowRight,
  ShieldCheck,
  UserCheck
} from 'lucide-react';

const ACTIVE_VIEW_STORAGE_KEY = 'sbbs_active_view_2027_v1';

type ActiveViewType = 'dashboard' | 'collector' | 'passbook' | 'sheets';

const getValidViewForRole = (role: UserRole, view: string | null): ActiveViewType => {
  if (role === 'admin') {
    if (view === 'dashboard' || view === 'collector' || view === 'passbook' || view === 'sheets') {
      return view;
    }
    return 'dashboard';
  }
  if (role === 'collector') {
    return 'collector';
  }
  if (role === 'member') {
    return 'passbook';
  }
  return 'dashboard';
};

const MainApp: React.FC = () => {
  const {
    userSession,
    notices,
    runningYear,
    selectedYear,
    selectedDate,
    setSelectedDate,
    totalMembersCount,
    isViewingArchive,
    isLoadingArchive,
    switchYear
  } = useSomiti();

  const [activeView, setActiveView] = useState<ActiveViewType>(() => {
    const savedView = localStorage.getItem(ACTIVE_VIEW_STORAGE_KEY);
    return getValidViewForRole(userSession.role, savedView);
  });

  const [showLoginInterface, setShowLoginInterface] = useState(false);
  const [loginInitialRole, setLoginInitialRole] = useState<UserRole>('admin');

  useEffect(() => {
    const valid = getValidViewForRole(userSession.role, activeView);
    if (valid !== activeView) {
      setActiveView(valid);
    }
  }, [userSession.role, activeView]);

  useEffect(() => {
    if (userSession.role !== 'public') {
      setShowLoginInterface(false);
    }
  }, [userSession.role]);

  const handleSetActiveView = (view: ActiveViewType) => {
    setActiveView(view);
    safeLocalStorageSetItem(ACTIVE_VIEW_STORAGE_KEY, view);
  };

  const handleRoleLoginSuccess = (role: UserRole) => {
    setShowLoginInterface(false);
    if (role === 'admin') handleSetActiveView('dashboard');
    else if (role === 'collector') handleSetActiveView('collector');
    else if (role === 'member') handleSetActiveView('passbook');
  };

  const openLoginScreen = (role: UserRole = 'admin') => {
    setLoginInitialRole(role);
    setShowLoginInterface(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const showMobileBottomNav = userSession.role === 'admin';

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F7F5] text-slate-900">
      <NoticeBanner />

      <Header
        onOpenLogin={() => openLoginScreen('admin')}
        onGoHome={() => setShowLoginInterface(false)}
        activeView={activeView}
        setActiveView={handleSetActiveView}
      />

      <main
        className={`flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-6 space-y-6 ${
          showMobileBottomNav ? 'pb-24 lg:pb-8' : 'pb-8'
        }`}
      >
        {userSession.role !== 'public' && isViewingArchive && (
          <div className="no-print bg-indigo-950 text-white p-4 rounded-2xl border border-indigo-700 flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-indigo-900 rounded-xl text-amber-300 shrink-0">
                {isLoadingArchive ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  <History className="w-5 h-5" />
                )}
              </div>
              <div>
                <div className="text-xs sm:text-sm font-black text-amber-300">
                  পূর্ববর্তী {toBanglaDigits(selectedYear)} সালের সংরক্ষিত হিসাব প্রদর্শিত হচ্ছে
                </div>
                <p className="text-[11px] sm:text-xs text-indigo-100">
                  এখন সম্পূর্ণ সফটওয়্যারে শুধুমাত্র {toBanglaDigits(selectedYear)} সালের হিসাব দেখা যাচ্ছে।
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => switchYear(runningYear)}
              className="w-full sm:w-auto min-h-[40px] px-4 py-2 bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs rounded-xl flex items-center justify-center gap-1.5 shrink-0 transition cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>চলমান বছর ({toBanglaDigits(runningYear)}) এ ফিরে যান</span>
            </button>
          </div>
        )}

        {/* PUBLIC VIEW: FULL LOGIN INTERFACE OR COLORFUL HOME (NOTICE + SIDE COLUMN LOGIN & DUES) */}
        {userSession.role === 'public' ? (
          showLoginInterface ? (
            <LoginInterfaceView
              initialRole={loginInitialRole}
              onBack={() => setShowLoginInterface(false)}
              onSuccessRole={handleRoleLoginSuccess}
            />
          ) : (
            <div className="space-y-6 sm:space-y-8">
              {/* FULL-WIDTH INSTITUTIONAL HERO */}
              <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#042F24] via-[#064E3B] to-[#0B3B2E] text-white border border-emerald-900 shadow-sm">
                <div
                  className="pointer-events-none absolute -top-28 -right-28 w-80 h-80 rounded-full bg-amber-400/10 blur-3xl"
                  aria-hidden="true"
                />
                <div className="relative p-6 sm:p-8 lg:p-10 space-y-6">
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                    <div className="flex items-start gap-4 sm:gap-5 max-w-3xl">
                      <img
                        src={somitiTrustEmblem}
                        alt="শিলক বাজার ব্যবসায়ী সমিতি"
                        referrerPolicy="no-referrer"
                        className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl object-cover bg-[#042F24] border border-amber-300/35 shadow-sm shrink-0"
                      />
                      <div className="space-y-2.5">
                        <p className="text-[11px] sm:text-xs font-semibold tracking-wide text-amber-300">
                          শিলক বাজার, রাঙ্গুনিয়া, চট্টগ্রাম · দৈনিক সঞ্চয় ও ০% ঋণ ব্যবস্থা
                        </p>
                        <h1 className="font-display-bn text-2xl sm:text-3xl lg:text-[2.35rem] font-bold text-white leading-[1.2] text-balance">
                          দৈনিক ক্ষুদ্র সঞ্চয়ে গড়ে তুলুন নিরাপদ আগামী
                        </h1>
                        <p className="text-xs sm:text-sm text-emerald-100/90 leading-relaxed max-w-2xl">
                          ব্যবসায়ী সদস্যদের প্রতিদিনকার নিয়মিত সঞ্চয়, স্বচ্ছ ডিজিটাল হিসাব এবং বছর শেষে ০% সুদমুক্ত ঋণ ও মুনাফা বণ্টনের বিশ্বস্ত প্রাতিষ্ঠানিক মাধ্যম।
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 shrink-0">
                      <button
                        type="button"
                        onClick={() => openLoginScreen('admin')}
                        className="min-h-[44px] px-5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs sm:text-sm inline-flex items-center gap-2 whitespace-nowrap transition cursor-pointer shadow-xs"
                      >
                        <span>পোর্টাল লগইন করুন</span>
                        <ArrowRight className="w-4 h-4 shrink-0" />
                      </button>
                      <button
                        type="button"
                        onClick={() => openLoginScreen('member')}
                        className="min-h-[44px] px-4 py-2.5 rounded-xl border border-white/20 hover:bg-white/10 text-emerald-50 font-semibold text-xs sm:text-sm whitespace-nowrap transition cursor-pointer"
                      >
                        সদস্য পাসবুক দেখুন
                      </button>
                    </div>
                  </div>

                  {/* Attached Institutional Metrics Strip */}
                  <div className="pt-5 border-t border-white/12 grid grid-cols-3 gap-4 sm:gap-6">
                    <div>
                      <span className="block text-[11px] text-emerald-200/80">সক্রিয় ব্যবসায়ী সদস্য</span>
                      <span className="font-mono-num block text-base sm:text-xl font-bold text-white mt-0.5">
                        {toBanglaDigits(totalMembersCount)} জন
                      </span>
                    </div>
                    <div className="border-l border-white/12 pl-4 sm:pl-6">
                      <span className="block text-[11px] text-emerald-200/80">চলমান সঞ্চয় চক্র</span>
                      <span className="font-mono-num block text-base sm:text-xl font-bold text-amber-300 mt-0.5">
                        {toBanglaDigits(runningYear)} সাল
                      </span>
                    </div>
                    <div className="border-l border-white/12 pl-4 sm:pl-6">
                      <span className="block text-[11px] text-emerald-200/80">সদস্য ঋণ সুবিধা</span>
                      <span className="font-mono-num block text-base sm:text-xl font-bold text-white mt-0.5">
                        ০% সুদমুক্ত
                      </span>
                    </div>
                  </div>
                </div>
              </section>

              {/* TWO-COLUMN CONTENT & LIVE DUES SPLIT */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                {/* LEFT COLUMN: OFFICIAL NOTICE, SYSTEM ARCHITECTURE, QUICK PORTALS */}
                <div className="lg:col-span-7 space-y-6">
                  {/* Official Notice Board */}
                  <section className="rounded-2xl bg-white border border-slate-200 shadow-xs overflow-hidden">
                    <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <Megaphone className="w-4 h-4 text-[#064e3b] shrink-0" />
                        <h2 className="font-display-bn font-bold text-base sm:text-lg text-slate-900">
                          সমিতির জরুরী নোটিশ ও ঘোষণা
                        </h2>
                      </div>
                      <span className="text-xs text-slate-500 shrink-0">
                        {formatBanglaDateWithDay(selectedDate)}
                      </span>
                    </div>

                    <div className="p-5 sm:p-6">
                      <div
                        className={`p-4 rounded-xl border ${
                          notices.urgentNoticeActive && notices.urgentNoticeBn
                            ? 'bg-rose-50/70 border-rose-200 text-rose-950'
                            : 'bg-stone-50 border-stone-200 text-slate-700'
                        }`}
                      >
                        {notices.urgentNoticeActive && notices.urgentNoticeBn ? (
                          <p className="text-sm sm:text-base font-semibold leading-relaxed">
                            {notices.urgentNoticeBn}
                          </p>
                        ) : (
                          <p className="text-sm leading-relaxed">
                            সম্মানিত সকল সদস্য নিয়মিত দৈনিক সঞ্চয় কিস্তি পরিশোধ করুন। আপনার ব্যক্তিগত সঞ্চয়, বকেয়া তারিখ এবং ব্যাংকিং স্টেটমেন্ট দেখতে উপরের বা ডানপাশের পোর্টাল থেকে লগইন করুন।
                          </p>
                        )}
                      </div>
                    </div>
                  </section>

                  {/* Editorial System Overview (01 / 02 / 03) */}
                  <section className="rounded-2xl bg-white border border-slate-200 shadow-xs overflow-hidden">
                    <div className="px-5 py-4 border-b border-slate-100">
                      <h2 className="font-display-bn font-bold text-base sm:text-lg text-slate-900">
                        সঞ্চয় ও হিসাব ব্যবস্থার কাঠামো
                      </h2>
                    </div>

                    <div className="divide-y divide-slate-100">
                      <div className="p-5 flex items-start gap-4">
                        <span className="font-mono-num text-sm font-bold text-[#064e3b] shrink-0 pt-0.5">
                          ০১.
                        </span>
                        <div className="space-y-1">
                          <h3 className="text-sm sm:text-base font-bold text-slate-900">
                            স্বচ্ছ দৈনিক ও মাসিক হিসাব
                          </h3>
                          <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                            প্রতিদিন আদায় শেষে ডানপাশের কলামে তারিখসহ বকেয়া তালিকা এবং মাসিক শিট স্বয়ংক্রিয়ভাবে হালনাগাদ হয়।
                          </p>
                        </div>
                      </div>

                      <div className="p-5 flex items-start gap-4">
                        <span className="font-mono-num text-sm font-bold text-[#064e3b] shrink-0 pt-0.5">
                          ০২.
                        </span>
                        <div className="space-y-1">
                          <h3 className="text-sm sm:text-base font-bold text-slate-900">
                            বাড়তি জমায় বকেয়া সমন্বয়
                          </h3>
                          <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                            নির্ধারিত দৈনিক কিস্তির অতিরিক্ত অর্থ জমা দিলে তা পূর্বের বকেয়া তারিখের বিপরীতে স্বয়ংক্রিয়ভাবে সমন্বয় করা হয়।
                          </p>
                        </div>
                      </div>

                      <div className="p-5 flex items-start gap-4">
                        <span className="font-mono-num text-sm font-bold text-[#064e3b] shrink-0 pt-0.5">
                          ০৩.
                        </span>
                        <div className="space-y-1">
                          <h3 className="text-sm sm:text-base font-bold text-slate-900">
                            ০% সুদমুক্ত ঋণ ও বার্ষিক বণ্টন
                          </h3>
                          <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                            জানুয়ারি থেকে ডিসেম্বর পর্যন্ত মোট সঞ্চয় হতে বকেয়া ০% সুদমুক্ত ঋণ বাদ দিয়ে প্রাপ্য অর্থ সদস্যদের হাতে বুঝিয়ে দেওয়া হয়।
                          </p>
                        </div>
                      </div>
                    </div>
                  </section>

                  {/* Quick Role Portal Directory */}
                  <section className="rounded-2xl bg-white border border-slate-200 shadow-xs overflow-hidden">
                    <div className="px-5 py-4 border-b border-slate-100">
                      <h2 className="font-display-bn font-bold text-base sm:text-lg text-slate-900">
                        সরাসরি পোর্টাল প্রবেশ
                      </h2>
                    </div>

                    <div className="divide-y divide-slate-100">
                      <button
                        type="button"
                        onClick={() => openLoginScreen('member')}
                        className="w-full p-4 sm:px-5 text-left flex items-center justify-between gap-3 hover:bg-stone-50 transition cursor-pointer group"
                      >
                        <div className="flex items-center gap-3.5 min-w-0">
                          <div className="p-2.5 rounded-xl bg-emerald-50 text-[#064e3b] shrink-0">
                            <BookOpen className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <span className="block text-sm font-bold text-slate-900">
                              সদস্য পাসবুক পোর্টাল
                            </span>
                            <span className="block text-xs text-slate-500 truncate">
                              ব্যক্তিগত সঞ্চয়, বকেয়া তারিখ ও মাসিক স্টেটমেন্ট দেখুন
                            </span>
                          </div>
                        </div>
                        <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-[#064e3b] group-hover:translate-x-0.5 transition shrink-0" />
                      </button>

                      <button
                        type="button"
                        onClick={() => openLoginScreen('collector')}
                        className="w-full p-4 sm:px-5 text-left flex items-center justify-between gap-3 hover:bg-stone-50 transition cursor-pointer group"
                      >
                        <div className="flex items-center gap-3.5 min-w-0">
                          <div className="p-2.5 rounded-xl bg-amber-50 text-amber-800 shrink-0">
                            <UserCheck className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <span className="block text-sm font-bold text-slate-900">
                              কালেকশন পোর্টাল
                            </span>
                            <span className="block text-xs text-slate-500 truncate">
                              কালেকশন ম্যান (Milton Barua Olempic) · দৈনিক আদায় এন্ট্রি
                            </span>
                          </div>
                        </div>
                        <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-amber-800 group-hover:translate-x-0.5 transition shrink-0" />
                      </button>

                      <button
                        type="button"
                        onClick={() => openLoginScreen('admin')}
                        className="w-full p-4 sm:px-5 text-left flex items-center justify-between gap-3 hover:bg-stone-50 transition cursor-pointer group"
                      >
                        <div className="flex items-center gap-3.5 min-w-0">
                          <div className="p-2.5 rounded-xl bg-slate-100 text-slate-800 shrink-0">
                            <ShieldCheck className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <span className="block text-sm font-bold text-slate-900">
                              এডমিন ড্যাশবোর্ড
                            </span>
                            <span className="block text-xs text-slate-500 truncate">
                              সমিতি পরিচালনা, ঋণ অনুমোদন ও বার্ষিক বণ্টন রেজিস্টার
                            </span>
                          </div>
                        </div>
                        <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-slate-900 group-hover:translate-x-0.5 transition shrink-0" />
                      </button>
                    </div>
                  </section>
                </div>

                {/* RIGHT COLUMN: DATE-WISE LIVE DUES LIST */}
                <div className="lg:col-span-5 lg:sticky lg:top-20">
                  <PublicDuesDashboard
                    variant="column"
                    onOpenLogin={() => openLoginScreen('member')}
                  />
                </div>
              </div>
            </div>
          )
        ) : (
          /* AUTHENTICATED USER VIEWS */
          <div className="flex flex-col xl:flex-row items-start gap-5 sm:gap-6">
            <div className="flex-1 w-full min-w-0">
              {userSession.role === 'admin' && activeView === 'dashboard' && (
                <AdminDashboard
                  onOpenCollectorForDate={(dateStr) => {
                    if (dateStr) setSelectedDate(dateStr);
                    handleSetActiveView('collector');
                  }}
                />
              )}
              {(userSession.role === 'admin' || userSession.role === 'collector') &&
                activeView === 'collector' && (
                  <CollectorPanel onGoToSheets={() => handleSetActiveView('sheets')} />
                )}
              {(userSession.role === 'admin' || userSession.role === 'member') &&
                activeView === 'passbook' && <MemberPassbook />}
              {userSession.role === 'admin' && activeView === 'sheets' && <GoogleSheetView />}
            </div>

            {(userSession.role === 'admin' || userSession.role === 'collector') && (
              <div className="w-full xl:w-80 shrink-0 no-print">
                <DuesSidebarWidget
                  allowDateChange={userSession.role === 'admin' && !isViewingArchive}
                  onSelectMember={
                    userSession.role === 'admin'
                      ? () => {
                          handleSetActiveView('passbook');
                        }
                      : undefined
                  }
                />
              </div>
            )}
          </div>
        )}
      </main>

      {showMobileBottomNav && (
        <nav
          className="fixed bottom-0 left-0 right-0 z-40 lg:hidden bg-white border-t border-slate-200 shadow-[0_-4px_20px_rgba(0,0,0,0.06)] pb-safe no-print"
          aria-label="মোবাইল নেভিগেশন"
        >
          <div className="grid grid-cols-4 h-16 max-w-lg mx-auto">
            <button
              type="button"
              onClick={() => handleSetActiveView('dashboard')}
              className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-extrabold transition touch-manipulation ${
                activeView === 'dashboard' ? 'text-emerald-700 bg-emerald-50/70' : 'text-slate-500'
              }`}
            >
              <LayoutDashboard className="w-5 h-5" />
              <span>ড্যাশবোর্ড</span>
            </button>

            <button
              type="button"
              onClick={() => handleSetActiveView('collector')}
              className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-extrabold transition touch-manipulation ${
                activeView === 'collector' ? 'text-amber-700 bg-amber-50/70' : 'text-slate-500'
              }`}
            >
              <Coins className="w-5 h-5" />
              <span>কালেকশন</span>
            </button>

            <button
              type="button"
              onClick={() => handleSetActiveView('passbook')}
              className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-extrabold transition touch-manipulation ${
                activeView === 'passbook' ? 'text-teal-700 bg-teal-50/70' : 'text-slate-500'
              }`}
            >
              <BookOpen className="w-5 h-5" />
              <span>পাসবুক</span>
            </button>

            <button
              type="button"
              onClick={() => handleSetActiveView('sheets')}
              className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-extrabold transition touch-manipulation ${
                activeView === 'sheets' ? 'text-blue-700 bg-blue-50/70' : 'text-slate-500'
              }`}
            >
              <FileSpreadsheet className="w-5 h-5" />
              <span>গুগল শিট</span>
            </button>
          </div>
        </nav>
      )}

      <footer
        className={`mt-auto bg-[#041F18] text-emerald-100/75 py-6 border-t border-emerald-950 no-print ${
          showMobileBottomNav ? 'pb-24 lg:pb-6' : ''
        }`}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col md:flex-row items-center justify-between gap-4 text-xs">
          <div className="flex items-center gap-3">
            <SomitiLogo size="sm" showText={false} />
            <div>
              <span className="font-display-bn font-bold text-white text-sm block">
                শিলক বাজার ব্যবসায়ী সমিতি-২০২৭
              </span>
              <span className="text-emerald-200/70 text-[11px]">
                শিলক বাজার, রাঙ্গুনিয়া, চট্টগ্রাম
              </span>
            </div>
          </div>

          <p className="text-emerald-200/65 text-center md:text-right">
            © ২০২৭ শিলক বাজার ব্যবসায়ী সমিতি কার্যনির্বাহী সংসদ
          </p>
        </div>
      </footer>
    </div>
  );
};

export default function App() {
  return (
    <SomitiProvider>
      <MainApp />
    </SomitiProvider>
  );
}
