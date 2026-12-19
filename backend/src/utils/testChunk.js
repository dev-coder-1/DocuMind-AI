import { chunkText } from "./chunkText.js";

const sampleText = `
DocuMind AI is a document intelligence platform.
It allows users to upload documents and ask questions.
The platform uses embeddings and vector search.
Redis handles background document processing.
PostgreSQL stores document metadata and chunks.
`;

const chunks = chunkText(sampleText, 100, 20);

console.log("Total chunks:", chunks.length);

console.log(JSON.stringify(chunks, null, 2));