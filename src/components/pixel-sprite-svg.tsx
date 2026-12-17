'use client';

import type { CSSProperties } from 'react';
import type {
  CustomFigure,
  PetSpecies,
  PetStatus,
  PixelColorKey,
} from '@/lib/types';
import { DEFAULT_SPRITES, PIXEL_PALETTE_VARS } from '@/lib/pixel-sprites';

interface PixelSpriteSvgProps {
  species: PetSpecies;
  status: PetStatus;
  customFigure?: CustomFigure | null;
  subAgents?: number;
  helperBots?: number;
  className?: string;
  label?: string;
}

const color = (key: PixelColorKey) =>
  key === 'transparent' ? 'none' : PIXEL_PALETTE_VARS[key];

export function PixelSpriteSvg({
  species,
  status,
  customFigure,
  subAgents = 0,
  helperBots = 0,
  className,
  label,
}: PixelSpriteSvgProps) {
  const grid = customFigure?.grid ?? DEFAULT_SPRITES[species];

  return (
    <svg
      aria-label={label ?? `${species} agent, ${status}`}
      className={className}
      role="img"
      viewBox="0 0 16 16"
      shapeRendering="crispEdges"
      xmlns="http://www.w3.org/2000/svg"
    >
      {grid.flatMap((row, y) =>
        row.map((pixel, x) =>
          pixel === 'transparent' ? null : (
            <rect
              key={`${x}-${y}`}
              x={x}
              y={y}
              width="1"
              height="1"
              fill={color(pixel)}
            />
          ),
        ),
      )}

      {status === 'working' && (
        <g aria-label="Working" className="pixel-working-overlay">
          <rect x="11" y="11" width="4" height="3" fill="var(--px-dark)" />
          <rect x="12" y="12" width="2" height="1" fill="var(--px-screen)" />
          <rect x="12" y="12" width="1" height="1" fill="var(--px-green)" className="pixel-typing-cursor" />
          <rect x="10" y="14" width="6" height="1" fill="var(--px-cream)" />
        </g>
      )}

      {status === 'needs-you' && (
        <g aria-label="Needs attention" className="pixel-needs-you-overlay">
          <rect x="11" y="0" width="5" height="6" fill="var(--px-red)" />
          <rect x="13" y="1" width="1" height="3" fill="var(--px-white)" />
          <rect x="13" y="5" width="1" height="1" fill="var(--px-white)" />
        </g>
      )}

      {status === 'shipped' && (
        <g aria-label="Shipped" className="pixel-shipped-overlay">
          <rect x="11" y="0" width="5" height="5" fill="var(--px-green)" />
          <path d="M12 2.5 13 3.5 15 1.5" fill="none" stroke="var(--px-white)" strokeWidth="1" />
          <rect className="px-confetti" x="1" y="1" width="1" height="1" fill="var(--px-gold)" />
          <rect className="px-confetti" x="14" y="7" width="1" height="1" fill="var(--px-pink)" />
          <rect className="px-confetti" x="2" y="11" width="1" height="1" fill="var(--px-blue)" />
        </g>
      )}

      {status === 'snooze' && (
        <g aria-label="Snoozing" className="pixel-snooze-overlay" fill="var(--px-blue)">
          <rect x="12" y="1" width="3" height="1" />
          <rect x="14" y="2" width="1" height="1" />
          <rect x="13" y="3" width="1" height="1" />
          <rect x="12" y="4" width="3" height="1" />
          <rect x="10" y="6" width="3" height="1" />
          <rect x="12" y="7" width="1" height="1" />
          <rect x="10" y="8" width="3" height="1" />
        </g>
      )}

      {status === 'alarm' && (
        <g aria-label="Alarm" className="pixel-alarm-overlay">
          <rect x="11" y="0" width="5" height="5" fill="var(--px-red)" />
          <rect x="13" y="1" width="1" height="3" fill="var(--px-white)" />
          <rect x="13" y="4" width="1" height="1" fill="var(--px-white)" />
        </g>
      )}

      {Array.from({ length: Math.max(0, Math.min(4, subAgents)) }, (_, index) => (
        <circle
          key={`intern-${index}`}
          cx={1 + (index % 4) * 2}
          cy={15 - Math.floor(index / 4) * 2}
          r="0.65"
          fill="var(--px-amber)"
          stroke="var(--px-dark)"
          strokeWidth="0.25"
          aria-label="Intern"
        />
      ))}

      {Array.from({ length: Math.max(0, Math.min(3, helperBots)) }, (_, index) => (
        <g
          key={`helper-${index}`}
          transform={`translate(${11 + (index % 2) * 3} ${10 - Math.floor(index / 2) * 3})`}
          aria-label="Parcel helper"
        >
          <rect width="2" height="2" fill="var(--px-gold)" />
          <rect x="0.75" width="0.5" height="2" fill="var(--px-dark)" />
          <rect y="0.75" width="2" height="0.5" fill="var(--px-dark)" />
        </g>
      ))}
    </svg>
  );
}

export default PixelSpriteSvg;
