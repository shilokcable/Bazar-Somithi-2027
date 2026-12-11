import React from 'react';
import somitiTrustEmblem from '../../assets/images/traditional_matir_bank_logo_1796993199212.jpg';

interface SomitiLogoProps {
  size?: 'sm' | 'md' | 'lg' | 'xl';
  showText?: boolean;
}

export const SomitiLogo: React.FC<SomitiLogoProps> = ({ size = 'md', showText = true }) => {
  const sizeMap = {
    sm: 'w-9 h-9',
    md: 'w-10 h-10 sm:w-11 sm:h-11',
    lg: 'w-16 h-16 sm:w-20 sm:h-20',
    xl: 'w-24 h-24 sm:w-28 sm:h-28'
  };

  return (
    <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
      <div
        className={`relative ${sizeMap[size]} flex-shrink-0 rounded-xl sm:rounded-2xl overflow-hidden shadow-sm border border-amber-500/40 bg-[#064e3b]`}
      >
        <img
          src={somitiTrustEmblem}
          alt="শিলক বাজার ব্যবসায়ী সমিতি-২০২৭ লোগো"
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover"
        />
      </div>

      {showText && (
        <div className="flex flex-col min-w-0">
          <span className="font-display-bn font-bold text-sm sm:text-base text-slate-950 tracking-tight leading-tight truncate">
            শিলক বাজার ব্যবসায়ী সমিতি-২০২৭
          </span>
        </div>
      )}
    </div>
  );
};
