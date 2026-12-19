import OpenAI from "openai";

const embeddingClient = new OpenAI({
  apiKey: process.env.JINA_API_KEY,
  baseURL: "https://api.jina.ai/v1",
});

export default embeddingClient;