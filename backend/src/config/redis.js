
import IORedis from "ioredis";

const redisUrl =
  process.env.REDIS_URL || "redis://127.0.0.1:6379";

const isProductionRedis = redisUrl.startsWith("rediss://");

const redis = new IORedis(redisUrl, {
  maxRetriesPerRequest: null,
  ...(isProductionRedis && {
    tls: {
      rejectUnauthorized: true,
    },
  }),
  retryStrategy(times) {
    return Math.min(times * 500, 5000);
  },
});

redis.on("connect", () => {
  console.log("Redis connected");
});

redis.on("ready", () => {
  console.log("Redis is ready");
});

redis.on("error", (error) => {
  console.error("Redis connection error:", error.message);
});

export default redis;
