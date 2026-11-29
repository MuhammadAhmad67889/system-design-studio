import type { ChapterColor } from '@/lib/types';

/*
 * Background class for a chapter's colour swatch. One map for every
 * place that shows chapters: the home grid, the curriculum page, the
 * labs list, the course sidebar and the mobile drawer.
 */
export const chapterColorClass: Record<ChapterColor, string> = {
  leaf: 'bg-leaf',
  amber: 'bg-amber',
  sky: 'bg-sky',
  lilac: 'bg-lilac',
};
