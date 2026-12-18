import React from 'react';

export const DEVUS_NICK_BADGE_SRC = '/assets/aistudio/inbound8241588983679970163_63eb603a.png';

interface DevusNickBadgeProps {
  nick: string;
  playingOnDevusClient?: boolean;
  size?: 'xs' | 'sm' | 'md';
  className?: string;
  nickClassName?: string;
  title?: string;
}

export const DevusNickBadge: React.FC<DevusNickBadgeProps> = ({
  nick,
  playingOnDevusClient = true,
  size = 'sm',
  className = '',
  nickClassName = '',
  title = 'Plakietka Devus Client (zawsze założona)',
}) => {
  const iconSize = size === 'xs' ? 'w-3.5 h-3.5' : size === 'md' ? 'w-5 h-5' : 'w-4 h-4';

  return (
    <span className={`inline-flex items-center gap-1.5 min-w-0 ${className}`}>
      {playingOnDevusClient && (
        <img
          src={DEVUS_NICK_BADGE_SRC}
          alt="Devus Client"
          title={title}
          referrerPolicy="no-referrer"
          className={`${iconSize} object-contain shrink-0 drop-shadow-[0_0_6px_rgba(168,85,247,0.75)]`}
        />
      )}
      <span className={`truncate ${nickClassName}`}>{nick}</span>
    </span>
  );
};
