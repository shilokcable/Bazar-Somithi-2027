import React, { useState, useEffect } from 'react';
import { useSomiti } from '../context/SomitiContext';
import { UserRole } from '../types';
import somitiTrustEmblem from '../assets/images/traditional_matir_bank_logo_1796993199212.jpg';
import {
  ShieldCheck,
  Coins,
  User,
  Lock,
  AlertCircle,
  X,
  Eye,
  EyeOff,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  BookOpen,
  FileSpreadsheet
} from 'lucide-react';

interface LoginPanelFormProps {
  initialRole?: UserRole;
  onSuccessRole?: (role: UserRole) => void;
  onDone?: () => void;
}

const ROLE_META: Record<
  'admin' | 'collector' | 'member',
  {
    title: string;
    subtitle: string;
    placeholder: string;
    idLabel: string;
    gradient: string;
    ring: string;
    btnGradient: string;
    softBg: string;
    softText: string;
    demoId: string;
    demoPin: string;
    demoTitle: string;
  }
> = {
  admin: {
    title: 'এডমিন',
    subtitle: 'পূর্ণ নিয়ন্ত্রণ ও হিসাব',
    placeholder: 'admin',
    idLabel: 'এডমিন ইউজার আইডি',
    gradient: 'from-slate-900 via-slate-800 to-slate-900',
    ring: 'focus:ring-slate-700',
    btnGradient: 'from-slate-900 to-slate-800 hover:from-slate-800 hover:to-slate-700',
    softBg: 'bg-slate-50 border-slate-200 hover:bg-slate-100',
    softText: 'text-slate-900',
    demoId: 'admin',
    demoPin: '1234',
    demoTitle: 'এডমিন ড্যাশবোর্ডে প্রবেশ'
  },
  collector: {
    title: 'কালেকশন ম্যান',
    subtitle: 'দৈনিক আদায় ও শিট এন্ট্রি',
    placeholder: 'milton বা CM01',
    idLabel: 'কালেকশন ম্যান আইডি',
    gradient: 'from-amber-800 via-amber-700 to-amber-800',
    ring: 'focus:ring-amber-600',
    btnGradient: 'from-amber-700 to-amber-800 hover:from-amber-800 hover:to-amber-900',
    softBg: 'bg-amber-50/70 border-amber-200 hover:bg-amber-100/70',
    softText: 'text-amber-950',
    demoId: 'milton',
    demoPin: '1234',
    demoTitle: 'কালেকশন ম্যান (Milton Barua Olempic)'
  },
  member: {
    title: 'সদস্য',
    subtitle: 'পাসবুক ও ব্যাংক স্টেটমেন্ট',
    placeholder: '01, 02 বা মোবাইল নং',
    idLabel: 'সদস্য আইডি / মোবাইল / ক্রমিক নং',
    gradient: 'from-[#042F24] via-[#064E3B] to-[#065F46]',
    ring: 'focus:ring-emerald-700',
    btnGradient: 'from-[#064E3B] to-emerald-800 hover:from-[#043B2C] hover:to-emerald-900',
    softBg: 'bg-emerald-50/70 border-emerald-200 hover:bg-emerald-100/70',
    softText: 'text-emerald-950',
    demoId: '01',
    demoPin: '1234',
    demoTitle: 'সদস্য পাসবুক (রফিক সওদাগর)'
  }
};

export const LoginPanelForm: React.FC<LoginPanelFormProps> = ({
  initialRole = 'admin',
  onSuccessRole,
  onDone
}) => {
  const { login } = useSomiti();
  const normalizedInitial =
    initialRole === 'collector' || initialRole === 'member' ? initialRole : 'admin';

  const [activeTab, setActiveTab] = useState<'admin' | 'collector' | 'member'>(normalizedInitial);
  const [userId, setUserId] = useState('');
  const [pin, setPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (initialRole === 'admin' || initialRole === 'collector' || initialRole === 'member') {
      setActiveTab(initialRole);
      setErrorMsg('');
    }
  }, [initialRole]);

  const roleStyle = ROLE_META[activeTab];

  const handleSelectRole = (role: 'admin' | 'collector' | 'member') => {
    setActiveTab(role);
    setErrorMsg('');
    setUserId('');
    setPin('');
  };

  const handleLogin = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setErrorMsg('');

    const res = login(activeTab, userId, pin);
    if (res.success) {
      if (onSuccessRole) onSuccessRole(activeTab);
      if (onDone) onDone();
    } else {
      setErrorMsg(res.message || 'আইডি বা পিন কোড সঠিক নয়');
    }
  };

  const handleQuickDemoLogin = (
    role: 'admin' | 'collector' | 'member',
    demoUser: string,
    demoPin: string
  ) => {
    setActiveTab(role);
    setUserId(demoUser);
    setPin(demoPin);
    const res = login(role, demoUser, demoPin);
    if (res.success) {
      if (onSuccessRole) onSuccessRole(role);
      if (onDone) onDone();
    } else {
      setErrorMsg(res.message || 'লগইন ব্যর্থ হয়েছে');
    }
  };

  return (
    <div className="space-y-5">
      {/* Attractive 3-Role Selector Cards */}
      <div className="grid grid-cols-3 gap-2 sm:gap-2.5 p-1.5 bg-slate-100 rounded-2xl border border-slate-200">
        {(['admin', 'collector', 'member'] as const).map((roleKey) => {
          const meta = ROLE_META[roleKey];
          const isSelected = activeTab === roleKey;
          const Icon =
            roleKey === 'admin' ? ShieldCheck : roleKey === 'collector' ? Coins : User;

          return (
            <button
              key={roleKey}
              type="button"
              onClick={() => handleSelectRole(roleKey)}
              className={`flex flex-col items-center justify-center text-center py-2.5 px-2 rounded-xl transition cursor-pointer touch-manipulation ${
                isSelected
                  ? `bg-gradient-to-br ${meta.gradient} text-white shadow-md`
                  : 'text-slate-600 hover:bg-white hover:text-slate-900'
              }`}
            >
              <Icon className={`w-5 h-5 mb-1 ${isSelected ? 'text-amber-300' : 'text-slate-500'}`} />
              <span className="text-xs sm:text-sm font-black leading-tight">{meta.title}</span>
              <span
                className={`text-[10px] leading-tight mt-0.5 hidden sm:block ${
                  isSelected ? 'text-white/85' : 'text-slate-400'
                }`}
              >
                {meta.subtitle}
              </span>
            </button>
          );
        })}
      </div>

      {/* Role Active Context Strip */}
      <div
        className={`bg-gradient-to-r ${roleStyle.gradient} text-white px-4 py-3 rounded-xl flex items-center justify-between gap-2`}
      >
        <div>
          <p className="text-xs sm:text-sm font-black">
            {roleStyle.title} হিসেবে লগইন করছেন
          </p>
          <p className="text-[11px] text-white/85">{roleStyle.subtitle}</p>
        </div>
        <span className="text-[11px] font-bold bg-white/15 px-2.5 py-1 rounded-lg whitespace-nowrap">
          ডিফল্ট পিন: 1234
        </span>
      </div>

      {/* Credential Form */}
      <form onSubmit={handleLogin} className="space-y-4">
        {errorMsg && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 flex items-start gap-2 text-rose-700 text-xs font-bold">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div>
          <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
            {roleStyle.idLabel}
          </label>
          <div className="relative">
            <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
              <User className="w-4 h-4" />
            </div>
            <input
              type="text"
              required
              value={userId}
              onChange={(e) => setUserId(e.target.value)}
              placeholder={roleStyle.placeholder}
              className={`w-full pl-10 pr-3.5 py-2.5 min-h-[46px] bg-slate-50 focus:bg-white border border-slate-300 rounded-xl text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 ${roleStyle.ring} focus:border-transparent transition`}
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
            গোপন পিন / পাসওয়ার্ড
          </label>
          <div className="relative">
            <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
              <Lock className="w-4 h-4" />
            </div>
            <input
              type={showPin ? 'text' : 'password'}
              inputMode="numeric"
              required
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              placeholder="পিন কোড লিখুন (যেমন: 1234)"
              className={`w-full pl-10 pr-11 py-2.5 min-h-[46px] bg-slate-50 focus:bg-white border border-slate-300 rounded-xl text-sm font-bold text-slate-900 tracking-wider focus:outline-none focus:ring-2 ${roleStyle.ring} focus:border-transparent transition`}
            />
            <button
              type="button"
              onClick={() => setShowPin((prev) => !prev)}
              className="absolute inset-y-0 right-0 px-3.5 flex items-center text-slate-400 hover:text-slate-700 cursor-pointer"
              aria-label={showPin ? 'পিন লুকান' : 'পিন দেখুন'}
            >
              {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>

        <button
          type="submit"
          className={`w-full min-h-[48px] py-3 px-4 rounded-xl text-sm font-black text-white bg-gradient-to-r ${roleStyle.btnGradient} shadow-md flex items-center justify-center gap-2 transition active:scale-[0.99] cursor-pointer`}
        >
          <span>{roleStyle.title} প্যানেলে প্রবেশ করুন</span>
          <ArrowRight className="w-4 h-4" />
        </button>

        {/* Quick 1-Tap Access */}
        <div className="pt-3 border-t border-slate-200 space-y-2">
          <span className="text-[11px] font-bold text-slate-500 block">
            দ্রুত ১-ট্যাপ লগইন (ডেমো অ্যাক্সেস):
          </span>
          <div className="grid grid-cols-1 gap-2">
            {(['admin', 'collector', 'member'] as const).map((rKey) => {
              const m = ROLE_META[rKey];
              return (
                <button
                  key={rKey}
                  type="button"
                  onClick={() => handleQuickDemoLogin(rKey, m.demoId, m.demoPin)}
                  className={`w-full min-h-[40px] py-2 px-3 border rounded-xl text-xs font-bold flex items-center justify-between transition cursor-pointer ${m.softBg} ${m.softText}`}
                >
                  <span>{m.demoTitle}</span>
                  <span className="font-mono text-[11px] opacity-80">
                    {m.demoId} / {m.demoPin}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </form>
    </div>
  );
};

interface LoginInterfaceViewProps {
  initialRole?: UserRole;
  onBack: () => void;
  onSuccessRole: (role: UserRole) => void;
}

export const LoginInterfaceView: React.FC<LoginInterfaceViewProps> = ({
  initialRole = 'admin',
  onBack,
  onSuccessRole
}) => {
  return (
    <div className="max-w-5xl mx-auto py-2 sm:py-6 space-y-4">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-xs sm:text-sm font-bold text-slate-700 transition cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>মূল পেজে (নোটিশ ও বকেয়া তালিকা) ফিরে যান</span>
      </button>

      <div className="grid grid-cols-1 lg:grid-cols-12 rounded-2xl overflow-hidden border border-slate-200 shadow-sm bg-white items-stretch">
        {/* Left Brand & Role Overview Showcase */}
        <div className="lg:col-span-5 bg-gradient-to-br from-[#042F24] via-[#064E3B] to-[#0B3B2E] text-white p-6 sm:p-8 flex flex-col justify-between gap-6">
          <div className="space-y-4">
            <div className="flex items-center gap-3.5">
              <img
                src={somitiTrustEmblem}
                alt="শিলক বাজার ব্যবসায়ী সমিতি"
                referrerPolicy="no-referrer"
                className="w-14 h-14 rounded-2xl object-cover bg-[#064e3b] border border-amber-300/45 shadow-sm shrink-0"
              />
              <div>
                <h2 className="text-lg sm:text-xl font-bold text-white leading-snug">
                  শিলক বাজার ব্যবসায়ী সমিতি-২০২৭
                </h2>
                <p className="text-xs text-emerald-200">
                  শিলক বাজার, রাঙ্গুনিয়া, চট্টগ্রাম
                </p>
              </div>
            </div>

            <div className="space-y-2 pt-2">
              <h3 className="text-xl sm:text-2xl font-bold text-amber-300 leading-snug">
                নিরাপদ ডিজিটাল লগইন পোর্টাল
              </h3>
              <p className="text-xs sm:text-sm text-emerald-100/90 leading-relaxed">
                আপনার নির্ধারিত প্যানেল নির্বাচন করে দৈনিক সঞ্চয়, ঋণ হিসাব, পাসবুক ও গুগল শিট পরিচালনা করুন।
              </p>
            </div>

            <div className="space-y-2.5 pt-2 text-xs">
              <div className="flex items-start gap-2.5 bg-white/10 p-3 rounded-xl border border-white/10">
                <ShieldCheck className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold text-white block">এডমিন প্যানেল</span>
                  <span className="text-emerald-100/80 text-[11px]">
                    সদস্য ব্যবস্থাপনা, ঋণ অনুমোদন, গুগল শিট সিঙ্ক ও বছর-শেষ হিসাব
                  </span>
                </div>
              </div>

              <div className="flex items-start gap-2.5 bg-white/10 p-3 rounded-xl border border-white/10">
                <Coins className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                <div>
                  <span className="font-extrabold text-white block">কালেকশন ম্যান পোর্টাল</span>
                  <span className="text-emerald-100/80 text-[11px]">
                    দৈনিক কিস্তি আদায়, অফলাইন এন্ট্রি, ছবি থেকে স্ক্যান ও WhatsApp SMS
                  </span>
                </div>
              </div>

              <div className="flex items-start gap-2.5 bg-white/10 p-3 rounded-xl border border-white/10">
                <BookOpen className="w-4 h-4 text-emerald-300 shrink-0 mt-0.5" />
                <div>
                  <span className="font-extrabold text-white block">সদস্য ডিজিটাল পাসবুক</span>
                  <span className="text-emerald-100/80 text-[11px]">
                    মাসিক জমা, তারিখভিত্তিক বকেয়া, ঋণ ও ব্যাংকিং স্টেটমেন্ট PDF
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-white/15 flex items-center justify-between text-[11px] text-emerald-200">
            <span className="flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5 text-amber-300" />
              জানুয়ারি – ডিসেম্বর চক্র
            </span>
            <span className="flex items-center gap-1">
              <FileSpreadsheet className="w-3.5 h-3.5 text-amber-300" />
              ক্লাউড ও গুগল শিট ব্যাকআপ
            </span>
          </div>
        </div>

        {/* Right Interactive Role Login Form */}
        <div className="lg:col-span-7 p-5 sm:p-8 flex flex-col justify-center bg-white">
          <div className="mb-5">
            <h3 className="text-lg sm:text-xl font-black text-slate-900">
              প্যানেল নির্বাচন করে লগইন করুন
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              এডমিন, কালেকশন ম্যান অথবা সদস্য — আপনার অ্যাকাউন্ট ধরন বেছে নিন
            </p>
          </div>

          <LoginPanelForm initialRole={initialRole} onSuccessRole={onSuccessRole} />
        </div>
      </div>
    </div>
  );
};

interface LoginModalProps {
  isOpen: boolean;
  initialRole?: UserRole;
  onClose: () => void;
  onSuccessRole?: (role: UserRole) => void;
}

export const LoginModal: React.FC<LoginModalProps> = ({
  isOpen,
  initialRole = 'admin',
  onClose,
  onSuccessRole
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-slate-950/75 backdrop-blur-xs no-print">
      <div className="relative w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200 overflow-hidden max-h-[92vh] overflow-y-auto pb-safe">
        <div className="bg-gradient-to-r from-[#042F24] to-[#064E3B] px-5 py-4 text-white flex items-center justify-between">
          <div>
            <h3 className="font-extrabold text-base sm:text-lg">নিরাপদ লগইন পোর্টাল</h3>
            <p className="text-xs text-emerald-200">শিলক বাজার ব্যবসায়ী সমিতি-২০২৭</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full text-emerald-200 hover:text-white hover:bg-white/10 transition cursor-pointer"
            aria-label="বন্ধ করুন"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 sm:p-6">
          <LoginPanelForm initialRole={initialRole} onSuccessRole={onSuccessRole} onDone={onClose} />
        </div>
      </div>
    </div>
  );
};
