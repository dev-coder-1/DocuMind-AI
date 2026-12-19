import IORedis from "ioredis";

const redis = new IORedis(
  process.env.REDIS_URL || "redis://127.0.0.1:6379",
  {
    maxRetriesPerRequest: null,
  }
);

redis.on("connect", () => {
  console.log("Redis connected");
});

redis.on("error", (error) => {
  console.error("Redis connection error:", error.message);
});
redis.ping()
  .then((response) => {
    console.log("Redis ping:", response);
  })
  .catch((error) => {
    console.error("Redis ping failed:", error.message);
  });
export default redis;