import { useState } from 'react';
import { initials } from '@/tasks/format';

export function Avatar({
  name,
  photo,
  size = 44,
}: {
  name: string;
  photo: string | null;
  size?: number;
}) {
  const [broken, setBroken] = useState<string | null>(null);
  const shown = photo && photo !== broken ? photo : null;
  return (
    <span
      aria-hidden="true"
      style={{ width: size, height: size }}
      className="grid flex-none place-items-center overflow-hidden rounded-full bg-pri-soft text-[0.875rem] font-bold text-pri-ink"
    >
      {shown ? (
        <img
          src={shown}
          alt=""
          onError={() => setBroken(shown)}
          className="size-full object-cover"
        />
      ) : (
        initials(name)
      )}
    </span>
  );
}
