"use client";

import Link, { useLinkStatus } from "next/link";
import type { ComponentProps } from "react";
import { createPortal } from "react-dom";
import GalaxyLoading from "./galaxy-loading";

function PendingNavigation() {
  const { pending } = useLinkStatus();
  if (!pending) return null;
  // A modal node sheet is above the document, even above fixed overlays.
  return createPortal(<GalaxyLoading />, document.querySelector("dialog:modal") ?? document.body);
}

export default function ExplorerLink({ children, ...props }: ComponentProps<typeof Link>) {
  return <Link {...props}>{children}<PendingNavigation /></Link>;
}
