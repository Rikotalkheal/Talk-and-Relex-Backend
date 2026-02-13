// services/socketClient.js
require("dotenv").config({ path: "./connections/config.env" });
const { Emitter } = require("@socket.io/redis-emitter");
const { createClient } = require("redis");

const redisUrl = process.env.REDIS_URL;
console.log("🔌 Connecting Redis emitter to:", redisUrl);

const redisClient = createClient({ url: redisUrl });
redisClient.on("connect", () =>
  console.log("✅ Redis connected for socket emitter")
);
redisClient.on("error", (err) => console.error("❌ Redis emitter error:", err));

// Connect asynchronously — not top-level await
(async () => {
  try {
    await redisClient.connect();
    console.log("📡 Redis client ready for emitter");
  } catch (err) {
    console.error("Redis connection failed:", err);
  }
})();

// Create emitter instance
const emitter = new Emitter(redisClient);

module.exports = {
  emitToRoom(room, event, payload) {
    try {
      emitter.to(room).emit(event, payload);
      console.log(`📨 Emitted [${event}] to room [${room}]`);
    } catch (err) {
      console.error("emitToRoom error:", err);
    }
  },
};
