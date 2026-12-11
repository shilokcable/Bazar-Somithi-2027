import React from 'react';
import { useSomiti } from '../context/SomitiContext';
import { Volume2 } from 'lucide-react';

export const NoticeBanner: React.FC = () => {
  const { notices } = useSomiti();

  if (!notices.urgentNoticeActive || !notices.urgentNoticeBn) {
    return null;
  }

  return (
    <div className="w-full no-print">
      <div className="relative overflow-hidden bg-[#1C1917] text-stone-100 border-b border-stone-800">
        <div className="max-w-7xl mx-auto flex items-stretch">
          <div className="flex items-center gap-1.5 bg-[#7F1D1D] text-amber-200 px-3 sm:px-4 py-1.5 text-xs font-bold tracking-wide flex-shrink-0 z-10 border-r border-stone-800 whitespace-nowrap">
            <Volume2 className="w-3.5 h-3.5 text-amber-300 shrink-0" />
            <span className="hidden sm:inline">জরুরী ঘোষণা</span>
            <span className="sm:hidden">জরুরী</span>
          </div>

          <div
            className="flex-1 overflow-hidden py-1.5 flex items-center relative"
            title="মাউস বা স্পর্শ রাখলে নোটিশটি থেমে যাবে"
          >
            <div
              className={`${
                notices.scrollSpeed === 'slow'
                  ? 'animate-marquee-slow'
                  : notices.scrollSpeed === 'normal'
                  ? 'animate-marquee-normal'
                  : 'animate-marquee-medium'
              } whitespace-nowrap text-xs sm:text-sm font-semibold text-white px-4`}
            >
              {notices.urgentNoticeBn} &nbsp;&bull;&nbsp; শিলক বাজার ব্যবসায়ী সমিতি &nbsp;&bull;&nbsp;{' '}
              {notices.urgentNoticeBn}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
