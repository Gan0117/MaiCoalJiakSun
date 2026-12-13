/**
 * Standard page frame. Every feature page renders inside <Page> so spacing,
 * width, headings and the browser tab title stay consistent.
 *
 * - layout="contained" (default): white page, centred 1280px column with
 *   standard padding. Use for forms, tables, reports and settings.
 * - layout="full": edge-to-edge workspace with no padding. Use for the map,
 *   3D studio and any canvas that owns the whole viewport.
 */
import { useEffect, type ReactNode } from 'react';
import { BRAND } from '@/app/brand';
import { cn } from '../ui/cn';

export function Page({
  title,
  layout = 'contained',
  className,
  children,
}: {
  /** Page name: announced as the page heading and shown in the browser tab. */
  title: string;
  layout?: 'contained' | 'full';
  className?: string;
  children?: ReactNode;
}) {
  useEffect(() => {
    document.title = `${title} · ${BRAND.name}`;
  }, [title]);

  return (
    <section aria-label={title} className={cn(layout === 'full' ? 'relative h-full' : 'mx-auto w-full max-w-[1280px] px-4 pb-24 pt-5 sm:px-6 sm:pt-6 lg:px-8 lg:pt-8', className)}>
      <h1 className="sr-only">{title}</h1>
      {children}
    </section>
  );
}
