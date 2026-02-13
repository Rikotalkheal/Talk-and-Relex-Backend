// src/models/Log.js
const { DataTypes } = require("sequelize");
const { sequelize } = require("../connections/connection");

const Log = sequelize.define(
  "Log",
  {
    type: {
      type: DataTypes.ENUM("error", "request", "info"),
      allowNull: false,
    },
    message: { type: DataTypes.TEXT },
    stack: { type: DataTypes.TEXT },
    method: { type: DataTypes.STRING },
    url: { type: DataTypes.STRING },
    headers: { type: DataTypes.JSON },
    body: { type: DataTypes.JSON },
    query_params: { type: DataTypes.JSON },
    ip_address: { type: DataTypes.STRING(45) },
  },
  {
    tableName: "logs",
    timestamps: true,
    createdAt: "created_at",
    updatedAt: false,
  }
);

module.exports = Log;
