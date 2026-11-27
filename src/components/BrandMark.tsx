import { useState } from 'react';

interface BrandMarkProps {
  size?: 'sm' | 'md' | 'lg';
  showText?: boolean;
}

export function BrandMark({ size = 'md', showText = true }: BrandMarkProps) {
  const [imgFailed, setImgFailed] = useState(false);

  const dim = size === 'sm' ? 'w-8 h-8' : size === 'lg' ? 'w-11 h-11' : 'w-9 h-9';
  const textSize = size === 'sm' ? 'text-lg' : size === 'lg' ? 'text-2xl' : 'text-xl';

  return (
    <div className="inline-flex items-center gap-2.5 bg-transparent border-0 select-none shrink-0">
      {!imgFailed ? (
        <img
          src="https://i.imgur.com/wqGMECB.png"
          alt="Alselm Emblem"
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className={`${dim} object-contain bg-transparent border-0 rounded-none shadow-none shrink-0`}
        />
      ) : (
        <svg
          viewBox="0 0 48 48"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className={`${dim} bg-transparent border-0 shrink-0`}
          aria-label="Alselm Emblem"
        >
          <circle cx="24" cy="24" r="19" stroke="#D4AF37" strokeWidth="1.75" />
          <path d="M24 9V37M14 17H34M14 17L10 27C10 29.2 11.8 31 14 31C16.2 31 18 29.2 18 27L14 17ZM34 17L30 27C30 29.2 31.8 31 34 31C36.2 31 38 29.2 38 27L34 17ZM18 37H30" stroke="#D4AF37" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )}
      {showText && (
        <span className={`font-cinzel ${textSize} font-bold tracking-[0.08em] text-stone-900 dark:text-[#F4E7C1] whitespace-nowrap`}>
          Alselm
        </span>
      )}
    </div>
  );
}
