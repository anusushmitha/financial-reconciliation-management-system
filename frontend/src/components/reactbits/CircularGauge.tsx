import React, { useEffect, useState } from 'react';
import { AnimatedCounter } from './AnimatedCounter';

export interface CircularGaugeProps {
  value: number; // 0 to 100
  size?: number;
  strokeWidth?: number;
  label?: string;
  sublabel?: string;
  color?: string;
}

export const CircularGauge: React.FC<CircularGaugeProps> = ({
  value,
  size = 140,
  strokeWidth = 10,
  label = 'Match Rate',
  sublabel,
  color,
}) => {
  const radius = (size - strokeWidth * 2) / 2;
  const circumference = 2 * Math.PI * radius;
  const [animatedOffset, setAnimatedOffset] = useState(circumference);

  // Determine color based on financial match rate or user override
  const gaugeColor =
    color || (value >= 90 ? '#15803D' : value >= 75 ? '#B45309' : '#B91C1C');
  const trackColor = '#E2E8F0';

  const innerDiameter = Math.max(36, size - strokeWidth * 2.5);
  const valueFontSize = Math.min(26, Math.max(12, Math.round(innerDiameter * (label ? 0.23 : 0.27))));
  const labelFontSize = Math.min(11, Math.max(8, Math.round(innerDiameter * 0.10)));

  useEffect(() => {
    const clamped = Math.min(Math.max(value, 0), 100);
    const offset = circumference - (clamped / 100) * circumference;
    const timer = setTimeout(() => {
      setAnimatedOffset(offset);
    }, 100);
    return () => clearTimeout(timer);
  }, [value, circumference]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ position: 'relative', width: size, height: size }}>
        <svg width={size} height={size} style={{ transform: 'rotate(-90deg)' }}>
          {/* Background circle track */}
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            stroke={trackColor}
            strokeWidth={strokeWidth}
            fill="transparent"
          />
          {/* Animated active progress stroke */}
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            stroke={gaugeColor}
            strokeWidth={strokeWidth}
            fill="transparent"
            strokeDasharray={circumference}
            strokeDashoffset={animatedOffset}
            strokeLinecap="round"
            style={{
              transition: 'stroke-dashoffset 1.2s cubic-bezier(0.16, 1, 0.3, 1), stroke 0.3s ease',
            }}
          />
        </svg>

        {/* Center Text */}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            padding: `${strokeWidth + 4}px`,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            pointerEvents: 'none',
          }}
        >
          <div
            className="mono-num"
            style={{
              fontSize: `${valueFontSize}px`,
              fontWeight: 800,
              color: gaugeColor,
              lineHeight: 1,
              letterSpacing: '-0.03em',
            }}
          >
            <AnimatedCounter value={value} decimals={1} suffix="%" duration={1100} />
          </div>
          {label && (
            <span
              style={{
                fontSize: `${labelFontSize}px`,
                fontWeight: 700,
                color: '#64748B',
                marginTop: '3px',
                textTransform: 'uppercase',
                letterSpacing: '0.03em',
                textAlign: 'center',
                lineHeight: 1.1,
              }}
            >
              {label}
            </span>
          )}
        </div>
      </div>
      {sublabel && (
        <span style={{ fontSize: '11px', color: '#94A3B8', marginTop: '6px' }}>{sublabel}</span>
      )}
    </div>
  );
};
