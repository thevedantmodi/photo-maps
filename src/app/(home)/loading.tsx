import SiteHeader from '../components/SiteHeader';
import { Bone, Loading } from '../components/skeletons/Skeleton';

/** The landing page's first screen, while the newest photographs are fetched. */
export default function LandingLoading() {
  return (
    <main className="landing">
      <div className="landing-first">
        <SiteHeader current="landing" />
        <section className="landing-hero sk-enter">
          <Loading what="the home page" />
          <div className="landing-rows" aria-hidden="true">
            {[0, 1, 2, 3].map((i) => (
              <span key={i} className="sk-row" style={{ '--i': i } as React.CSSProperties}>
                <Bone />
                <Bone />
              </span>
            ))}
          </div>
          <Bone className="sk-cta" />
          <Bone className="sk-hero-photo" />
        </section>
        <footer className="landing-foot" aria-hidden="true">
          <span>
            <Bone className="sk-text" style={{ width: 110 }} />
          </span>
          <span>
            <Bone className="sk-text" style={{ width: 90 }} />
          </span>
        </footer>
      </div>
    </main>
  );
}
