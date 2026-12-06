/**
 * The story, plus a slot for a photo opened from it. Clicking a photo on a slide pushes
 * /p/<slug>; @modal/(...)p intercepts that and draws the photo page over the story, so the
 * story stays mounted underneath and Close comes back to the same slide (as on the map).
 */
export default function WrappedLayout({
  children,
  modal,
}: {
  children: React.ReactNode;
  modal: React.ReactNode;
}) {
  return (
    <>
      {children}
      {modal}
    </>
  );
}
