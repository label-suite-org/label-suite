import { useEffect, useState } from "react";

/** Keep an inline workspace view shareable without remounting its editors. */
export function useWorkspaceTab<T extends string>(
  initialTab: T | (() => T),
  readTab: (params: URLSearchParams) => T,
  clearOnSelect: readonly string[] = [],
) {
  const [tab, setTab] = useState(initialTab);

  useEffect(() => {
    const restore = () => setTab(readTab(new URLSearchParams(window.location.search)));
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, [readTab]);

  function selectTab(next: T) {
    if (next === tab) return;
    const url = new URL(window.location.href);
    url.searchParams.set("tab", next);
    for (const param of clearOnSelect) url.searchParams.delete(param);
    window.history.pushState(window.history.state, "", url);
    setTab(next);
  }

  return [tab, selectTab] as const;
}
