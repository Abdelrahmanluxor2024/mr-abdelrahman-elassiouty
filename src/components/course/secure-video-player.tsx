/**
 * Backwards-compatible entry point.
 *
 * The player implementation now lives in `./blue-video-player` (BlueVideoPlayer);
 * this module re-exports it under the historical name so existing imports
 * keep working.
 */
export { BlueVideoPlayer, BlueVideoPlayer as SecureVideoPlayer } from "./blue-video-player";
export type { BlueVideoPlayerProps } from "./blue-video-player";
