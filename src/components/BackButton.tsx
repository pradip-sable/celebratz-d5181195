import { useCanGoBack, useNavigate, useRouter } from "@tanstack/react-router";
import { ChevronLeft } from "lucide-react";

export interface BackButtonProps {
  fallbackTo: "/search" | "/packages";
  className?: string;
}

/**
 * Navigates back through TanStack Router history when the user arrived via an in-app route,
 * falling back to `fallbackTo` for direct or shared visits. Always renders a `<button>`
 * so SSR markup never mismatches client browser history state on page refresh.
 */
export function BackButton({ fallbackTo, className = "" }: BackButtonProps) {
  const router = useRouter();
  const navigate = useNavigate();
  const canGoBack = useCanGoBack();

  const handleBack = () => {
    if (canGoBack) {
      router.history.back();
      return;
    }
    void navigate({ to: fallbackTo });
  };

  return (
    <button
      type="button"
      onClick={handleBack}
      aria-label="Back"
      className={`inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground transition-colors cursor-pointer ${className}`}
    >
      <ChevronLeft className="h-4 w-4" />
      <span>Back</span>
    </button>
  );
}
