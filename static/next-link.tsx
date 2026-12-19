// The static demo has no Next.js router; the workspace only links to its own home page.
import type { AnchorHTMLAttributes } from "react";

export default function Link({
  href,
  ...rest
}: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) {
  return <a href={href === "/" ? "./" : href} {...rest} />;
}
