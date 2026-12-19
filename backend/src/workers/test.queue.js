import documentQueue from "../config/document.queue.js";

const job = await documentQueue.add("test-job", {
  message: "Hello from DocuMind AI",
});

console.log("Job added:", job.id);

await documentQueue.close();
process.exit(0);