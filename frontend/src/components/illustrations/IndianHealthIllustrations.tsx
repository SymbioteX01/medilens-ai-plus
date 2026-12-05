import React from 'react';

export const MediLensLogo: React.FC<{ size?: number; showText?: boolean }> = ({
  size = 38,
  showText = true,
}) => (
  <div className="inline-flex items-center gap-2.5 select-none">
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <rect width="64" height="64" rx="16" fill="#0B625B" />
      <circle cx="29" cy="29" r="14" stroke="#E9E2D3" strokeWidth="3.5" />
      <path d="M29 22V36M22 29H36" stroke="#E99A36" strokeWidth="3.5" strokeLinecap="round" />
      <path d="M39.5 39.5L49.5 49.5" stroke="#B9D8CF" strokeWidth="4.2" strokeLinecap="round" />
      <circle cx="48" cy="16" r="4" fill="#E99A36" />
    </svg>
    {showText && (
      <div className="flex flex-col leading-none">
        <span className="text-lg font-extrabold tracking-tight text-ink-primary">
          MediLens <span className="text-teal-deep">AI+</span>
        </span>
        <span className="text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
          HealGen • India
        </span>
      </div>
    )}
  </div>
);

export const HeroHealthcareIllustration: React.FC<{ className?: string }> = ({ className = '' }) => (
  <svg
    viewBox="0 0 560 440"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    role="img"
    aria-label="Illustration of an Indian family calmly understanding a medical lab report with MediLens AI+"
  >
    {/* Warm ambient backdrop */}
    <rect x="24" y="24" width="512" height="392" rx="32" fill="#E9E2D3" fillOpacity="0.6" />
    <circle cx="455" cy="98" r="56" fill="#B9D8CF" fillOpacity="0.55" />
    <circle cx="105" cy="340" r="42" fill="#E99A36" fillOpacity="0.22" />

    {/* Clinic / Home Desk Surface */}
    <rect x="64" y="346" width="432" height="14" rx="7" fill="#0B625B" fillOpacity="0.18" />

    {/* Parent / Patient Figure (Warm Indian attire) */}
    <g>
      {/* Shoulders / Kurta */}
      <path
        d="M92 346C92 295 125 268 168 268C211 268 244 295 244 346H92Z"
        fill="#A95F4C"
      />
      {/* Dupatta / Scarf accent */}
      <path
        d="M126 274C144 298 184 316 226 322"
        stroke="#E99A36"
        strokeWidth="9"
        strokeLinecap="round"
      />
      {/* Neck & Head */}
      <rect x="157" y="242" width="22" height="28" rx="10" fill="#B67856" />
      <circle cx="168" cy="212" r="34" fill="#C48763" />
      {/* Hair & Bindi */}
      <path
        d="M134 210C134 186 150 174 170 174C190 174 202 188 202 210C193 196 182 190 168 190C152 190 142 196 134 210Z"
        fill="#1F2B2A"
      />
      <circle cx="170" cy="199" r="2.5" fill="#A95F4C" />
      {/* Calm smile */}
      <path d="M161 224C165 228 172 228 176 224" stroke="#5A3323" strokeWidth="2.4" strokeLinecap="round" />
    </g>

    {/* Doctor / Health Guide Figure */}
    <g>
      {/* Coat */}
      <path
        d="M326 346C326 292 360 264 404 264C448 264 480 292 480 346H326Z"
        fill="#FFFFFF"
        stroke="#D4CCBC"
        strokeWidth="2"
      />
      {/* Inner teal shirt */}
      <path d="M384 266L404 316L424 266H384Z" fill="#0B625B" />
      {/* Stethoscope */}
      <path
        d="M378 272C370 302 382 324 404 324C426 324 438 302 430 272"
        stroke="#0B625B"
        strokeWidth="4"
        strokeLinecap="round"
      />
      <circle cx="404" cy="328" r="7" fill="#E99A36" />
      {/* Head */}
      <rect x="393" y="238" width="22" height="28" rx="10" fill="#A76E4E" />
      <circle cx="404" cy="206" r="34" fill="#B57B59" />
      <path
        d="M370 202C372 178 388 168 405 168C424 168 438 180 438 202C427 190 416 186 404 186C390 186 380 191 370 202Z"
        fill="#1E2726"
      />
      {/* Glasses */}
      <rect x="382" y="198" width="18" height="12" rx="4" stroke="#0B625B" strokeWidth="2.4" />
      <rect x="408" y="198" width="18" height="12" rx="4" stroke="#0B625B" strokeWidth="2.4" />
      <line x1="400" y1="204" x2="408" y2="204" stroke="#0B625B" strokeWidth="2.4" />
      <path d="M397 221C401 225 408 225 412 221" stroke="#5A3323" strokeWidth="2.4" strokeLinecap="round" />
    </g>

    {/* Central MediLens Tablet / Report Card */}
    <g filter="url(#shadow1)">
      <rect x="192" y="88" width="186" height="224" rx="20" fill="#FFFFFF" stroke="#0B625B" strokeWidth="2.5" />
      <rect x="208" y="104" width="154" height="32" rx="10" fill="#0B625B" />
      <circle cx="225" cy="120" r="7" fill="#E99A36" />
      <rect x="240" y="116" width="84" height="8" rx="4" fill="#FFFFFF" />

      {/* Lab Row 1 */}
      <rect x="208" y="150" width="154" height="44" rx="10" fill="#F5F1E8" />
      <rect x="218" y="160" width="76" height="7" rx="3.5" fill="#0B625B" />
      <rect x="218" y="174" width="112" height="6" rx="3" fill="#6E7E7B" fillOpacity="0.6" />
      <rect x="318" y="160" width="34" height="18" rx="9" fill="#B9D8CF" />

      {/* Lab Row 2 */}
      <rect x="208" y="204" width="154" height="44" rx="10" fill="#FDF3E4" />
      <rect x="218" y="214" width="88" height="7" rx="3.5" fill="#A95F4C" />
      <rect x="218" y="228" width="102" height="6" rx="3" fill="#6E7E7B" fillOpacity="0.6" />
      <rect x="318" y="214" width="34" height="18" rx="9" fill="#E99A36" fillOpacity="0.35" />

      {/* Multilingual speech bubble */}
      <rect x="208" y="260" width="154" height="36" rx="10" fill="#E6F1EF" />
      <text x="220" y="283" fill="#0B625B" fontSize="13" fontWeight="700" fontFamily="Manrope, Noto Sans Devanagari, sans-serif">
        हिन्दी • मराठी • தமிழ் • اردو
      </text>
    </g>

    {/* Floating Language Pill */}
    <rect x="64" y="64" width="142" height="40" rx="20" fill="#FFFFFF" stroke="#DFD8C8" strokeWidth="1.5" />
    <circle cx="86" cy="84" r="9" fill="#E99A36" />
    <text x="103" y="88" fill="#162422" fontSize="12" fontWeight="700" fontFamily="Manrope, sans-serif">
      13 Languages
    </text>

    {/* Floating Confidence Pill */}
    <rect x="352" y="54" width="156" height="40" rx="20" fill="#0B625B" />
    <circle cx="374" cy="74" r="8" fill="#B9D8CF" />
    <text x="390" y="78" fill="#FFFFFF" fontSize="12" fontWeight="700" fontFamily="Manrope, sans-serif">
      Range-Grounded
    </text>

    <defs>
      <filter id="shadow1" x="176" y="76" width="218" height="256" filterUnits="userSpaceOnUse">
        <feDropShadow dx="0" dy="8" stdDeviation="8" floodColor="#0B625B" floodOpacity="0.12" />
      </filter>
    </defs>
  </svg>
);

export const SafetyShieldIllustration: React.FC<{ className?: string }> = ({ className = '' }) => (
  <svg
    viewBox="0 0 220 200"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <rect x="16" y="16" width="188" height="168" rx="28" fill="#E6F1EF" />
    <path
      d="M110 38L162 58V98C162 132 139 158 110 168C81 158 58 132 58 98V58L110 38Z"
      fill="#0B625B"
    />
    <path
      d="M110 52L148 67V98C148 123 131 143 110 152C89 143 72 123 72 98V67L110 52Z"
      fill="#FFFFFF"
      fillOpacity="0.12"
    />
    <path
      d="M94 102L105 113L128 88"
      stroke="#E99A36"
      strokeWidth="6.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);
