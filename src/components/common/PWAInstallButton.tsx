import React, { useState } from 'react';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import { Smartphone, Download, Check, X, Share2, PlusSquare } from 'lucide-react';

export const PWAInstallButton: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState(false);

  // If already installed and running standalone as an app, hide or show badge
  if (isInstalled) {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
        <Smartphone className="w-3.5 h-3.5 text-emerald-600" />
        <span>Android App সক্রিয়</span>
      </span>
    );
  }

  return (
    <>
      {/* 1. Android / Chromium One-Click Direct Install Button */}
      {isInstallable ? (
        <button
          onClick={install}
          className={`inline-flex items-center gap-1.5 font-bold rounded-xl shadow-sm transition active:scale-95 cursor-pointer whitespace-nowrap shrink-0 ${
            compact
              ? 'min-h-[38px] px-2.5 sm:px-3 py-1.5 bg-[#003594] hover:bg-[#002875] text-white text-xs'
              : 'min-h-[42px] px-4 py-2 bg-[#003594] hover:bg-[#002875] text-white text-xs sm:text-sm'
          }`}
          title="ফোনে এন্ড্রয়েড অ্যাপ হিসেবে ইন্সটল করুন"
        >
          <Smartphone className="w-3.5 h-3.5 text-amber-300 shrink-0" />
          <span className="sm:hidden">অ্যাপ</span>
          <span className="hidden sm:inline">অ্যাপ ইন্সটল করুন</span>
          <Download className="hidden sm:inline w-3.5 h-3.5 opacity-80" />
        </button>
      ) : (
        /* Fallback Guide for Android / iOS phones */
        <button
          onClick={() => setShowGuideModal(true)}
          className={`inline-flex items-center gap-1 font-bold rounded-xl border transition active:scale-95 cursor-pointer whitespace-nowrap shrink-0 ${
            compact
              ? 'min-h-[38px] px-2.5 py-1 bg-blue-50 hover:bg-blue-100 text-[#003594] border-blue-200 text-xs'
              : 'min-h-[40px] px-3.5 py-1.5 bg-blue-50 hover:bg-blue-100 text-[#003594] border-blue-200 text-xs'
          }`}
          title="অ্যান্ড্রয়েড ফোনে অ্যাপ আকারে ব্যবহার করার নিয়ম"
        >
          <Smartphone className="w-3.5 h-3.5 text-[#003594] shrink-0" />
          <span className="sm:hidden">অ্যাপ</span>
          <span className="hidden sm:inline">Android App গাইড</span>
        </button>
      )}

      {/* Guide Modal for Manual Android & iOS Home Screen Addition */}
      {showGuideModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs">
          <div className="bg-white rounded-3xl max-w-sm w-full p-6 shadow-2xl border border-emerald-200 space-y-4 animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2 text-emerald-800">
                <Smartphone className="w-5 h-5 text-emerald-600" />
                <h4 className="font-extrabold text-sm sm:text-base text-slate-900">
                  ফোনে এন্ড্রয়েড অ্যাপ ইন্সটল করার নিয়ম
                </h4>
              </div>
              <button onClick={() => setShowGuideModal(false)} className="text-slate-400 hover:text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs text-slate-700">
              <div className="p-3 bg-emerald-50 rounded-2xl border border-emerald-100 space-y-1.5">
                <span className="font-black text-emerald-950 block">📱 অ্যান্ড্রয়েড (Chrome ব্রাউজার):</span>
                <p className="leading-relaxed">
                  ১. উপরে ডানদিকের তিনটি ডট (<strong>&vellip;</strong>) এ চাপ দিন।<br />
                  ২. <strong>"Install app"</strong> অথবা <strong>"Add to Home screen"</strong> (হোম স্ক্রিনে যোগ করুন) বাটনে চাপ দিন।<br />
                  ৩. সাথে সাথে আপনার ফোনের স্ক্রিনে অফিসিয়াল অ্যাপ আইকন হিসেবে যোগ হয়ে যাবে।
                </p>
              </div>

              <div className="p-3 bg-slate-50 rounded-2xl border border-slate-200 space-y-1.5">
                <span className="font-black text-slate-900 block">🍎 আইফোন (Safari ব্রাউজার):</span>
                <p className="leading-relaxed">
                  ১. নিচে থাকা <Share2 className="w-3.5 h-3.5 inline mx-0.5" /> <strong>Share</strong> বাটনে চাপ দিন।<br />
                  ২. একটু নিচে নেমে <strong>"Add to Home Screen"</strong> নির্বাচন করুন।
                </p>
              </div>
            </div>

            <button
              onClick={() => setShowGuideModal(false)}
              className="w-full py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs rounded-xl shadow-sm transition"
            >
              বুঝেছি, বন্ধ করুন
            </button>
          </div>
        </div>
      )}
    </>
  );
};
