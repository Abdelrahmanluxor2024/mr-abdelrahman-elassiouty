export type SavedVideoProgress = {
  position: number;
  duration: number;
  percent: number;
  completed: boolean;
};

export function videoProgressKey(lessonId: string, mediaId: string): string {
  return `lesson-video-progress:${lessonId}:${mediaId}`;
}

export function parseVideoProgress(value: string | null): SavedVideoProgress | null {
  if (!value) return null;
  try {
    const data = JSON.parse(value) as Partial<SavedVideoProgress>;
    if (
      typeof data.position !== "number" || !Number.isFinite(data.position) || data.position < 0 ||
      typeof data.duration !== "number" || !Number.isFinite(data.duration) || data.duration < 0
    ) return null;
    const completed = data.completed === true;
    const percent = completed ? 100 : data.duration > 0
      ? Math.max(0, Math.min(99, Math.floor((data.position / data.duration) * 100)))
      : 0;
    return { position: data.position, duration: data.duration, percent, completed };
  } catch {
    return null;
  }
}

export function resumePosition(progress: SavedVideoProgress | null): number {
  return progress && !progress.completed && progress.position > 5 ? progress.position : 0;
}

export function makeVideoProgress(position: number, duration: number, completed = false): SavedVideoProgress {
  const safeDuration = Number.isFinite(duration) ? Math.max(0, duration) : 0;
  const safePosition = Number.isFinite(position) ? Math.max(0, position) : 0;
  return {
    position: completed ? safeDuration : safePosition,
    duration: safeDuration,
    percent: completed ? 100 : safeDuration > 0
      ? Math.max(0, Math.min(99, Math.floor((safePosition / safeDuration) * 100)))
      : 0,
    completed,
  };
}
