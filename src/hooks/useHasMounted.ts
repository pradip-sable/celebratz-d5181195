import { useEffect, useState } from "react";

/**
 * Returns false on SSR and initial client hydration, then true once mounted.
 * Useful for deferring client-only active styling so SSR HTML matches first render.
 */
export function useHasMounted(): boolean {
  const [hasMounted, setHasMounted] = useState(false);

  useEffect(() => {
    setHasMounted(true);
  }, []);

  return hasMounted;
}
