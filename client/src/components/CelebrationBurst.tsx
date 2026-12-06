import type { CSSProperties } from 'react';

interface CelebrationBurstProps {
  title: string;
  subtitle?: string;
  onDismiss?: () => void;
  withParticles?: boolean;
}

const PARTICLES = [
  { tx: '48px', ty: '0px', rot: '25deg', color: '#4D7C0F' },
  { tx: '34px', ty: '34px', rot: '60deg', color: '#F59E0B' },
  { tx: '0px', ty: '48px', rot: '95deg', color: '#C2410C' },
  { tx: '-34px', ty: '34px', rot: '130deg', color: '#65A30D' },
  { tx: '-48px', ty: '0px', rot: '175deg', color: '#B45309' },
  { tx: '-34px', ty: '-34px', rot: '220deg', color: '#84CC16' },
  { tx: '0px', ty: '-48px', rot: '270deg', color: '#4D7C0F' },
  { tx: '34px', ty: '-34px', rot: '315deg', color: '#F59E0B' },
] as const;

export function CelebrationBurst({
  title,
  subtitle,
  onDismiss,
  withParticles = true,
}: CelebrationBurstProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      onClick={onDismiss}
      className="fixed inset-0 z-[60] bg-[#FAF7F2]/92 backdrop-blur-[2px] flex flex-col items-center justify-center p-6 text-center animate-celebrate-banner cursor-pointer"
    >
      <div className="relative w-16 h-16 rounded-full bg-[#ECFCCB] border-2 border-[#4D7C0F] flex items-center justify-center animate-pop-in">
        <svg width="30" height="30" viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="M5 13l4 4L19 7"
            fill="none"
            stroke="#4D7C0F"
            strokeWidth="2.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="animate-check-draw"
          />
        </svg>

        {withParticles &&
          PARTICLES.map((p, idx) => (
            <span
              key={idx}
              aria-hidden="true"
              className="absolute w-2 h-2 rounded-full pointer-events-none animate-confetti-float"
              style={
                {
                  backgroundColor: p.color,
                  '--tx': p.tx,
                  '--ty': p.ty,
                  '--rot': p.rot,
                } as CSSProperties
              }
            />
          ))}
      </div>

      <h3 className="mt-4 font-display font-semibold text-[20px] text-[#1C1A17]">
        {title}
      </h3>
      {subtitle && (
        <p className="mt-1 text-[13px] text-[#575148]">{subtitle}</p>
      )}
    </div>
  );
}
