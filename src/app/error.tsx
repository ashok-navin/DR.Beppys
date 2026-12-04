"use client";

import { useEffect } from "react";
import { Button, ButtonLink } from "@/components/ui/Button";
import { SomethingWrongIllustration } from "@/components/illustrations";

/** Route-level error boundary: shown instead of a blank "Application error" screen. */
export default function RouteError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error("Route error:", error);
  }, [error]);

  return (
    <main className="min-h-[70vh] flex items-center justify-center px-4 py-16 bg-[#faf8f3]">
      <div role="alert" className="max-w-md w-full text-center bg-white rounded-3xl border border-stone-100 shadow-card p-8 sm:p-10">
        <div className="flex justify-center mb-4">
          <SomethingWrongIllustration size="md" />
        </div>
        <p className="text-xs font-bold uppercase tracking-widest text-[#B81D24]">Something went wrong</p>
        <h1 className="font-serif text-2xl font-bold text-[#1E1916] mt-2">This page couldn&apos;t load</h1>
        <p className="text-sm text-stone-500 mt-3">
          Please try again. If it keeps happening, come back in a few minutes.
          {error.digest ? <span className="block mt-2 text-xs text-stone-400">Reference: {error.digest}</span> : null}
        </p>
        <div className="mt-7 flex flex-col sm:flex-row gap-3 justify-center">
          <Button type="button" variant="primary" size="md" className="px-6" onClick={() => reset()}>
            Try again
          </Button>
          <ButtonLink href="/" variant="secondary" size="md" className="px-6">
            Go to Home
          </ButtonLink>
        </div>
      </div>
    </main>
  );
}
