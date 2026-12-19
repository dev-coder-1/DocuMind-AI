
import { Queue } from "bullmq";
import redis from "./redis.js";

const documentQueue = new Queue("document-processing", {
  connection: redis,
});

export default documentQueue;
