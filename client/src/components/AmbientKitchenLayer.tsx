import { useMemo } from 'react';
import type { ActiveTab } from './LayoutShell';

interface AmbientKitchenLayerProps {
  activeTab: ActiveTab;
  enabled: boolean;
}

type EffectKind = 'herbs' | 'steam' | 'spices' | 'bubbles' | 'rings' | 'none';

const TAB_EFFECT_MAP: Record<ActiveTab, EffectKind> = {
  home: 'herbs',
  'cook-now': 'steam',
  pantry: 'spices',
  'meal-plan': 'bubbles',
  'shop-list': 'none',
  tasks: 'rings',
};

interface ParticleSpec {
  id: number;
  leftPct: number;
  topPct: number;
  size: number;
  durationSec: number;
  delaySec: number;
}

export function AmbientKitchenLayer({ activeTab, enabled }: AmbientKitchenLayerProps) {
  const effect = enabled ? TAB_EFFECT_MAP[activeTab] : 'none';

  const particles = useMemo<ParticleSpec[]>(() => {
    if (effect === 'none') return [];
    const count = effect === 'rings' ? 5 : effect === 'steam' ? 8 : 14;
    return Array.from({ length: count }, (_, i) => {
      const durationSec =
        (effect === 'rings' ? 5.5 : effect === 'steam' ? 7.5 : 10) + (i % 4) * 1.4;
      const delaySec = -((i * 1.35) % durationSec);
      return {
        id: i,
        leftPct: (i * 19 + 9) % 93,
        topPct: (18 + i * 17) % 74,
        size: effect === 'spices' ? 4 + (i % 3) * 2 : 6 + (i % 4) * 3,
        durationSec,
        delaySec,
      };
    });
  }, [effect]);

  if (effect === 'none') return null;

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 pointer-events-none overflow-hidden z-0"
    >
      {particles.map((p) => {
        if (effect === 'herbs') {
          return (
            <div
              key={p.id}
              className="absolute -top-6 animate-ambient-herbs"
              style={{
                left: `${p.leftPct}%`,
                animationDuration: `${p.durationSec}s`,
                animationDelay: `${p.delaySec}s`,
                color: 'var(--particle-color)',
              }}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
                <path d="M17 3C11 3 5 8 5 15c0 2.5 1 4.5 2.5 5.5C14 20 20 14 20 7c0-1.5-.5-3-3-4z" />
              </svg>
            </div>
          );
        }

        if (effect === 'steam') {
          return (
            <div
              key={p.id}
              className="absolute -bottom-3 animate-ambient-steam"
              style={{
                left: `${p.leftPct}%`,
                animationDuration: `${p.durationSec}s`,
                animationDelay: `${p.delaySec}s`,
                color: 'var(--particle-color)',
              }}
            >
              <svg
                width="26"
                height="44"
                viewBox="0 0 26 44"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
              >
                <path d="M13 42 C6 31, 20 21, 13 10 C9 4, 15 2, 13 0" />
              </svg>
            </div>
          );
        }

        if (effect === 'spices') {
          return (
            <div
              key={p.id}
              className="absolute rounded-full animate-ambient-spices"
              style={{
                left: `${p.leftPct}%`,
                top: `${p.topPct}%`,
                width: `${p.size}px`,
                height: `${p.size}px`,
                backgroundColor: 'var(--particle-color)',
                animationDuration: `${p.durationSec}s`,
                animationDelay: `${p.delaySec}s`,
              }}
            />
          );
        }

        if (effect === 'bubbles') {
          return (
            <div
              key={p.id}
              className="absolute -bottom-3 rounded-full animate-ambient-bubbles"
              style={{
                left: `${p.leftPct}%`,
                width: `${p.size}px`,
                height: `${p.size}px`,
                border: '1.5px solid var(--particle-color)',
                animationDuration: `${p.durationSec}s`,
                animationDelay: `${p.delaySec}s`,
              }}
            />
          );
        }

        return (
          <div
            key={p.id}
            className="absolute rounded-full animate-ambient-rings"
            style={{
              left: `${p.leftPct}%`,
              top: `${p.topPct}%`,
              width: '24px',
              height: '24px',
              border: '1.5px solid var(--particle-color)',
              animationDuration: `${p.durationSec}s`,
              animationDelay: `${p.delaySec}s`,
            }}
          />
        );
      })}
    </div>
  );
}
