
import { createHash } from "crypto";
import { createReadStream } from "fs";
import { access } from "fs/promises";

import prisma from "../config/prisma.js";

const calculateFileHash = async (filePath) => {
  const hash = createHash("sha256");

  for await (const chunk of createReadStream(filePath)) {
    hash.update(chunk);
  }

  return hash.digest("hex");
};

const main = async () => {
  const documents = await prisma.document.findMany({
    where: {
      fileHash: null,
    },
    orderBy: {
      createdAt: "asc",
    },
  });

  console.log(`Found ${documents.length} documents to inspect.`);

  let updated = 0;
  let skipped = 0;

  for (const document of documents) {
    try {
      await access(document.storagePath);

      const fileHash = await calculateFileHash(
        document.storagePath
      );

      // Preserve historical duplicate records without violating
      // the unique constraint. The oldest record owns the hash.
      const existing = await prisma.document.findFirst({
        where: {
          userId: document.userId,
          fileHash,
        },
      });

      if (existing) {
        console.log(
          `Duplicate historical file: ${document.name}`
        );

        skipped++;
        continue;
      }

      await prisma.document.update({
        where: {
          id: document.id,
        },
        data: {
          fileHash,
        },
      });

      updated++;

      console.log(`Hashed: ${document.name}`);
    } catch (error) {
      console.error(
        `Could not hash ${document.name}:`,
        error.message
      );

      skipped++;
    }
  }

  console.log("\nBackfill finished.");
  console.log("Updated:", updated);
  console.log("Skipped:", skipped);
};

main()
  .catch(console.error)
  .finally(async () => {
    await prisma.$disconnect();
  });
