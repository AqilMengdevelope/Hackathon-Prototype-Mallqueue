// Short, anonymous spatial associations; not identity tracking or occlusion detection.
// "Unknown" marks a previous position, never a person inferred through an obstacle.
export type DetectionBox = { x: number; y: number; w: number; h: number; score: number };
export type CountingZone = [number, number, number, number];
export type DetectionStatus = "visible" | "uncertain" | "lost";
export type DetectionTrack = {
  id: number;
  box: DetectionBox;
  status: DetectionStatus;
  lastSeen: number;
  hasConfidentDetection: boolean;
};
export type TrackerState = { tracks: DetectionTrack[]; time: number | null; nextId: number };
export const CONFIDENT_SCORE = 0.45;
export const LAST_SEEN_SECONDS = 0.8;
export function emptyTracker(): TrackerState { return { tracks: [], time: null, nextId: 1 }; }
export function footInZone(box: DetectionBox, zone: CountingZone): boolean {
  const x = box.x + box.w / 2;
  const y = box.y + box.h * 0.97;
  return x >= zone[0] && x <= zone[2] && y >= zone[1] && y <= zone[3];
}
function iou(a: DetectionBox, b: DetectionBox): number {
  const width = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
  const height = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  const intersection = width * height;
  return intersection / Math.max(1e-9, a.w * a.h + b.w * b.h - intersection);
}
export function updateTracker(previous: TrackerState, boxes: DetectionBox[], time: number): TrackerState {
  // Reject stale associations on loops, explicit backwards seeks or large frame gaps.
  const old = previous.time === null || time < previous.time || time - previous.time > 1
    ? [] : previous.tracks.filter((track) => time - track.lastSeen <= LAST_SEEN_SECONDS);
  const pairs: { track: number; detection: number; overlap: number }[] = [];
  old.forEach((track, t) => boxes.forEach((box, d) => {
    const overlap = iou(track.box, box);
    // Deliberately conservative: no long-distance extrapolation through signs.
    if (overlap >= 0.25) pairs.push({ track: t, detection: d, overlap });
  }));
  pairs.sort((a, b) => b.overlap - a.overlap);
  const usedTracks = new Set<number>();
  const matches = new Map<number, DetectionTrack>();
  for (const pair of pairs) {
    if (usedTracks.has(pair.track) || matches.has(pair.detection)) continue;
    usedTracks.add(pair.track);
    matches.set(pair.detection, old[pair.track]);
  }
  let nextId = previous.nextId;
  const tracks: DetectionTrack[] = boxes.map((box, index) => {
    const prior = matches.get(index);
    const confident = box.score >= CONFIDENT_SCORE;
    return {
      id: prior?.id ?? nextId++, box,
      status: confident ? "visible" : "uncertain",
      lastSeen: time,
      hasConfidentDetection: confident || !!prior?.hasConfidentDetection,
    };
  });
  old.forEach((track, index) => {
    // Never make an unknown ghost from an unconfirmed-only candidate.
    if (!usedTracks.has(index) && track.hasConfidentDetection && time - track.lastSeen <= LAST_SEEN_SECONDS) {
      tracks.push({ ...track, status: "lost" });
    }
  });
  return { tracks, time, nextId };
}
export function observationCounts(tracks: DetectionTrack[], zone: CountingZone) {
  return {
    visible: tracks.filter((t) => t.status === "visible" && footInZone(t.box, zone)).length,
    uncertain: tracks.filter((t) => t.status === "uncertain" && footInZone(t.box, zone)).length,
    lost: tracks.filter((t) => t.status === "lost" && footInZone(t.box, zone)).length,
  };
}
