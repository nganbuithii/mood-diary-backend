-- AlterTable
ALTER TABLE "future_letters" ADD COLUMN     "songArtist" TEXT,
ADD COLUMN     "songArtworkUrl" TEXT,
ADD COLUMN     "songExternalId" TEXT,
ADD COLUMN     "songPreviewUrl" TEXT,
ADD COLUMN     "songTitle" TEXT;

-- AlterTable
ALTER TABLE "outgoing_letters" ADD COLUMN     "songArtist" TEXT,
ADD COLUMN     "songArtworkUrl" TEXT,
ADD COLUMN     "songExternalId" TEXT,
ADD COLUMN     "songPreviewUrl" TEXT,
ADD COLUMN     "songTitle" TEXT;
