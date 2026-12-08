import React from 'react';

/**
 * Shared dashboard primitives.
 *
 * Every panel in the app is built from these so padding, radius, header
 * alignment and typography stay identical across screens. Layout lives in the
 * shell (App / T20OverMode); these components only own card anatomy.
 * See DESIGN.md.
 */

type DivProps = React.HTMLAttributes<HTMLDivElement>;

export function Card({
  className = '',
  children,
  ...rest
}: DivProps) {
  return (
    <div className={`card ${className}`} {...rest}>
      {children}
    </div>
  );
}

export function CardHead({
  title,
  icon,
  sub,
  action,
  className = '',
}: {
  title: React.ReactNode;
  icon?: React.ReactNode;
  sub?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`card-head ${className}`}>
      <div className="flex min-w-0 items-center gap-2.5">
        {icon ? (
          <span className="flex size-7 shrink-0 items-center justify-center rounded-lg border border-slate-700/70 bg-slate-800/60 text-slate-300">
            {icon}
          </span>
        ) : null}
        <div className="min-w-0">
          <h3 className="card-title truncate">{title}</h3>
          {sub ? <p className="card-sub truncate">{sub}</p> : null}
        </div>
      </div>
      {action ? <div className="flex shrink-0 items-center gap-2">{action}</div> : null}
    </div>
  );
}

export function CardBody({ className = '', children, ...rest }: DivProps) {
  return (
    <div className={`card-body ${className}`} {...rest}>
      {children}
    </div>
  );
}

export function Stat({
  label,
  value,
  unit,
  hint,
  icon,
  tone = '',
  className = '',
}: {
  label: React.ReactNode;
  value: React.ReactNode;
  unit?: React.ReactNode;
  hint?: React.ReactNode;
  icon?: React.ReactNode;
  tone?: string;
  className?: string;
}) {
  return (
    <div className={`stat ${className}`}>
      <p className="label flex items-center gap-1 truncate">
        {icon}
        <span className="truncate">{label}</span>
      </p>
      <p className={`stat-value ${tone}`}>
        {value}
        {unit ? (
          <span className="ml-0.5 font-sans text-[11px] font-medium text-slate-500">
            {unit}
          </span>
        ) : null}
      </p>
      {hint ? <p className="truncate text-[11px] text-slate-500">{hint}</p> : null}
    </div>
  );
}

type ChipTone = 'slate' | 'green' | 'amber' | 'red' | 'violet';

export function Chip({
  tone = 'slate',
  children,
  className = '',
}: {
  tone?: ChipTone;
  children: React.ReactNode;
  className?: string;
}) {
  return <span className={`chip chip-${tone} ${className}`}>{children}</span>;
}

export function Meter({
  value,
  tone = 'bg-emerald-500',
  className = '',
}: {
  value: number;
  tone?: string;
  className?: string;
}) {
  const pct = Math.max(0, Math.min(100, Math.round(value)));
  return (
    <div className={`meter ${className}`} role="presentation">
      <span className={tone} style={{ width: `${pct}%` }} />
    </div>
  );
}
