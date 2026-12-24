import { Bone, Loading } from '@/app/components/skeletons/Skeleton';

/** The story's frame, progress bar and first slide. */
export default function WrappedLoading() {
  return (
    <main className="wr">
      <Loading what="the story" />
      <div className="wr-frame" aria-hidden="true">
        <div className="wr-top">
          <div className="wr-progress">
            {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
              <span key={i} className="wr-seg" />
            ))}
          </div>
        </div>
        <div className="wr-body wr-cover sk-enter">
          <div className="wr-stack">
            <Bone className="sk-text" style={{ width: 220 }} />
            {[0, 1, 2, 3].map((i) => (
              <Bone key={i} className="sk-echo" style={{ marginLeft: i * 24 }} />
            ))}
          </div>
          <div className="wr-byline">
            <Bone className="sk-text" style={{ width: 90 }} />
            <Bone className="sk-text" style={{ width: 90 }} />
          </div>
        </div>
      </div>
    </main>
  );
}
