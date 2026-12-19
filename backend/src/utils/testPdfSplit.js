
import { splitPdfIntoPages } from "./splitPdf.js";

const filePath = "uploads/1797635968582-66837737.pdf";

const pages = await splitPdfIntoPages(filePath);

console.log("Total pages:", pages.length);

for (const page of pages) {
  console.log({
    pageNumber: page.pageNumber,
    bufferSize: page.buffer.length,
  });
}
