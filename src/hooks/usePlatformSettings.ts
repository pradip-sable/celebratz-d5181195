import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getPlatformSettings } from "@/lib/settings.functions";

export const PLATFORM_SETTINGS_QUERY_KEY = ["platform-settings"] as const;

/**
 * Reads global platform settings for authenticated admin and vendor routes.
 * While loading, `isEditRestrictionEnabled` stays false so lock UI does not flash;
 * if the fetch fails, it defaults to enabled (`true`) to match server enforcement.
 */
export function usePlatformSettings() {
  const fetchPlatformSettings = useServerFn(getPlatformSettings);

  const query = useQuery({
    queryKey: PLATFORM_SETTINGS_QUERY_KEY,
    queryFn: () => fetchPlatformSettings(),
    staleTime: 30_000,
    refetchOnWindowFocus: true,
  });

  const isLoaded = !query.isPending;
  const editRestrictionEnabled = query.data?.editRestrictionEnabled ?? true;

  return {
    editRestrictionEnabled,
    isLoaded,
    isEditRestrictionEnabled: isLoaded && editRestrictionEnabled,
    isError: query.isError,
    isFetching: query.isFetching,
    refetch: query.refetch,
  };
}
