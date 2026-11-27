import type { KeyboardEvent } from 'react';
import { Check } from 'lucide-react';

export const INDIAN_APPLIANCES = [
  'Gas Stove',
  'Pressure Cooker',
  'Kadai / Tawa',
  'Mixie',
  'Air Fryer',
  'Microwave / OTG',
] as const;

export type IndianAppliance = (typeof INDIAN_APPLIANCES)[number];

interface IndianKitchenSvgProps {
  selected: string[];
  onToggle: (appliance: string) => void;
}

export function IndianKitchenSvg({
  selected,
  onToggle,
}: IndianKitchenSvgProps) {
  const isSelected = (name: string) => selected.includes(name);

  function handleKeyDown(e: KeyboardEvent<SVGGElement>, name: string) {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onToggle(name);
    }
  }

  return (
    <div className="space-y-3.5">
      {/* Interactive Illustrated Indian Kitchen Counter */}
      <div className="rounded-xl border border-[#E4DDD0] bg-[#FAF7F2] p-3 sm:p-4 overflow-hidden">
        <svg
          viewBox="0 0 720 310"
          className="w-full h-auto select-none"
          role="group"
          aria-label="Interactive Indian kitchen counter appliance selector"
        >
          {/* Back wall & subtle tile grid */}
          <rect
            x="0"
            y="0"
            width="720"
            height="236"
            rx="10"
            fill="#F6F1E8"
          />
          <line x1="0" y1="78" x2="720" y2="78" stroke="#E4DDD0" strokeWidth="1" />
          <line x1="0" y1="156" x2="720" y2="156" stroke="#E4DDD0" strokeWidth="1" />
          <line x1="180" y1="0" x2="180" y2="236" stroke="#E4DDD0" strokeWidth="1" />
          <line x1="360" y1="0" x2="360" y2="236" stroke="#E4DDD0" strokeWidth="1" />
          <line x1="540" y1="0" x2="540" y2="236" stroke="#E4DDD0" strokeWidth="1" />

          {/* Upper Wooden Shelf */}
          <rect
            x="38"
            y="34"
            width="230"
            height="10"
            rx="3"
            fill="#E4DDD0"
            stroke="#575148"
            strokeWidth="1.25"
          />
          {/* Decorative Masala Dabba & Spice Jars on Shelf (non-interactive scene context) */}
          <ellipse cx="78" cy="27" rx="22" ry="7" fill="#FFFFFF" stroke="#7A7267" strokeWidth="1.25" />
          <rect x="56" y="16" width="44" height="11" rx="2" fill="#FFFFFF" stroke="#7A7267" strokeWidth="1.25" />
          <rect x="116" y="13" width="18" height="21" rx="3" fill="#FFFFFF" stroke="#7A7267" strokeWidth="1.25" />
          <rect x="140" y="13" width="18" height="21" rx="3" fill="#FFFFFF" stroke="#7A7267" strokeWidth="1.25" />
          <rect x="164" y="15" width="18" height="19" rx="3" fill="#FFFFFF" stroke="#7A7267" strokeWidth="1.25" />

          {/* Granite Countertop */}
          <rect
            x="0"
            y="236"
            width="720"
            height="18"
            fill="#E4DDD0"
            stroke="#575148"
            strokeWidth="1.5"
          />
          <rect
            x="0"
            y="254"
            width="720"
            height="56"
            fill="#F2ECE1"
          />

          {/* 1. MIXIE (Left Counter: x 26..134) */}
          <g
            role="button"
            tabIndex={0}
            aria-pressed={isSelected('Mixie')}
            aria-label="Mixie"
            onClick={() => onToggle('Mixie')}
            onKeyDown={(e) => handleKeyDown(e, 'Mixie')}
            className="cursor-pointer focus:outline-none"
          >
            {/* Hitbox */}
            <rect x="26" y="106" width="108" height="130" rx="8" fill="transparent" />
            {/* Jar */}
            <path
              d="M58 136 L102 136 L98 184 L62 184 Z"
              fill={isSelected('Mixie') ? '#ECFCCB' : '#FFFFFF'}
              stroke={isSelected('Mixie') ? '#4D7C0F' : '#1C1A17'}
              strokeWidth={isSelected('Mixie') ? '2.25' : '1.75'}
            />
            {/* Jar Lid */}
            <rect
              x="54"
              y="124"
              width="52"
              height="12"
              rx="4"
              fill={isSelected('Mixie') ? '#ECFCCB' : '#FAF7F2'}
              stroke={isSelected('Mixie') ? '#4D7C0F' : '#1C1A17'}
              strokeWidth={isSelected('Mixie') ? '2.25' : '1.75'}
            />
            <rect
              x="71"
              y="117"
              width="18"
              height="7"
              rx="2"
              fill={isSelected('Mixie') ? '#4D7C0F' : '#575148'}
            />
            {/* Jar Handle */}
            <path
              d="M101 144 C116 144, 116 174, 99 174"
              fill="none"
              stroke={isSelected('Mixie') ? '#4D7C0F' : '#1C1A17'}
              strokeWidth="2"
            />
            {/* Motor Base */}
            <rect
              x="46"
              y="184"
              width="68"
              height="50"
              rx="8"
              fill={isSelected('Mixie') ? '#ECFCCB' : '#FFFFFF'}
              stroke={isSelected('Mixie') ? '#4D7C0F' : '#1C1A17'}
              strokeWidth={isSelected('Mixie') ? '2.25' : '1.75'}
            />
            {/* Speed Dial */}
            <circle
              cx="80"
              cy="209"
              r="11"
              fill="#FAF7F2"
              stroke={isSelected('Mixie') ? '#4D7C0F' : '#575148'}
              strokeWidth="1.5"
            />
            <line
              x1="80"
              y1="209"
              x2="86"
              y2="203"
              stroke={isSelected('Mixie') ? '#4D7C0F' : '#1C1A17'}
              strokeWidth="1.75"
              strokeLinecap="round"
            />
            {/* Label Pill */}
            <rect
              x="44"
              y="264"
              width="72"
              height="24"
              rx="6"
              fill={isSelected('Mixie') ? '#4D7C0F' : '#FFFFFF'}
              stroke={isSelected('Mixie') ? '#4D7C0F' : '#D0C6B4'}
              strokeWidth="1.25"
            />
            <text
              x="80"
              y="280"
              textAnchor="middle"
              fontSize="11.5"
              fontWeight="600"
              fontFamily="Geist, system-ui, sans-serif"
              fill={isSelected('Mixie') ? '#FAF7F2' : '#1C1A17'}
            >
              Mixie
            </text>
          </g>

          {/* 2. GAS STOVE (Center Counter: x 154..430) */}
          <g
            role="button"
            tabIndex={0}
            aria-pressed={isSelected('Gas Stove')}
            aria-label="Gas Stove"
            onClick={() => onToggle('Gas Stove')}
            onKeyDown={(e) => handleKeyDown(e, 'Gas Stove')}
            className="cursor-pointer focus:outline-none"
          >
            {/* Stove Body */}
            <rect
              x="160"
              y="204"
              width="256"
              height="30"
              rx="5"
              fill={isSelected('Gas Stove') ? '#ECFCCB' : '#FFFFFF'}
              stroke={isSelected('Gas Stove') ? '#4D7C0F' : '#1C1A17'}
              strokeWidth={isSelected('Gas Stove') ? '2.25' : '1.75'}
            />
            {/* Left & Right Burner Grates */}
            <rect
              x="184"
              y="196"
              width="82"
              height="8"
              rx="2"
              fill={isSelected('Gas Stove') ? '#4D7C0F' : '#575148'}
            />
            <rect
              x="312"
              y="196"
              width="82"
              height="8"
              rx="2"
              fill={isSelected('Gas Stove') ? '#4D7C0F' : '#575148'}
            />
            {/* Knobs */}
            <circle
              cx="225"
              cy="219"
              r="6"
              fill="#FAF7F2"
              stroke={isSelected('Gas Stove') ? '#4D7C0F' : '#1C1A17'}
              strokeWidth="1.5"
            />
            <circle
              cx="353"
              cy="219"
              r="6"
              fill="#FAF7F2"
              stroke={isSelected('Gas Stove') ? '#4D7C0F' : '#1C1A17'}
              strokeWidth="1.5"
            />
            {/* Label Pill */}
            <rect
              x="245"
              y="264"
              width="86"
              height="24"
              rx="6"
              fill={isSelected('Gas Stove') ? '#4D7C0F' : '#FFFFFF'}
              stroke={isSelected('Gas Stove') ? '#4D7C0F' : '#D0C6B4'}
              strokeWidth="1.25"
            />
            <text
              x="288"
              y="280"
              textAnchor="middle"
              fontSize="11.5"
              fontWeight="600"
              fontFamily="Geist, system-ui, sans-serif"
              fill={isSelected('Gas Stove') ? '#FAF7F2' : '#1C1A17'}
            >
              Gas Stove
            </text>
          </g>

          {/* 3. PRESSURE COOKER (Sitting on Left Burner: x 174..284) */}
          <g
            role="button"
            tabIndex={0}
            aria-pressed={isSelected('Pressure Cooker')}
            aria-label="Pressure Cooker"
            onClick={() => onToggle('Pressure Cooker')}
            onKeyDown={(e) => handleKeyDown(e, 'Pressure Cooker')}
            className="cursor-pointer focus:outline-none"
          >
            {/* Cooker Body */}
            <path
              d="M190 144 L262 144 L258 190 C258 194, 254 196, 250 196 L202 196 C198 196, 194 194, 194 190 Z"
              fill={isSelected('Pressure Cooker') ? '#ECFCCB' : '#FFFFFF'}
              stroke={isSelected('Pressure Cooker') ? '#4D7C0F' : '#1C1A17'}
              strokeWidth={isSelected('Pressure Cooker') ? '2.25' : '1.75'}
            />
            {/* Dome Lid */}
            <path
              d="M188 144 C188 134, 264 134, 264 144 Z"
              fill={isSelected('Pressure Cooker') ? '#ECFCCB' : '#FAF7F2'}
              stroke={isSelected('Pressure Cooker') ? '#4D7C0F' : '#1C1A17'}
              strokeWidth={isSelected('Pressure Cooker') ? '2.25' : '1.75'}
            />
            {/* Seeti / Weight Whistle */}
            <rect
              x="221"
              y="122"
              width="10"
              height="14"
              rx="2"
              fill={isSelected('Pressure Cooker') ? '#4D7C0F' : '#575148'}
            />
            {/* Long Bakelite Handle */}
            <path
              d="M262 146 L296 142 L296 150 L262 152 Z"
              fill={isSelected('Pressure Cooker') ? '#4D7C0F' : '#1C1A17'}
            />
            {/* Label Pill above */}
            <rect
              x="166"
              y="88"
              width="116"
              height="24"
              rx="6"
              fill={isSelected('Pressure Cooker') ? '#4D7C0F' : '#FFFFFF'}
              stroke={isSelected('Pressure Cooker') ? '#4D7C0F' : '#D0C6B4'}
              strokeWidth="1.25"
            />
            <text
              x="224"
              y="104"
              textAnchor="middle"
              fontSize="11.5"
              fontWeight="600"
              fontFamily="Geist, system-ui, sans-serif"
              fill={isSelected('Pressure Cooker') ? '#FAF7F2' : '#1C1A17'}
            >
              Pressure Cooker
            </text>
          </g>

          {/* 4. KADAI / TAWA (Sitting on Right Burner: x 304..404) */}
          <g
            role="button"
            tabIndex={0}
            aria-pressed={isSelected('Kadai / Tawa')}
            aria-label="Kadai / Tawa"
            onClick={() => onToggle('Kadai / Tawa')}
            onKeyDown={(e) => handleKeyDown(e, 'Kadai / Tawa')}
            className="cursor-pointer focus:outline-none"
          >
            {/* Kadai Bowl */}
            <path
              d="M312 156 L394 156 C392 184, 374 196, 353 196 C332 196, 314 184, 312 156 Z"
              fill={isSelected('Kadai / Tawa') ? '#ECFCCB' : '#FFFFFF'}
              stroke={isSelected('Kadai / Tawa') ? '#4D7C0F' : '#1C1A17'}
              strokeWidth={isSelected('Kadai / Tawa') ? '2.25' : '1.75'}
            />
            {/* Loop Handles */}
            <path
              d="M312 158 C300 154, 300 168, 313 167"
              fill="none"
              stroke={isSelected('Kadai / Tawa') ? '#4D7C0F' : '#1C1A17'}
              strokeWidth="2.25"
              strokeLinecap="round"
            />
            <path
              d="M394 158 C406 154, 406 168, 393 167"
              fill="none"
              stroke={isSelected('Kadai / Tawa') ? '#4D7C0F' : '#1C1A17'}
              strokeWidth="2.25"
              strokeLinecap="round"
            />
            {/* Label Pill above */}
            <rect
              x="304"
              y="114"
              width="98"
              height="24"
              rx="6"
              fill={isSelected('Kadai / Tawa') ? '#4D7C0F' : '#FFFFFF'}
              stroke={isSelected('Kadai / Tawa') ? '#4D7C0F' : '#D0C6B4'}
              strokeWidth="1.25"
            />
            <text
              x="353"
              y="130"
              textAnchor="middle"
              fontSize="11.5"
              fontWeight="600"
              fontFamily="Geist, system-ui, sans-serif"
              fill={isSelected('Kadai / Tawa') ? '#FAF7F2' : '#1C1A17'}
            >
              Kadai / Tawa
            </text>
          </g>

          {/* 5. AIR FRYER (Mid-Right Counter: x 440..540) */}
          <g
            role="button"
            tabIndex={0}
            aria-pressed={isSelected('Air Fryer')}
            aria-label="Air Fryer"
            onClick={() => onToggle('Air Fryer')}
            onKeyDown={(e) => handleKeyDown(e, 'Air Fryer')}
            className="cursor-pointer focus:outline-none"
          >
            {/* Body */}
            <path
              d="M454 148 C454 134, 526 134, 526 148 L528 228 C528 232, 524 234, 520 234 L460 234 C456 234, 452 232, 452 228 Z"
              fill={isSelected('Air Fryer') ? '#ECFCCB' : '#FFFFFF'}
              stroke={isSelected('Air Fryer') ? '#4D7C0F' : '#1C1A17'}
              strokeWidth={isSelected('Air Fryer') ? '2.25' : '1.75'}
            />
            {/* Basket Line & Handle */}
            <line
              x1="454"
              y1="186"
              x2="526"
              y2="186"
              stroke={isSelected('Air Fryer') ? '#4D7C0F' : '#575148'}
              strokeWidth="1.5"
            />
            <rect
              x="476"
              y="198"
              width="28"
              height="10"
              rx="3"
              fill={isSelected('Air Fryer') ? '#4D7C0F' : '#575148'}
            />
            {/* Top Dial */}
            <circle
              cx="490"
              cy="162"
              r="9"
              fill="#FAF7F2"
              stroke={isSelected('Air Fryer') ? '#4D7C0F' : '#1C1A17'}
              strokeWidth="1.5"
            />
            {/* Label Pill */}
            <rect
              x="451"
              y="264"
              width="78"
              height="24"
              rx="6"
              fill={isSelected('Air Fryer') ? '#4D7C0F' : '#FFFFFF'}
              stroke={isSelected('Air Fryer') ? '#4D7C0F' : '#D0C6B4'}
              strokeWidth="1.25"
            />
            <text
              x="490"
              y="280"
              textAnchor="middle"
              fontSize="11.5"
              fontWeight="600"
              fontFamily="Geist, system-ui, sans-serif"
              fill={isSelected('Air Fryer') ? '#FAF7F2' : '#1C1A17'}
            >
              Air Fryer
            </text>
          </g>

          {/* 6. MICROWAVE / OTG (Far Right Counter: x 548..694) */}
          <g
            role="button"
            tabIndex={0}
            aria-pressed={isSelected('Microwave / OTG')}
            aria-label="Microwave / OTG"
            onClick={() => onToggle('Microwave / OTG')}
            onKeyDown={(e) => handleKeyDown(e, 'Microwave / OTG')}
            className="cursor-pointer focus:outline-none"
          >
            {/* Oven Housing */}
            <rect
              x="554"
              y="146"
              width="138"
              height="88"
              rx="7"
              fill={isSelected('Microwave / OTG') ? '#ECFCCB' : '#FFFFFF'}
              stroke={isSelected('Microwave / OTG') ? '#4D7C0F' : '#1C1A17'}
              strokeWidth={isSelected('Microwave / OTG') ? '2.25' : '1.75'}
            />
            {/* Door Glass */}
            <rect
              x="565"
              y="157"
              width="88"
              height="66"
              rx="4"
              fill="#FAF7F2"
              stroke={isSelected('Microwave / OTG') ? '#4D7C0F' : '#575148'}
              strokeWidth="1.5"
            />
            {/* Handle & Control Dials */}
            <line
              x1="644"
              y1="168"
              x2="644"
              y2="212"
              stroke={isSelected('Microwave / OTG') ? '#4D7C0F' : '#1C1A17'}
              strokeWidth="2.5"
              strokeLinecap="round"
            />
            <circle
              cx="672"
              cy="170"
              r="7"
              fill="#FAF7F2"
              stroke={isSelected('Microwave / OTG') ? '#4D7C0F' : '#1C1A17'}
              strokeWidth="1.5"
            />
            <circle
              cx="672"
              cy="194"
              r="7"
              fill="#FAF7F2"
              stroke={isSelected('Microwave / OTG') ? '#4D7C0F' : '#1C1A17'}
              strokeWidth="1.5"
            />
            <rect
              x="664"
              y="210"
              width="16"
              height="8"
              rx="2"
              fill={isSelected('Microwave / OTG') ? '#4D7C0F' : '#575148'}
            />
            {/* Label Pill */}
            <rect
              x="564"
              y="264"
              width="118"
              height="24"
              rx="6"
              fill={isSelected('Microwave / OTG') ? '#4D7C0F' : '#FFFFFF'}
              stroke={isSelected('Microwave / OTG') ? '#4D7C0F' : '#D0C6B4'}
              strokeWidth="1.25"
            />
            <text
              x="623"
              y="280"
              textAnchor="middle"
              fontSize="11.5"
              fontWeight="600"
              fontFamily="Geist, system-ui, sans-serif"
              fill={isSelected('Microwave / OTG') ? '#FAF7F2' : '#1C1A17'}
            >
              Microwave / OTG
            </text>
          </g>
        </svg>
      </div>

      {/* Accessible Paired Toggle Chips Below */}
      <div
        className="flex flex-wrap gap-2"
        role="group"
        aria-label="Appliance toggle chips"
      >
        {INDIAN_APPLIANCES.map((appliance) => {
          const active = isSelected(appliance);
          return (
            <button
              key={appliance}
              type="button"
              onClick={() => onToggle(appliance)}
              aria-pressed={active}
              className={`h-10 px-3.5 rounded-lg text-[13px] font-medium border inline-flex items-center gap-2 transition-colors ${
                active
                  ? 'bg-[#ECFCCB] text-[#365314] border-[#4D7C0F]'
                  : 'bg-[#FFFFFF] text-[#575148] border-[#E4DDD0] hover:border-[#D0C6B4] hover:text-[#1C1A17]'
              }`}
            >
              <span
                className={`w-4 h-4 rounded flex items-center justify-center border ${
                  active
                    ? 'bg-[#4D7C0F] border-[#4D7C0F] text-[#FAF7F2]'
                    : 'bg-[#FAF7F2] border-[#D0C6B4]'
                }`}
              >
                {active && <Check className="w-3 h-3" strokeWidth={2.5} />}
              </span>
              <span>{appliance}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
