import React from 'react';

export const MediLensLogo: React.FC<{ size?: number; showText?: boolean; subtitle?: string }> = ({
  size = 38,
  showText = true,
  subtitle = 'HealGen • India',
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
      <rect width="64" height="64" rx="16" fill="#087F5B" />
      <path
        d="M32 50C32 50 13 38.5 13 24.5C13 18.7 17.5 14 23 14C26.7 14 30 16.1 32 19.2C34 16.1 37.3 14 41 14C46.5 14 51 18.7 51 24.5C51 38.5 32 50 32 50Z"
        fill="#0B625B"
        stroke="#E5F5EE"
        strokeWidth="2.5"
      />
      <path
        d="M17 30H24L27.5 22L32.5 37L36.5 26L39.5 30H47"
        stroke="#FFFFFF"
        strokeWidth="3.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="49" cy="15" r="4" fill="#F2B84B" />
    </svg>
    {showText && (
      <div className="flex flex-col leading-none">
        <span className="text-lg font-extrabold tracking-tight text-ink-primary">
          MediLens <span className="text-emerald-brand">AI+</span>
        </span>
        <span className="mt-0.5 text-[10px] font-semibold tracking-wide text-ink-muted">
          {subtitle}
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
    {/* Warm Indian ivory backdrop & subtle India Gate heritage arch silhouette */}
    <rect x="20" y="20" width="520" height="400" rx="32" fill="#F2EFE6" />
    <circle cx="445" cy="96" r="64" fill="#E5F5EE" />
    <circle cx="110" cy="340" r="52" fill="#FEF7E7" />

    {/* Subtle India Gate silhouette in warm sandstone tone */}
    <g opacity="0.32" fill="#D5C8AE">
      <rect x="330" y="96" width="128" height="16" rx="3" />
      <rect x="342" y="112" width="104" height="14" rx="2" />
      <path d="M352 126H436V292H414V208C414 190 404 178 394 178C384 178 374 190 374 208V292H352V126Z" />
      <rect x="322" y="292" width="144" height="10" rx="4" />
    </g>

    {/* Ground surface */}
    <rect x="52" y="346" width="456" height="14" rx="7" fill="#0B625B" fillOpacity="0.14" />

    {/* Senior Grandfather Figure (Left, warm kurta) */}
    <g>
      <path d="M74 346C74 294 106 266 146 266C186 266 218 294 218 346H74Z" fill="#EFECE3" stroke="#D5D0C3" strokeWidth="1.5" />
      <path d="M132 266H160L154 316H138L132 266Z" fill="#087F5B" fillOpacity="0.18" />
      <rect x="135" y="238" width="22" height="28" rx="10" fill="#B57B59" />
      <circle cx="146" cy="208" r="32" fill="#C48763" />
      {/* Silver hair & kind smile */}
      <path
        d="M114 202C116 178 132 168 148 168C164 168 178 180 178 202C168 190 158 186 146 186C134 186 124 191 114 202Z"
        fill="#DCDFE0"
      />
      <rect x="126" y="201" width="16" height="10" rx="4" stroke="#0B625B" strokeWidth="2" />
      <rect x="150" y="201" width="16" height="10" rx="4" stroke="#0B625B" strokeWidth="2" />
      <line x1="142" y1="206" x2="150" y2="206" stroke="#0B625B" strokeWidth="2" />
      <path d="M139 222C143 226 150 226 154 222" stroke="#5A3323" strokeWidth="2.2" strokeLinecap="round" />
    </g>

    {/* Grandmother Figure (Center-right warm saffron saree) */}
    <g>
      <path d="M350 346C350 296 380 270 418 270C456 270 486 296 486 346H350Z" fill="#F2B84B" />
      <path d="M372 276C394 300 434 316 472 324" stroke="#0B625B" strokeWidth="10" strokeLinecap="round" />
      <rect x="407" y="242" width="22" height="28" rx="10" fill="#B57B59" />
      <circle cx="418" cy="214" r="30" fill="#C48763" />
      <path
        d="M388 212C388 189 402 178 418 178C435 178 448 190 448 212C438 198 429 193 418 193C406 193 396 198 388 212Z"
        fill="#394342"
      />
      <circle cx="418" cy="202" r="2.3" fill="#B94A3E" />
      <path d="M412 225C416 229 422 229 426 225" stroke="#5A3323" strokeWidth="2.2" strokeLinecap="round" />
    </g>

    {/* Central MediLens Smart Report Card */}
    <g filter="url(#heroShadow)">
      <rect x="192" y="74" width="188" height="236" rx="22" fill="#FFFFFF" stroke="#BEE3D3" strokeWidth="2" />
      <rect x="208" y="90" width="156" height="36" rx="12" fill="#087F5B" />
      <circle cx="226" cy="108" r="8" fill="#F2B84B" />
      <rect x="242" y="104" width="90" height="8" rx="4" fill="#FFFFFF" />

      {/* Documented Finding Row */}
      <rect x="208" y="140" width="156" height="48" rx="12" fill="#F8F7F2" stroke="#E3E6E1" />
      <rect x="218" y="151" width="76" height="7" rx="3.5" fill="#0B625B" />
      <rect x="218" y="166" width="110" height="6" rx="3" fill="#697F7D" fillOpacity="0.65" />
      <rect x="322" y="150" width="32" height="18" rx="9" fill="#E5F5EE" />

      {/* Plain Language Explanation Row */}
      <rect x="208" y="198" width="156" height="48" rx="12" fill="#FEF7E7" stroke="#F2B84B" strokeOpacity="0.5" />
      <rect x="218" y="209" width="92" height="7" rx="3.5" fill="#A66E0E" />
      <rect x="218" y="224" width="122" height="6" rx="3" fill="#697F7D" fillOpacity="0.65" />

      {/* 13 Languages pill inside card */}
      <rect x="208" y="256" width="156" height="38" rx="12" fill="#E5F5EE" />
      <text
        x="221"
        y="280"
        fill="#0B625B"
        fontSize="12.5"
        fontWeight="700"
        fontFamily="Manrope, Noto Sans Devanagari, sans-serif"
      >
        हिन्दी • বাংলা • தமிழ் • اردو
      </text>
    </g>

    {/* Floating 13 Languages Pill */}
    <rect x="52" y="54" width="146" height="40" rx="20" fill="#FFFFFF" stroke="#E3E6E1" strokeWidth="1.5" />
    <circle cx="74" cy="74" r="9" fill="#F2B84B" />
    <text x="91" y="78" fill="#152B2A" fontSize="12" fontWeight="700" fontFamily="Manrope, sans-serif">
      13 Languages
    </text>

    {/* Floating Range-Grounded Pill */}
    <rect x="358" y="48" width="160" height="40" rx="20" fill="#0B625B" />
    <circle cx="380" cy="68" r="8" fill="#E5F5EE" />
    <text x="396" y="72" fill="#FFFFFF" fontSize="12" fontWeight="700" fontFamily="Manrope, sans-serif">
      Range-Grounded
    </text>

    <defs>
      <filter id="heroShadow" x="176" y="64" width="220" height="268" filterUnits="userSpaceOnUse">
        <feDropShadow dx="0" dy="10" stdDeviation="10" floodColor="#0B625B" floodOpacity="0.10" />
      </filter>
    </defs>
  </svg>
);

export const UploadBannerIllustration: React.FC<{ className?: string }> = ({ className = '' }) => (
  <svg
    viewBox="0 0 180 140"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <rect x="18" y="14" width="144" height="112" rx="24" fill="#FFFFFF" fillOpacity="0.7" />
    <rect x="46" y="20" width="84" height="102" rx="14" fill="#FFFFFF" stroke="#BEE3D3" strokeWidth="2" />
    <rect x="60" y="34" width="56" height="8" rx="4" fill="#087F5B" />
    <rect x="60" y="52" width="44" height="6" rx="3" fill="#9BB5AA" />
    <rect x="60" y="65" width="52" height="6" rx="3" fill="#9BB5AA" />
    <rect x="60" y="78" width="38" height="6" rx="3" fill="#9BB5AA" />
    <rect x="60" y="94" width="56" height="14" rx="7" fill="#E5F5EE" />
    {/* Green checkmark shield badge */}
    <circle cx="128" cy="96" r="20" fill="#087F5B" />
    <path d="M120 96L125.5 101.5L136.5 90.5" stroke="#FFFFFF" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
    {/* Saffron sparkle */}
    <circle cx="38" cy="40" r="6" fill="#F2B84B" />
  </svg>
);

export const CompanionAvatarIllustration: React.FC<{ className?: string }> = ({ className = '' }) => (
  <svg
    viewBox="0 0 160 150"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <circle cx="80" cy="78" r="64" fill="#E5F5EE" />
    {/* Head / Visor */}
    <rect x="42" y="32" width="76" height="58" rx="26" fill="#FFFFFF" stroke="#087F5B" strokeWidth="3" />
    <rect x="52" y="44" width="56" height="32" rx="16" fill="#152B2A" />
    {/* Friendly glowing eyes & smile */}
    <circle cx="68" cy="58" r="4.5" fill="#5CE1B8" />
    <circle cx="92" cy="58" r="4.5" fill="#5CE1B8" />
    <path d="M74 67C77 70 83 70 86 67" stroke="#5CE1B8" strokeWidth="2.5" strokeLinecap="round" />
    {/* Antenna */}
    <line x1="80" y1="32" x2="80" y2="20" stroke="#087F5B" strokeWidth="3" strokeLinecap="round" />
    <circle cx="80" cy="17" r="5" fill="#F2B84B" />
    {/* Coat & Stethoscope */}
    <path d="M44 134C44 108 59 96 80 96C101 96 116 108 116 134H44Z" fill="#FFFFFF" stroke="#BEE3D3" strokeWidth="2.5" />
    <path d="M68 98L80 120L92 98H68Z" fill="#087F5B" />
    <path d="M62 100C58 116 66 128 80 128C94 128 102 116 98 100" stroke="#0B625B" strokeWidth="3" strokeLinecap="round" />
    <circle cx="80" cy="129" r="4.5" fill="#F2B84B" />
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
    <rect x="16" y="16" width="188" height="168" rx="28" fill="#E5F5EE" />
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
      stroke="#F2B84B"
      strokeWidth="6.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);
