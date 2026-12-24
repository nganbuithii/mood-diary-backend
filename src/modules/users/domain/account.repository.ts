import { Mood } from '../../../shared/mood';
import { SongSnapshot } from '../../songs/domain/song-snapshot';

export interface AccountExportProfile {
  email: string;
  displayName: string;
  avatarUrl: string | null;
  createdAt: Date;
}

export interface AccountExportEntry extends SongSnapshot {
  entryDate: Date;
  mood: Mood;
  note: string | null;
  photoUrls: string[];
  isFavorite: boolean;
  reply: string | null;
  repliedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface AccountExportLetter extends SongSnapshot {
  body: string;
  moodAtWriting: Mood | null;
  postedFrom: string | null;
  deliverAt: Date;
  openedAt: Date | null;
  createdAt: Date;
}

export interface AccountExportData {
  profile: AccountExportProfile;
  entries: AccountExportEntry[];
  letters: AccountExportLetter[];
}

export interface AccountRepository {
  /** Live (not soft-deleted) entries only, oldest first. */
  findExportData(userId: string): Promise<AccountExportData | null>;
  /** Removes the user row; every owned record goes with it through ON DELETE CASCADE. */
  delete(userId: string): Promise<void>;
}

export const ACCOUNT_REPOSITORY = Symbol('ACCOUNT_REPOSITORY');
