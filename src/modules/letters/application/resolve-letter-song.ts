import { Song, SongCatalog } from '../../songs/domain/song-catalog';
import { SongNotFoundError } from '../../songs/domain/song-not-found.error';

export async function resolveLetterSong(songCatalog: SongCatalog, songId: string | undefined): Promise<Song | null> {
  if (!songId) return null;
  const song = await songCatalog.findById(songId);
  if (!song) throw new SongNotFoundError(songId);
  return song;
}
