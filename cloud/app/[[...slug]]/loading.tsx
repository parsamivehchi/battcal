// Shown while [[...slug]]/page.tsx's requireOwner() check is resolving - the SPA catch-all only,
// never /login or /auth/* (Next scopes loading.tsx to the segment it lives in and its children,
// per app-template-flagship.md's "app/(app)/loading.tsx" contract; a copy at the app root would
// also wrap the login door and could flash a dashboard-shaped skeleton in front of the sign-in
// card). Shimmer content slot only - no nav, no chrome; the real shell only exists once
// DashboardClient decides what to render.
import { Skeleton } from '../../../dashboard/src/kit/ui';

export default function Loading() {
  return (
    <div className="mx-auto max-w-[1400px] space-y-3 px-4 py-6 sm:px-6" aria-hidden="true">
      <Skeleton height={32} className="w-48" />
      <Skeleton height={460} />
      <Skeleton height={48} />
    </div>
  );
}
