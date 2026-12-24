import SiteHeader from '../SiteHeader';
import { Bone } from './Skeleton';

/** The year filter's row, so the map doesn't jump when the real one arrives. */
export function YearsSkeleton() {
  return (
    <div className="years" aria-hidden="true">
      <span className="years-label">
        <Bone className="sk-text" style={{ width: 40 }} />
      </span>
      <div className="sk-years">
        {[0, 1, 2, 3, 4].map((i) => (
          <Bone key={i} className="sk-text" style={{ width: 36 }} />
        ))}
      </div>
    </div>
  );
}

/** The map page before its photos have arrived from the server. */
export default function MapSkeleton() {
  return (
    <div className="mapshell">
      <SiteHeader current="map" />
      <div className="mapframe">
        <Bone className="sk-fill" />
        <span className="sr-only" role="status">
          Loading the map
        </span>
      </div>
      <YearsSkeleton />
    </div>
  );
}
