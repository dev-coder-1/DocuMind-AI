
const JINA_OCR_URL = "https://r.jina.ai/";

export const extractPageWithOCR = async (pageBuffer, pageNumber) => {
  if (!process.env.JINA_API_KEY) {
    throw new Error("JINA_API_KEY is missing");
  }

  const response = await fetch(JINA_OCR_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.JINA_API_KEY}`,
      "Content-Type": "application/json",
      Accept: "application/json",
      "X-Respond-With": "jina-ocr-v1",
    },
    body: JSON.stringify({
      file: pageBuffer.toString("base64"),
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();

    throw new Error(
      `Jina OCR failed for page ${pageNumber}: ${response.status} ${errorText}`
    );
  }

  const result = await response.json();

  const text = result.data?.content?.trim();

  if (!text) {
    throw new Error(`No text extracted from page ${pageNumber}`);
  }

  console.log(`OCR completed for page ${pageNumber}`);

  return {
    pageNumber,
    text,
  };
};
