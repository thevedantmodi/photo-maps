import SiteHeader from '../components/SiteHeader';
import { YearsSkeleton } from '../components/skeletons/MapSkeleton';
import { Bone, Loading } from '../components/skeletons/Skeleton';

// Uneven, as place names and dates are.
const TILES = [
  [160, 90],
  [120, 110],
  [180, 70],
  [140, 100],
  [110, 80],
  [170, 95],
];

/** The directory's heading, year filter and first places. */
export default function DirectoryLoading() {
  return (
    <main className="dir">
      <SiteHeader current="directory" />
      <div className="dir-head">
        <h1>Directory</h1>
        <p className="dir-sum">
          <Bone className="sk-text" style={{ width: 130 }} />
        </p>
      </div>
      <Loading what="the directory" />
      <YearsSkeleton />
      <div className="dir-year sk-enter" aria-hidden="true">
        <div className="dir-year-name">
          <Bone className="sk-year" />
        </div>
        <div className="dir-wall">
          {TILES.map(([place, when], i) => (
            <div key={i} className="dir-tile">
              <Bone className="sk-tile-photo" />
              <Bone className="sk-text" style={{ width: place }} />
              <Bone className="sk-text" style={{ width: when }} />
            </div>
          ))}
        </div>
      </div>
    </main>
  );
}
