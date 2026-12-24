import { Bone, Loading } from "../components/skeletons/Skeleton";

/** Admin tabs waiting on their data: cards for the photo grids, rows for lists, or one block. */
export default function AdminSkeleton({ shape }: { shape: "grid" | "rows" | "map" }) {
  return (
    <div className="sk-enter">
      <Loading what="this tab" />
      {shape === "grid" && (
        <div className="admin-grid">
          {Array.from({ length: 12 }, (_, i) => (
            <Bone key={i} className="sk-card" />
          ))}
        </div>
      )}
      {shape === "rows" && (
        <div className="sk-rows">
          {Array.from({ length: 6 }, (_, i) => (
            <Bone key={i} />
          ))}
        </div>
      )}
      {shape === "map" && <Bone className="sk-map" />}
    </div>
  );
}
