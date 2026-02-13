// models/chat.js
module.exports = (sequelize, DataTypes) => {
  const Chat = sequelize.define("chat", {
    id: {
      type: DataTypes.UUID,
      allowNull: false,
      primaryKey: true,
      defaultValue: DataTypes.UUIDV4,
    },
    user_id: {
      type: DataTypes.UUID,
      allowNull: false,
      primaryKey: true,
      defaultValue: DataTypes.UUIDV4,
    },
    listener_id: {
      type: DataTypes.UUID,
      allowNull: false,
      primaryKey: true,
      defaultValue: DataTypes.UUIDV4,
    },
    session_id: {
      type: DataTypes.UUID,
      allowNull: false,
      primaryKey: true,
      defaultValue: DataTypes.UUIDV4,
    },
    message: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    message_type: {
      type: DataTypes.STRING,
      allowNull: false,
      defaultValue: "text",
    },
    sent_by: {
      type: DataTypes.STRING, // expected values: 'user' | 'listener'
      allowNull: true,
    },
    is_delivered: {
      type: DataTypes.BOOLEAN,
      defaultValue: false,
    },
    delivered_at: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    is_read: {
      type: DataTypes.BOOLEAN,
      defaultValue: false,
    },
    read_at: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    is_deleted: {
      type: DataTypes.BOOLEAN,
      defaultValue: false,
    },
    deleted_by: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    status: {
      type: DataTypes.STRING,
      defaultValue: "active",
    },
    reactions: {
      type: DataTypes.JSON,
      allowNull: true,
      defaultValue: [],
    },
  });

  return Chat;
};
