import "dotenv/config";

import { generateEmbedding } from "../services/embedding.service.js";

const text = "Redis is an in-memory database used for caching.";

const embedding = await generateEmbedding(text);

console.log("Embedding generated successfully!");
console.log("Vector dimensions:", embedding.length);
console.log("First 10 values:", embedding.slice(0, 10));