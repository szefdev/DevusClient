import React from 'react';
import type { DevusAccount } from '../shared/types';

interface Props {
  nick: string;
  preset: DevusAccount['skinPreset'];
  accentHex?: string;
  size?: number;
  className?: string;
}

const PRESET_PALETTES: Record<DevusAccount['skinPreset'], { skin: string; hair: string; eyes: string; shade: string }> = {
  obsidian: { skin: '#e8c4a8', hair: '#181028', eyes: '#a855f7', shade: '#2a1842' },
  amethyst: { skin: '#f1cfb6', hair: '#3b0764', eyes: '#e879f9', shade: '#4c1d95' },
  emerald: { skin: '#dfc0a5', hair: '#0f172a', eyes: '#34d399', shade: '#1e293b' },
  classic: { skin: '#d9a47e', hair: '#452b17', eyes: '#60a5fa', shade: '#2b1b0e' },
  custom: { skin: '#eccbb2', hair: '#1e1b4b', eyes: '#c084fc', shade: '#312e81' },
};

/**
 * Crisp 8x8 pixel-art Minecraft head SVG avatar computed deterministically from the account's skin preset.
 * Zero external image host dependencies — never breaks offline or in sandboxes.
 */
export const MinecraftHeadAvatar: React.FC<Props> = ({
  nick,
  preset,
  accentHex,
  size = 36,
  className = '',
}) => {
  const pal = PRESET_PALETTES[preset] || PRESET_PALETTES.obsidian;
  const eyeColor = accentHex || pal.eyes;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 8 8"
      shapeRendering="crispEdges"
      aria-label={`${nick} skin head`}
      className={`rounded-md shrink-0 border border-white/10 bg-zinc-950 ${className}`}
    >
      {/* Base face */}
      <rect x="0" y="0" width="8" height="8" fill={pal.skin} />
      {/* Hair top + fringe */}
      <rect x="0" y="0" width="8" height="2" fill={pal.hair} />
      <rect x="0" y="2" width="1" height="2" fill={pal.hair} />
      <rect x="7" y="2" width="1" height="2" fill={pal.hair} />
      <rect x="2" y="2" width="1" height="1" fill={pal.shade} />
      {/* Eyes */}
      <rect x="1" y="4" width="1" height="1" fill="#f8fafc" />
      <rect x="2" y="4" width="1" height="1" fill={eyeColor} />
      <rect x="5" y="4" width="1" height="1" fill={eyeColor} />
      <rect x="6" y="4" width="1" height="1" fill="#f8fafc" />
      {/* Nose & mouth */}
      <rect x="3" y="5" width="2" height="1" fill="#c99372" />
      <rect x="3" y="6" width="2" height="1" fill="#8b5a3c" />
      {/* Subtle chin shadow */}
      <rect x="0" y="7" width="8" height="1" fill="#00000022" />
    </svg>
  );
};
