import type { ReactNode } from 'react';

// Cadre commun des documents signés par les établissements (29/11/2026).
export default function CadreDocumentPro({ version, children }: { version: string; children: ReactNode }) {
  return (
    <article className="text-[#c8c8d4]">
      {children}
      <p className="mt-6 text-[11px] text-[#606070]">Version : {version}</p>
    </article>
  );
}
