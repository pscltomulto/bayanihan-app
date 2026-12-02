import type { SVGProps } from 'react';

export function BrandMark({
  inverted = false,
  ...props
}: SVGProps<SVGSVGElement> & { inverted?: boolean }) {
  return (
    <svg viewBox="0 0 512 512" {...props}>
      <rect width="512" height="512" fill={inverted ? '#FFFFFF' : '#0F766E'} />
      <g fill={inverted ? '#0F766E' : '#FFFFFF'}>
        <path d="M256 118 392 232h-46L256 157l-90 75h-46Z" />
        <rect x="150" y="244" width="212" height="22" rx="11" />
        <circle cx="196" cy="304" r="24" />
        <circle cx="316" cy="304" r="24" />
        <path d="M156 392c0-34 18-56 40-56s40 22 40 56Zm120 0c0-34 18-56 40-56s40 22 40 56Z" />
      </g>
    </svg>
  );
}
