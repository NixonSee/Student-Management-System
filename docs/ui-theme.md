# ABC University — Modern Neutral theme

Shared UI design for the SMS. The lecturer portal uses this theme; coordinate adoption of the shared components with the other members.

## Visual system

- Brand accent: `#6D28D9` (logo, primary buttons, focus and active navigation); hover `#5B21B6`.
- Active navigation: `#4C1D95` text with subtle lavender `#F1EDF9`.
- Neutral page: `#F5F6F8`; white panels and sidebar; borders `#E2E6EC`.
- Text: `#1E293B`; muted: `#64748B`.
- Draft: amber, Submitted: blue, Released: teal green. Include text labels, not color alone.
- Compact horizontal KPI cards with semantic icon tones (neutral, blue, teal, amber); use rounded neutral progress tracks and restrained brand fills.
- Prefer readable, compact tables, 12px panels and subtle borders/shadows.
- Desktop sidebar spans viewport height, with a borderless hamburger in the header. Sign out is below the account details. Icon-only and mobile navigation keep sign-out accessible.

## Adoption

Import `PortalShell` from `@/components/shared/PortalShell` in a role's layout.
Pass its actual role, home route, existing navigation groups, authenticated account name and existing sign-out action. Use `PortalIcon` and `PortalMetric` for common UI elements; set `compact` for horizontal summary cards. Optional metric `tone` and `progress` props support consistent visual treatment.

Import `@/components/shared/portal-theme.module.css` for buttons, panels, fields, tables, metrics and status badges. Colors are scoped to the shell. Role landing pages and the shared login page are not redesigned here.

The shell is presentation only; access control is enforced in the existing server code. The lecturer data comes from authenticated database queries. Other roles should use their own authorized queries, not lecturer fixtures.

## Lecturer overview layout

1. Four compact metrics: assigned courses, assessments, saved marks and awaiting release.
2. Needs your attention: total pending count and up to four tasks. Prioritize submitted assessments awaiting release, then complete drafts ready for submission, then incomplete drafts. Released assessments are excluded.
3. Compact saved-mark progress by course and assessment status donut with responsive legend.

Progress counts saved assessment × enrolment mark entries, not unique students or final course grades. All numbers and links use the authorized database records. Chart layout is scoped to `src/components/lecturer/overview.module.css`. Cards and charts respond to the available content width; tables can scroll horizontally when necessary.
