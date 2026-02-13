module.exports = (sequelize, DataTypes) => {
  const Inbox = sequelize.define("inbox", {
    id: {
      type: DataTypes.UUID,
      primaryKey: true,
      defaultValue: DataTypes.UUIDV4,
    },
    owner_id: {
      type: DataTypes.STRING(30),
      allowNull: false,
    }, // the inbox belongs to this user (matches User.id type)
    peer_id: {
      type: DataTypes.STRING(30),
      allowNull: false,
    }, // other person in the conversation (matches User.id type)
    last_message: {
      type: DataTypes.TEXT,
    },
    last_message_type: {
      type: DataTypes.STRING,
    }, // text, audio, image, video
    last_message_at: {
      type: DataTypes.DATE,
    },
    last_sender_id: {
      type: DataTypes.STRING(30),
    }, // matches User.id type
    unread_count: {
      type: DataTypes.INTEGER,
      defaultValue: 0,
    },
    recent_session_id: {
      type: DataTypes.UUID,
    },
    is_pinned: {
      type: DataTypes.BOOLEAN,
      defaultValue: false,
    },
    is_muted: {
      type: DataTypes.BOOLEAN,
      defaultValue: false,
    },
    is_archived: {
      type: DataTypes.BOOLEAN,
      defaultValue: false,
    },
    is_deleted: {
      type: DataTypes.BOOLEAN,
      defaultValue: false,
    },
  });

  return Inbox;
};
