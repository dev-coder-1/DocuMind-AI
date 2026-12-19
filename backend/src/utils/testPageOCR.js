
import "dotenv/config";

import { splitPdfIntoPages } from "./splitPdf.js";
import { extractPageWithOCR } from "../services/page-ocr.service.js";

const filePath = "uploads/1797635968582-66837737.pdf";

const pages = await splitPdfIntoPages(filePath);

for (const page of pages) {
  const result = await extractPageWithOCR(
    page.buffer,
    page.pageNumber
  );

  console.log("\n========== PAGE RESULT ==========");
  console.log("Page number:", result.pageNumber);
  console.log("Extracted text:");
  console.log(result.text);
}

