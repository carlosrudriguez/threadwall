/**
 * Ask the same connected environments as T3 for older settled thread titles.
 * T3 mounts the returned shells, so they keep their normal routing and visibility rules.
 */
import { useState } from "react";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { resolveOlderSettledScopes } from "@t3tools/client-runtime/state/thread-list";
import { useConnectedEnvironmentIds } from "../state/environments";
import { useOlderSettledShelf, useOlderSettledShelfGrowth } from "../state/olderSettledShelf";
import { useThreadSearch } from "../state/queries";

export function useHistory(
  threads: readonly EnvironmentThreadShell[], projects: ReadonlySet<string>, project: string, query: string,
) {
  const [requested, setRequested] = useState({ project, count: 0 });
  const environmentIds = useConnectedEnvironmentIds();
  const scopes = resolveOlderSettledScopes({
    environmentIds, scopedProjectKeys: projects,
  });
  const search = useThreadSearch(scopes.map(s => s.environmentId), query, {
    titlesOnly: true,
    projectIdsByEnvironment: Object.fromEntries(scopes.map(s => [s.environmentId, s.projectIds ?? []])),
  });
  const count = requested.project === project ? requested.count : 0;
  const shelf = useOlderSettledShelf({ scopes, expanded: count > 0, visibleCount: count });
  const listed = threads.filter(t => t.settledOverride === "settled" && shelf.isListed(t));
  const failed = useOlderSettledShelfGrowth(shelf, listed);
  return {
    searching: search.isPending,
    searchFailed: search.failed,
    remaining: shelf.unloadedCount(threads),
    loading: shelf.loading,
    failed,
    more() {
      if (failed) shelf.retry();
      else setRequested({ project, count: listed.length + 50 });
    },
  };
}
