import Link from 'next/link';
export function Brand({ href = '/' }: { href?: string }) {
  return <Link href={href} className="brand" aria-label="OOTD – Fashion Recommendation">
    <svg viewBox="0 0 110 41" width="110" height="41" aria-hidden="true" fill="currentColor">
      <text x="0" y="26" className="brand-wordmark">OOTD</text>
      <text x="1" y="37" className="brand-caption">Fashion Recommendation</text>
    </svg>
  </Link>;
}
