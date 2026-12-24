import { Song } from './song-catalog';

/** A copy of a song as it was when chosen, so it still shows after leaving the catalog. */
export interface SongSnapshot {
  songExternalId: string | null;
  songTitle: string | null;
  songArtist: string | null;
  songArtworkUrl: string | null;
  songPreviewUrl: string | null;
}

export function toSongSnapshot(song: Song | null): SongSnapshot {
  return {
    songExternalId: song?.id ?? null,
    songTitle: song?.title ?? null,
    songArtist: song?.artist ?? null,
    songArtworkUrl: song?.artworkUrl ?? null,
    songPreviewUrl: song?.previewUrl ?? null,
  };
}

export function fromSongSnapshot(snapshot: SongSnapshot): Song | null {
  if (!snapshot.songExternalId || !snapshot.songTitle || !snapshot.songArtist) return null;
  return {
    id: snapshot.songExternalId,
    title: snapshot.songTitle,
    artist: snapshot.songArtist,
    artworkUrl: snapshot.songArtworkUrl,
    previewUrl: snapshot.songPreviewUrl,
  };
}
