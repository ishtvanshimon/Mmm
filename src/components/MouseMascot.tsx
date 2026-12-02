import React from 'react';

interface MouseMascotProps {
  variant?: 'welcome' | 'empty' | 'avatar';
  className?: string;
}

export const MouseMascot: React.FC<MouseMascotProps> = ({
  variant = 'welcome',
  className = '',
}) => {
  const showSpoon = variant !== 'avatar';
  return (
    <svg
      viewBox="0 0 160 160"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label="Meal Management Mouse chef mascot"
      className={className}
    >
      {/* Subtle warm cream backdrop halo */}
      <circle cx="80" cy="84" r="68" fill="#F5F0E6" stroke="#C6A46A" strokeOpacity="0.35" strokeWidth="1.5" />

      {/* Wooden cooking spoon held to the right */}
      {showSpoon && (
        <g transform="rotate(18 120 96)">
          <rect x="116" y="70" width="6" height="58" rx="3" fill="#C6A46A" />
          <ellipse cx="119" cy="60" rx="10" ry="14" fill="#C6A46A" />
          <ellipse cx="119" cy="59" rx="6" ry="9" fill="#B18E52" fillOpacity="0.45" />
        </g>
      )}

      {/* Rounded mouse ears */}
      <circle cx="48" cy="66" r="19" fill="#E8DFCE" stroke="#173D30" strokeWidth="2" />
      <circle cx="48" cy="66" r="11" fill="#C47C62" fillOpacity="0.35" />
      <circle cx="112" cy="66" r="19" fill="#E8DFCE" stroke="#173D30" strokeWidth="2" />
      <circle cx="112" cy="66" r="11" fill="#C47C62" fillOpacity="0.35" />

      {/* Apron & torso */}
      <path
        d="M48 134C48 111 62 98 80 98C98 98 112 111 112 134V140H48V134Z"
        fill="#FFFDF7"
        stroke="#173D30"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      {/* Forest-green apron straps */}
      <path d="M62 103V122M98 103V122" stroke="#173D30" strokeWidth="2" strokeLinecap="round" />
      {/* Apron pocket with subtle gold trim */}
      <path
        d="M66 122H94V131C94 134 91 136 88 136H72C69 136 66 134 66 131V122Z"
        fill="#F5F0E6"
        stroke="#C6A46A"
        strokeWidth="1.5"
      />

      {/* Mouse head */}
      <ellipse
        cx="80"
        cy="82"
        rx="29"
        ry="25"
        fill="#FFFDF7"
        stroke="#173D30"
        strokeWidth="2"
      />

      {/* Forest-green chef toque hat */}
      <path
        d="M55 56C49 56 45 50 47 44C49 38 55 36 60 38C64 29 72 25 80 25C88 25 96 29 100 38C105 36 111 38 113 44C115 50 111 56 105 56H55Z"
        fill="#173D30"
      />
      <rect x="55" y="55" width="50" height="10" rx="3" fill="#102B23" />
      <line x1="57" y1="60" x2="103" y2="60" stroke="#C6A46A" strokeWidth="1.5" strokeOpacity="0.85" />

      {/* Gentle eyes */}
      <circle cx="69" cy="79" r="3" fill="#102B23" />
      <circle cx="91" cy="79" r="3" fill="#102B23" />
      <circle cx="70" cy="78" r="1" fill="#FFFDF7" />
      <circle cx="92" cy="78" r="1" fill="#FFFDF7" />

      {/* Warm terracotta nose & gentle smile */}
      <ellipse cx="80" cy="87" rx="4.5" ry="3.2" fill="#C47C62" />
      <path
        d="M74 93C76.5 96 83.5 96 86 93"
        stroke="#102B23"
        strokeWidth="1.8"
        strokeLinecap="round"
      />

      {/* Delicate whiskers */}
      <path
        d="M58 86L42 83M58 91L43 93M102 86L118 83M102 91L117 93"
        stroke="#A5B6A1"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
};
