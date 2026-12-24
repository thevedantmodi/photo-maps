import SiteHeader from '../components/SiteHeader';
import { YearsSkeleton } from '../components/skeletons/MapSkeleton';
import { Bone, Loading } from '../components/skeletons/Skeleton';

// Uneven, as place names and dates are.
const ROWS = [
  [120, 90],
  [160, 70],
  [100, 110],
  [140, 80],
  [180, 100],
  [110, 75],
  [150, 95],
];

/** The directory's heading, year filter and first trips. */
export default function DirectoryLoading() {
  return (
    <main className="dir">
      <SiteHeader current="directory" />
      <div className="dir-head">
        <h1 className="label" style={{ margin: 0 }}>
          Directory
        </h1>
        <p className="dir-sum">
          <Bone className="sk-text" style={{ width: 130 }} />
        </p>
      </div>
      <Loading what="the directory" />
      <YearsSkeleton />
      <div className="dir-table sk-enter" aria-hidden="true">
        <div className="trip-year">
          <div className="trip-year-name">
            <Bone className="sk-year" />
          </div>
          <div className="dir-list">
            {ROWS.map(([place, when], i) => (
              <div key={i} className="sk-trip">
                <Bone className="sk-trip-photo" />
                <Bone className="sk-text" style={{ width: place }} />
                <Bone className="sk-text" style={{ width: when }} />
              </div>
            ))}
          </div>
        </div>
      </div>
    </main>
  );
}
