import { permanentRedirect } from 'next/navigation';

/** Roles are managed on the people page. */
export default function LegacyRoles() {
  permanentRedirect('/app/org/people');
}
