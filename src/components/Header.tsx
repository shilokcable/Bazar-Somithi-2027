import React, { useState } from 'react';
import { useSomiti } from '../context/SomitiContext';
import { SomitiLogo } from './common/SomitiLogo';
import { PWAInstallButton } from './common/PWAInstallButton';
import { formatBanglaDateWithDay, toBanglaDigits } from '../utils/dateUtils';
import {
  LogOut,
  LogIn,
  Calendar,
  Menu,
  X,
  FileSpreadsheet,
  History,
  Lock
} from 'lucide-react';

interface HeaderProps {
  onOpenLogin: () => void;
  onGoHome?: () => void;
  activeView: 'dashboard' | 'collector' | 'passbook' | 'sheets';
  setActiveView: (view: 'dashboard' | 'collector' | 'passbook' | 'sheets') => void;
}

export const Header: React.FC<HeaderProps> = ({
  onOpenLogin,
  onGoHome,
  activeView,
  setActiveView
}) => {
  const {
    userSession,
    logout,
    selectedDate,
    setSelectedDate,
    syncStatus,
    runningYear,
    selectedYear,
    availableYears,
    isViewingArchive,
    switchYear
  } = useSomiti();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const roleLabel = () => {
    switch (userSession.role) {
      case 'admin':
        return 'এডমিন';
      case 'collector':
        return 'কালেকশন ম্যান';
      case 'member':
        return 'সদস্য';
      default:
        return '';
    }
  };

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200/90 no-print">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-14 sm:h-16 gap-4">
          {/* Logo and Somiti Name */}
          <div
            className="cursor-pointer min-w-0 flex-1 lg:flex-initial"
            onClick={() => {
              if (userSession.role === 'admin') setActiveView('dashboard');
              else if (userSession.role === 'collector') setActiveView('collector');
              else if (userSession.role === 'member') setActiveView('passbook');
              else if (onGoHome) onGoHome();
            }}
          >
            <SomitiLogo size="md" />
          </div>

          {/* Center Navigation for Desktop (Logged-in users) */}
          {userSession.role !== 'public' && (
            <nav className="hidden lg:flex items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200 shrink-0">
              {userSession.role === 'admin' && (
                <button
                  onClick={() => setActiveView('dashboard')}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition whitespace-nowrap cursor-pointer ${
                    activeView === 'dashboard'
                      ? 'bg-[#064e3b] text-white shadow-2xs'
                      : 'text-slate-600 hover:text-slate-950 hover:bg-slate-200/60'
                  }`}
                >
                  এডমিন ড্যাশবোর্ড
                </button>
              )}
              {(userSession.role === 'admin' || userSession.role === 'collector') && (
                <button
                  onClick={() => setActiveView('collector')}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition whitespace-nowrap cursor-pointer ${
                    activeView === 'collector'
                      ? 'bg-amber-700 text-white shadow-2xs'
                      : 'text-slate-600 hover:text-slate-950 hover:bg-slate-200/60'
                  }`}
                >
                  কালেকশন পোর্টাল
                </button>
              )}
              {userSession.role !== 'collector' && (
                <button
                  onClick={() => setActiveView('passbook')}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition whitespace-nowrap cursor-pointer ${
                    activeView === 'passbook'
                      ? 'bg-[#064e3b] text-white shadow-2xs'
                      : 'text-slate-600 hover:text-slate-950 hover:bg-slate-200/60'
                  }`}
                >
                  {userSession.role === 'member' ? 'আমার পাসবুক ও স্টেটমেন্ট' : 'সদস্য পাসবুক'}
                </button>
              )}
              {userSession.role === 'admin' && (
                <button
                  onClick={() => setActiveView('sheets')}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                    activeView === 'sheets'
                      ? 'bg-slate-900 text-white shadow-2xs'
                      : 'text-slate-600 hover:text-slate-950 hover:bg-slate-200/60'
                  }`}
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>গুগল শিট</span>
                </button>
              )}
            </nav>
          )}

          {/* Desktop Right Controls */}
          <div className="hidden lg:flex items-center gap-2.5 shrink-0">
            {userSession.role !== 'public' && userSession.role !== 'collector' && (
              <div
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold border ${
                  isViewingArchive
                    ? 'bg-indigo-50 border-indigo-300 text-indigo-900'
                    : 'bg-slate-50 border-slate-200 text-slate-800'
                }`}
                title="চলমান বছর বা পূর্ববর্তী বছরের সংরক্ষিত হিসাব নির্বাচন করুন"
              >
                <History className="w-3.5 h-3.5 shrink-0 text-slate-500" />
                <select
                  value={selectedYear}
                  onChange={(e) => switchYear(e.target.value)}
                  className="bg-transparent font-extrabold focus:outline-none cursor-pointer text-xs tabular-nums"
                  aria-label="হিসাবের বছর নির্বাচন করুন"
                >
                  {availableYears.map((yr) => (
                    <option key={yr} value={yr}>
                      {toBanglaDigits(yr)} {yr === runningYear ? '(চলমান)' : '(আর্কাইভ)'}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {userSession.role !== 'public' && (
              <>
                {userSession.role === 'admin' && !isViewingArchive && (
                  <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 px-2.5 py-1.5 rounded-lg text-xs text-slate-700">
                    <Calendar className="w-3.5 h-3.5 text-emerald-700" />
                    <input
                      type="date"
                      value={selectedDate}
                      onChange={(e) => setSelectedDate(e.target.value)}
                      className="bg-transparent font-semibold focus:outline-none cursor-pointer text-xs tabular-nums"
                      title="তারিখ পরিবর্তন করে হিসাব দেখুন"
                    />
                  </div>
                )}

                {userSession.role === 'collector' && (
                  <div
                    className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 px-2.5 py-1.5 rounded-lg text-xs text-slate-700"
                    title="কালেকশন ম্যানের জন্য আজকের তারিখ নির্ধারিত"
                  >
                    <Lock className="w-3 h-3 text-emerald-700" />
                    <span className="font-bold">{formatBanglaDateWithDay(selectedDate)}</span>
                  </div>
                )}

                <div className="flex items-center gap-2 pl-2 border-l border-slate-200">
                  <div className="text-right leading-tight">
                    <span className="block text-[10px] font-bold text-slate-400">
                      {roleLabel()}
                    </span>
                    <span
                      className="block text-xs font-extrabold text-slate-800 max-w-[130px] truncate"
                      title={userSession.userName}
                    >
                      {userSession.userName}
                    </span>
                  </div>
                  <button
                    onClick={logout}
                    className="p-2 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition cursor-pointer"
                    title="লগআউট"
                  >
                    <LogOut className="w-4 h-4" />
                  </button>
                </div>
              </>
            )}

            <PWAInstallButton compact={true} />

            {userSession.role === 'public' && (
              <button
                onClick={onOpenLogin}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold bg-[#064e3b] hover:bg-[#043b2c] text-white active:scale-[0.98] transition cursor-pointer whitespace-nowrap"
              >
                <LogIn className="w-4 h-4 text-amber-300" />
                <span>পোর্টাল লগইন</span>
              </button>
            )}
          </div>

          {/* Mobile / Android Compact Controls (< lg) */}
          <div className="flex lg:hidden items-center gap-1.5 shrink-0">
            <PWAInstallButton compact={true} />

            {userSession.role === 'public' ? (
              <button
                onClick={onOpenLogin}
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-bold bg-[#064e3b] hover:bg-[#043b2c] text-white inline-flex items-center gap-1.5 active:scale-[0.98] transition whitespace-nowrap"
              >
                <LogIn className="w-3.5 h-3.5 text-amber-300" />
                <span>লগইন</span>
              </button>
            ) : (
              <>
                <button
                  onClick={logout}
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center text-rose-600 bg-rose-50 hover:bg-rose-100 rounded-xl border border-rose-200 transition"
                  title="লগআউট"
                  aria-label="লগআউট"
                >
                  <LogOut className="w-4 h-4" />
                </button>
                <button
                  onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-700 bg-slate-100 hover:bg-slate-200 transition"
                  aria-label="মেনু"
                >
                  {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Mobile Drawer (Logged-in users) */}
      {mobileMenuOpen && userSession.role !== 'public' && (
        <div className="lg:hidden border-t border-slate-200 bg-white px-4 pt-3 pb-4 space-y-3 shadow-lg">
          {userSession.role !== 'collector' && (
            <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
              <span className="text-xs font-bold text-slate-600 flex items-center gap-1">
                <History className="w-3.5 h-3.5 text-slate-500" />
                <span>হিসাবের বছর:</span>
              </span>
              <select
                value={selectedYear}
                onChange={(e) => {
                  switchYear(e.target.value);
                  setMobileMenuOpen(false);
                }}
                className="border border-slate-300 bg-slate-50 rounded-lg px-3 py-1.5 text-sm font-extrabold text-slate-800 tabular-nums"
              >
                {availableYears.map((yr) => (
                  <option key={yr} value={yr}>
                    {toBanglaDigits(yr)} {yr === runningYear ? '(চলমান)' : '(আর্কাইভ)'}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="flex items-center justify-between py-1 border-b border-slate-100">
            <span className="text-xs text-slate-500">বর্তমান তারিখ:</span>
            {userSession.role === 'admin' && !isViewingArchive ? (
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="border border-slate-200 rounded-lg px-2.5 py-1 text-sm font-bold tabular-nums"
              />
            ) : (
              <span className="text-xs font-extrabold text-slate-800 flex items-center gap-1">
                <Lock className="w-3 h-3 text-emerald-700" />
                {formatBanglaDateWithDay(selectedDate)}
              </span>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2">
            {userSession.role === 'admin' && (
              <button
                onClick={() => { setActiveView('dashboard'); setMobileMenuOpen(false); }}
                className={`min-h-[44px] p-2.5 text-left rounded-xl text-xs font-bold border ${
                  activeView === 'dashboard' ? 'bg-emerald-50 border-emerald-600 text-emerald-800' : 'border-slate-200 text-slate-700'
                }`}
              >
                এডমিন ড্যাশবোর্ড
              </button>
            )}
            {(userSession.role === 'admin' || userSession.role === 'collector') && (
              <button
                onClick={() => { setActiveView('collector'); setMobileMenuOpen(false); }}
                className={`min-h-[44px] p-2.5 text-left rounded-xl text-xs font-bold border ${
                  activeView === 'collector' ? 'bg-amber-50 border-amber-600 text-amber-900' : 'border-slate-200 text-slate-700'
                }`}
              >
                কালেকশন পোর্টাল
              </button>
            )}
            {userSession.role !== 'collector' && (
              <button
                onClick={() => { setActiveView('passbook'); setMobileMenuOpen(false); }}
                className={`min-h-[44px] p-2.5 text-left rounded-xl text-xs font-bold border ${
                  activeView === 'passbook' ? 'bg-teal-50 border-teal-600 text-teal-800' : 'border-slate-200 text-slate-700'
                }`}
              >
                {userSession.role === 'member' ? 'আমার পাসবুক' : 'সদস্য পাসবুক'}
              </button>
            )}
            {userSession.role === 'admin' && (
              <button
                onClick={() => { setActiveView('sheets'); setMobileMenuOpen(false); }}
                className={`min-h-[44px] p-2.5 text-left rounded-xl text-xs font-bold border ${
                  activeView === 'sheets' ? 'bg-blue-50 border-blue-600 text-blue-800' : 'border-slate-200 text-slate-700'
                }`}
              >
                গুগল শিট {syncStatus === 'connected' ? '✓' : ''}
              </button>
            )}
          </div>

          <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
            <span className="font-bold">{roleLabel()}</span>
            {userSession.userName && (
              <span className="font-semibold text-slate-800 truncate max-w-[180px]">
                {userSession.userName}
              </span>
            )}
          </div>
        </div>
      )}
    </header>
  );
};
