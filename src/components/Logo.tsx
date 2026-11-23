import { cn } from '../lib/utils';

interface LogoProps {
  className?: string;
  size?: 'sm' | 'md' | 'lg';
}

export default function Logo({ className, size = 'md' }: LogoProps) {
  const heightClasses = {
    sm: 'h-8',
    md: 'h-8 sm:h-10',
    lg: 'h-10 sm:h-14',
  };

  return (
    <img
      src="/assets/branding/hardware-agent-logo.png"
      alt="硬件智能体 by UUSIMA"
      width={1327}
      height={325}
      draggable={false}
      className={cn('block w-auto shrink-0 select-none object-contain', heightClasses[size], className)}
    />
  );
}
