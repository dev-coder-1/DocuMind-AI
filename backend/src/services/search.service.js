
import embeddingClient from "../config/embeddingClient.js";
import prisma from "../config/prisma.js";

const EMBEDDING_MODEL = "jina-embeddings-v5-text-small";
const EMBEDDING_DIMENSIONS = 1024;
const RRF_K = 60;

export const searchDocumentChunks = async ({
  userId,
  query,
  limit = 15,
  documentId = null,
}) => {
  // Validate inputs
  if (!userId || !query?.trim()) {
    throw new Error("User ID and search query are required");
  }

  if (!Number.isInteger(limit) || limit < 1 || limit > 50) {
    throw new Error("Search limit must be between 1 and 50");
  }

  if (
    documentId !== null &&
    (typeof documentId !== "string" || !documentId.trim())
  ) {
    throw new Error("A valid document ID is required");
  }

  const cleanQuery = query.trim();
  const candidateLimit = Math.max(limit * 3, 30);

  // STEP 1: Generate query embedding
  const response = await embeddingClient.embeddings.create({
    model: EMBEDDING_MODEL,
    input: cleanQuery,
  });

  const embedding = response.data?.[0]?.embedding;

  if (
    !Array.isArray(embedding) ||
    embedding.length !== EMBEDDING_DIMENSIONS
  ) {
    throw new Error("Unexpected embedding dimensions");
  }

  const vector = `[${embedding.join(",")}]`;

  // STEP 2: Hybrid retrieval using vector + keyword search
  const results = await prisma.$queryRaw`
    WITH query_terms AS (
      SELECT websearch_to_tsquery(
        'english',
        ${cleanQuery}
      ) AS search_query
    ),

    vector_results AS (
      SELECT
        dc."id",
        dc."documentId",
        dc."chunkIndex",
        dc."content",
        dc."pageNumber",
        dc."rowStart",
        dc."rowEnd",
        dc."startOffset",
        dc."endOffset",
        d."name" AS "documentName",

        dc."embedding" <=> ${vector}::vector AS distance,

        ROW_NUMBER() OVER (
          ORDER BY dc."embedding" <=> ${vector}::vector ASC
        ) AS vector_rank

      FROM "DocumentChunk" dc

      INNER JOIN "Document" d
        ON d."id" = dc."documentId"

      WHERE d."userId" = ${userId}
        AND d."status" = 'COMPLETED'
        AND dc."embedding" IS NOT NULL

        AND (
          ${documentId}::text IS NULL
          OR d."id" = ${documentId}::text
        )

      ORDER BY distance ASC

      LIMIT ${candidateLimit}
    ),

    keyword_results AS (
      SELECT
        dc."id",
        dc."documentId",
        dc."chunkIndex",
        dc."content",
        dc."pageNumber",
        dc."rowStart",
        dc."rowEnd",
        dc."startOffset",
        dc."endOffset",
        d."name" AS "documentName",

        ts_rank_cd(
          to_tsvector('english', dc."content"),
          query_terms.search_query
        ) AS keyword_score,

        ROW_NUMBER() OVER (
          ORDER BY
            ts_rank_cd(
              to_tsvector('english', dc."content"),
              query_terms.search_query
            ) DESC
        ) AS keyword_rank

      FROM "DocumentChunk" dc

      INNER JOIN "Document" d
        ON d."id" = dc."documentId"

      CROSS JOIN query_terms

      WHERE d."userId" = ${userId}
        AND d."status" = 'COMPLETED'

        AND (
          ${documentId}::text IS NULL
          OR d."id" = ${documentId}::text
        )

        AND to_tsvector('english', dc."content")
            @@ query_terms.search_query

      ORDER BY keyword_score DESC

      LIMIT ${candidateLimit}
    ),

    combined_results AS (
      SELECT
        id,
        "documentId",
        "chunkIndex",
        content,
        "pageNumber",
        "rowStart",
        "rowEnd",
        "startOffset",
        "endOffset",
        "documentName",
        distance,

        1.0 / (${RRF_K} + vector_rank) AS rrf_score,

        'VECTOR'::text AS search_source,

        NULL::bigint AS keyword_rank_value,
        NULL::real AS keyword_score_value

      FROM vector_results

      UNION ALL

      SELECT
        id,
        "documentId",
        "chunkIndex",
        content,
        "pageNumber",
        "rowStart",
        "rowEnd",
        "startOffset",
        "endOffset",
        "documentName",

        NULL::double precision AS distance,

        1.0 / (${RRF_K} + keyword_rank) AS rrf_score,

        'KEYWORD'::text AS search_source,

        keyword_rank AS keyword_rank_value,
        keyword_score AS keyword_score_value

      FROM keyword_results
    ),

    aggregated_results AS (
      SELECT
        id,
        "documentId",
        "chunkIndex",
        content,
        "pageNumber",
        "rowStart",
        "rowEnd",
        "startOffset",
        "endOffset",
        "documentName",

        MIN(distance) AS distance,

        SUM(rrf_score) AS relevance_score,

        MAX(
          CASE
            WHEN search_source = 'VECTOR' THEN 1
            ELSE 0
          END
        ) AS matched_vector,

        MAX(
          CASE
            WHEN search_source = 'KEYWORD' THEN 1
            ELSE 0
          END
        ) AS matched_keyword,

        MIN(keyword_rank_value) AS keyword_rank,
        MAX(keyword_score_value) AS keyword_score

      FROM combined_results

      GROUP BY
        id,
        "documentId",
        "chunkIndex",
        content,
        "pageNumber",
        "rowStart",
        "rowEnd",
        "startOffset",
        "endOffset",
        "documentName"
    )

    SELECT *
    FROM aggregated_results

    ORDER BY relevance_score DESC

    LIMIT ${limit}
  `;

  return results;
};
