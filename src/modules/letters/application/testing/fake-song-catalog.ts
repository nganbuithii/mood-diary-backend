import { Song, SongCatalog } from '../../../songs/domain/song-catalog';

export const SUNFLOWER: Song = {
  id: '1440843496',
  title: 'Sunflower',
  artist: 'Post Malone',
  artworkUrl: 'https://art.test/sunflower.jpg',
  previewUrl: 'https://audio.test/sunflower.m4a',
};

export class FakeSongCatalog implements SongCatalog {
  search(): Promise<Song[]> {
    return Promise.resolve([]);
  }

  findById(id: string): Promise<Song | null> {
    return Promise.resolve(id === SUNFLOWER.id ? SUNFLOWER : null);
  }

  trending(): Promise<Song[]> {
    return Promise.resolve([]);
  }
}
