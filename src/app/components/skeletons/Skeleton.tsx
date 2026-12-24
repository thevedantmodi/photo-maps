/**
 * Placeholders shaped like what's on its way, so a page holds its layout while it waits.
 * They're decoration: the wait is announced once, by <Loading>. Styles are in globals.css,
 * "Skeletons".
 */

/** One grey block. Size it with a class or style. */
export function Bone({ className, style }: { className?: string; style?: React.CSSProperties }) {
  return <span className={className ? `sk ${className}` : 'sk'} style={style} aria-hidden="true" />;
}

export function Loading({ what }: { what: string }) {
  return (
    <span className="sr-only" role="status">
      Loading {what}
    </span>
  );
}
