
import "dotenv/config";
import gemini from "../config/gemini.js";

try {
  console.log("Testing Gemini API...");

  const response = await gemini.models.generateContent({
    model: "gemini-3.5-flash-lite",
    contents: "Explain RAG in two simple sentences.",
  });

  console.log("\nGemini response:");
  console.log(response.text);

  console.log("\nGemini API test successful!");

} catch (error) {
  console.error("\nGemini API test failed:");
  console.error(error.message);
}

