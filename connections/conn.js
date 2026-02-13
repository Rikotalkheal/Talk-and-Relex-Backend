require("dotenv").config({ path: "./connections/config.env" });

module.exports = {
  HOST: process.env.DB_HOST,
  USER: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  DATABASE: process.env.DB_DATABASE,
  port: process.env.DB_PORT,
  dialect: "mysql",
  logging: false,
  pool: {
    max: 20,
    min: 5,
    acquire: 60000,
    idle: 10000,
  },
};
