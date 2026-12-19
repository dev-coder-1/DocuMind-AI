
export const chunkText = (text, chunkSize = 1000, overlap = 150) => {
  if (!text || typeof text !== "string") {
    throw new Error("Valid text is required");
  }

  if (
    chunkSize <= 0 ||
    overlap < 0 ||
    overlap >= chunkSize
  ) {
    throw new Error("Invalid chunk configuration");
  }

  const chunks = [];

  let start = 0;
  let chunkIndex = 0;

  while (start < text.length) {
    const proposedEnd = Math.min(
      start + chunkSize,
      text.length
    );

    let end = proposedEnd;

    if (proposedEnd < text.length) {
      const lastSpace = text.lastIndexOf(" ", proposedEnd);

      if (lastSpace > start) {
        end = lastSpace;
      }
    }

    const content = text.slice(start, end).trim();

    if (content) {
      chunks.push({
        chunkIndex: chunkIndex++,
        content,
        startOffset: start,
        endOffset: end,
      });
    }

    if (end >= text.length) break;

    const nextStart = end - overlap;

    if (nextStart <= start) {
      throw new Error("Chunking failed to make progress");
    }

    start = nextStart;
  }

  return chunks;
};

// Generate chunks independently for each PDF page.
export const chunkPages = (
  pages,
  chunkSize = 1000,
  overlap = 150
) => {
  if (!Array.isArray(pages) || pages.length === 0) {
    throw new Error("Valid PDF pages are required");
  }

  const allChunks = [];
  let globalChunkIndex = 0;

  for (const page of pages) {
    if (
      !Number.isInteger(page.pageNumber) ||
      page.pageNumber < 1
    ) {
      throw new Error("Invalid page number");
    }

    if (!page.text || typeof page.text !== "string") {
      continue;
    }

    const pageChunks = chunkText(
      page.text,
      chunkSize,
      overlap
    );

    for (const chunk of pageChunks) {
      allChunks.push({
        chunkIndex: globalChunkIndex++,
        content: chunk.content,
        pageNumber: page.pageNumber,
        startOffset: chunk.startOffset,
        endOffset: chunk.endOffset,
      });
    }
  }

  return allChunks;
};
    