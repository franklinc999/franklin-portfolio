import Link from "next/link";

/** The site's mark: an orange FC tile and the domain, top left on every page. */
export function Brand() {
  return (
    <Link href="/" className="brand" aria-label="franklin.rocks, home">
      <span className="brand-mark" aria-hidden="true">
        FC
      </span>
      <span className="brand-name">franklin.rocks</span>
    </Link>
  );
}
