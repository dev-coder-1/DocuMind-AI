
import "dotenv/config";
import fs from "fs/promises";

const FILE_PATH = "uploads/1797635968582-66837737.pdf";

const testJinaOCR = async () => {
  try {
    console.log("Starting Jina OCR test...");

    if (!process.env.JINA_API_KEY) {
      throw new Error("JINA_API_KEY is missing from .env");
    }

    const pdfBuffer = await fs.readFile(FILE_PATH);

    console.log("PDF size:", pdfBuffer.length, "bytes");

    const response = await fetch("https://r.jina.ai/", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.JINA_API_KEY}`,
        "Content-Type": "application/json",
        Accept: "application/json",
        "X-Respond-With": "jina-ocr-v1",
      },
      body: JSON.stringify({
        file: pdfBuffer.toString("base64"),
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(
        `Jina OCR failed (${response.status}): ${errorText}`
      );
    }

    const result = await response.json();

    console.log("\n========== RESPONSE STRUCTURE ==========");

    console.log("Top-level keys:", Object.keys(result));

    console.log("\n========== COMPLETE DATA OBJECT ==========");

    console.log(JSON.stringify(result.data, null, 2));

    console.log("\n========== PAGE INFORMATION ==========");

    console.log("Number of pages:", result.data?.numPages);

    console.log(
      "Content type:",
      typeof result.data?.content
    );

    console.log(
      "Text type:",
      typeof result.data?.text
    );

    console.log(
      "Content is array:",
      Array.isArray(result.data?.content)
    );

    console.log(
      "Text is array:",
      Array.isArray(result.data?.text)
    );

    console.log("\n========== EXTRACTED CONTENT ==========");

    const extractedText = result.data?.content;

    if (typeof extractedText !== "string" || !extractedText.trim()) {
      throw new Error("Jina OCR returned empty or unexpected content");
    }

    console.log(extractedText);

    console.log("\nCharacter count:", extractedText.length);

    console.log("\n========== TEST RESULT ==========");
    console.log("Jina OCR completed successfully.");

  } catch (error) {
    console.error("\nJina OCR test failed:");
    console.error(error.message);
  }
};

await testJinaOCR();
