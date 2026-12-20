# ABC University — Modern Minimal theme

Proposed shared design for the SMS, selected for the lecturer prototype. Ask all members to review before adopting it for other roles.

## Visual system

- Primary: `#6D28D9` (buttons and active accents); hover `#5B21B6`.
- Deep violet: `#4C1D95` (active text); lavender `#F1EAFD` (selected states).
- Page: `#F7F7FC`; panel: `#FFFFFF`; border: `#E9E5F1`.
- Text: `#201A35`; muted: `#625D73`.
- Statuses: amber Draft, blue Submitted, green Released. Label status in text as well as using colour.
- Use the existing Geist font with Arial fallback, compact data tables, 16px rounded panels, and 9px buttons.
- The desktop sidebar runs from the top to the bottom of the viewport, with the ABC University name and Student Management System caption in the sidebar. The adjacent main header places a borderless hamburger at its leading edge, and the sidebar supports icon-only mode. Small screens start with the navigation closed and reopen it from the hamburger. Collapsible course groups, active indicators and accessible navigation labels are reusable by all roles. Only link to routes that exist.

## Adoption

Import `PortalShell` from `@/components/shared/PortalShell` in the relevant role's layout.
Pass the role, actual home route, and navigation groups of existing pages. A group can be marked `collapsible: true`. Use `PortalIcon` and `PortalMetric` for common UI elements. Set `compact` on a metric card for a smaller horizontal icon-and-value layout. Import
`@/components/shared/portal-theme.module.css` for reusable buttons, panels, fields,
tables, metric cards, text and status badges. Colours are scoped to the shell.
The lecturer layout provides demonstration-state context; other roles should use their
own data and avoid importing lecturer mock data.

The shell is a presentation component, not an authentication or authorization mechanism.
The root homepage and shared login are unchanged; team members should agree who owns
those routes. No real account or academic information is stored in this prototype.


## Lecturer overview layout

The overview keeps four compact metrics (assigned courses, assessments,
saved marks, awaiting release) and two meaningful workflow charts: marks
saved/remaining by course and assessment status. The latter uses the same
draft/submitted/released statuses as the mark workflow. The chart styles are
scoped to `src/components/lecturer/overview.module.css`. The dashboard computes
mark-entry progress from saved assessment × enrolment mark entries, not unique
students or final course grades. Navigation collapses at small widths; charts
and cards adapt to the available main content width.
