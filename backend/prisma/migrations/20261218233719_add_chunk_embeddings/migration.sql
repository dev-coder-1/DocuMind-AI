-- Enable pgvector extension
CREATE EXTENSION IF NOT EXISTS vector;

-- Add embedding column
ALTER TABLE "DocumentChunk"
ADD COLUMN "embedding" vector(1024);