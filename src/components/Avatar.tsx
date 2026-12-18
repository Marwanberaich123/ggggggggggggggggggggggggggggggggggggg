import {useEffect, useState} from 'react';
import {getAvatarPalette, getInitials, isSafeAvatarSrc} from '../lib/demo.ts';

interface AvatarProps {
  src: string | null;
  displayName: string;
  username: string;
  size?: 'sm' | 'md' | 'lg';
}

const SIZE_CLASSES: Record<NonNullable<AvatarProps['size']>, string> = {
  sm: 'w-9 h-9 text-xs',
  md: 'w-12 h-12 text-sm',
  lg: 'w-16 h-16 text-lg',
};

export function Avatar({src, displayName, username, size = 'md'}: AvatarProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  const palette = getAvatarPalette(username || displayName);
  const canRenderImage = Boolean(src) && isSafeAvatarSrc(src) && !failed;

  if (canRenderImage && src) {
    return (
      <img
        src={src}
        alt={`صورة حساب ${displayName || username}`}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`${SIZE_CLASSES[size]} rounded-full object-cover shrink-0 border border-[#E5E7EB] bg-[#F3F4F6]`}
      />
    );
  }

  return (
    <div
      role="img"
      aria-label={`أحرف حساب ${displayName || username}`}
      className={`${SIZE_CLASSES[size]} rounded-full shrink-0 flex items-center justify-center font-semibold tracking-tight select-none font-mono`}
      style={{backgroundColor: palette.bg, color: palette.fg}}
    >
      {getInitials(displayName, username)}
    </div>
  );
}
