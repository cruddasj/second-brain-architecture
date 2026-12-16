"use client";

import Link, { useLinkStatus } from "next/link";
import { useContext, useEffect, type ComponentProps } from "react";
import { NavigationPending } from "./loading-screen";

function PendingNavigation() {
  const { pending } = useLinkStatus();
  const setPending = useContext(NavigationPending);
  useEffect(() => {
    if (!pending) return;
    setPending(true);
    return () => setPending(false);
  }, [pending, setPending]);
  return null;
}

export default function ExplorerLink({ children, ...props }: ComponentProps<typeof Link>) {
  return <Link {...props}>{children}<PendingNavigation /></Link>;
}
