/*
 * The site's main navigation, shared by the desktop nav, the mobile
 * drawer and the footer so the three can never drift apart.
 */

export interface NavLink {
  href: string;
  label: string;
}

export const NAV_LINKS: NavLink[] = [
  { href: '/learn', label: 'Learn' },
  { href: '/practice', label: 'Practice' },
  { href: '/labs', label: 'Labs' },
  { href: '/design-lab', label: 'Design Lab' },
  { href: '/playground', label: 'Playground' },
  { href: '/cheatsheets', label: 'Cheatsheets' },
  { href: '/calculator', label: 'Calculator' },
  { href: '/case-studies', label: 'Case Studies' },
  { href: '/search', label: 'Search' },
];
