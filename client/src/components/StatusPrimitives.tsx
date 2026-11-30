import React from 'react';
import { AlertTriangle, BookOpen, CheckCircle2, Clock } from 'lucide-react';
import { Citation, OwnerOfDelay, Severity } from '../types/spec';

export function formatUtcDate(iso: string | null | undefined): string {
  if (!iso) return 'Not available';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function formatUtcDateTime(iso: string | null | undefined): string {
  if (!iso) return 'Not available';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'UTC',
  });
}

export const SeverityBadge: React.FC<{ severity: Severity; isStuck?: boolean }> = ({
  severity,
  isStuck,
}) => {
  if (!isStuck && severity === 'none') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
        On track
      </span>
    );
  }
  if (severity === 'high') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-xs font-semibold text-rose-800">
        <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
        High severity
      </span>
    );
  }
  if (severity === 'medium') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
        <Clock className="h-3.5 w-3.5" aria-hidden="true" />
        Medium severity
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2.5 py-0.5 text-xs font-semibold text-sky-800">
      <Clock className="h-3.5 w-3.5" aria-hidden="true" />
      Low severity
    </span>
  );
};

export function healthBannerClasses(isStuck: boolean, ownerOfDelay: OwnerOfDelay): string {
  if (!isStuck) {
    return 'border-emerald-200 bg-emerald-50 text-emerald-950';
  }
  if (ownerOfDelay === 'customer') {
    return 'border-amber-200 bg-amber-50 text-amber-950';
  }
  return 'border-rose-200 bg-rose-50 text-rose-950';
}

export const CitationBadges: React.FC<{ citations: Citation[] }> = ({ citations }) => {
  if (!citations || citations.length === 0) return null;
  return (
    <div className="mt-2 flex flex-wrap gap-1.5">
      {citations.map((c) => (
        <span
          key={`${c.chunkId}-${c.page ?? 'x'}`}
          title={c.snippet}
          className="inline-flex items-center gap-1 rounded-md border border-sky-200 bg-sky-50 px-2 py-0.5 text-xs font-medium text-sky-900"
        >
          <BookOpen className="h-3 w-3" aria-hidden="true" />
          Based on: {c.title}
          {c.page != null ? `, p.${c.page}` : ''}
        </span>
      ))}
    </div>
  );
};
