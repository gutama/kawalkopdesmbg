import React from 'react';

/** Standard page width and spacing. */
export function PageShell({ children }: { readonly children: React.ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-10 px-4 py-8 sm:px-6 lg:px-8">
      {children}
    </main>
  );
}
