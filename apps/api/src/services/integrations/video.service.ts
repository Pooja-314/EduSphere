import { env } from '../../config/env';

export interface VideoPlaybackInfo {
  provider: string;
  isMock: boolean;
  videoId: string;
  embedUrl: string;
  posterUrl: string;
  durationSeconds: number;
  captionsAvailable: boolean;
}

export interface VideoProvider {
  resolvePlayback(videoUrl: string | null, videoProviderId: string | null, durationMinutes: number): VideoPlaybackInfo;
}

class MockVideoProvider implements VideoProvider {
  resolvePlayback(videoUrl: string | null, videoProviderId: string | null, durationMinutes: number): VideoPlaybackInfo {
    const id = videoProviderId || 'vid_default_demo';
    return {
      provider: 'mock-streaming',
      isMock: true,
      videoId: id,
      embedUrl: videoUrl && videoUrl.startsWith('http') ? videoUrl : `/api/v1/integrations/video/stream/${id}`,
      posterUrl: `/api/v1/integrations/video/poster/${id}`,
      durationSeconds: Math.max(60, durationMinutes * 60),
      captionsAvailable: true,
    };
  }
}

export const videoService: VideoProvider = new MockVideoProvider();

export function getVideoProviderStatus() {
  return {
    provider: env.VIDEO_PROVIDER,
    mode: 'mock',
    description: 'Local mock video streaming adapter (replace with Mux/Vimeo/Cloudflare Stream in production)',
  };
}
