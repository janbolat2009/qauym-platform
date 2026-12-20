import type { ReactNode } from 'react';

/** The workspace shell stays mounted between Next.js routes. */
export default function Template({ children }: { children: ReactNode }) {
  return <div className="workspace-page min-w-0">{children}</div>;
}
