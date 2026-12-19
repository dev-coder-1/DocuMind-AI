import embeddingClient from "../config/embeddingClient.js";

export const generateEmbedding = async (text) => {
  if (!text || typeof text !== "string") {
    throw new Error("Valid text is required");
  }

  const response = await embeddingClient.embeddings.create({
    model: "jina-embeddings-v5-text-small",
    input: text,
  });

  const embedding = response.data[0].embedding;

  if (embedding.length !== 1024) {
    throw new Error(
      `Unexpected embedding dimensions: ${embedding.length}`
    );
  }

  return embedding;
};