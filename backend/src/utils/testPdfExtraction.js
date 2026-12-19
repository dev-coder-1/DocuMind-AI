
import "dotenv/config";
import fs from "fs/promises";
import { PDFParse } from "pdf-parse";

const filePath = "uploads/1797635968582-66837737.pdf";

const buffer = await fs.readFile(filePath);
const parser = new PDFParse({ data: buffer });

try {
  const result = await parser.getText();

  console.log("Total pages:", result.total);
  console.log("Result keys:", Object.keys(result));

  console.log("\nFirst page data:");
  console.dir(result.pages?.[0], { depth: 3 });

} catch (error) {
  console.error("Extraction error:", error);
} finally {
  await parser.destroy();
}
