module.exports = (sequelize, DataTypes) => {
  const OfflineNotification = sequelize.define(
    "offline_notification",
    {
      id: {
        type: DataTypes.UUID,
        allowNull: false,
        primaryKey: true,
        defaultValue: DataTypes.UUIDV4,
      },
      userId: {
        type: DataTypes.UUID,
        allowNull: false,
        primaryKey: true,
        defaultValue: DataTypes.UUIDV4,
      },
      listenerId: {
        type: DataTypes.UUID,
        allowNull: false,
        primaryKey: true,
        defaultValue: DataTypes.UUIDV4,
      },
      is_resent_user: {
        type: DataTypes.BOOLEAN,
        allowNULL: false,
      },
      type: {
        type: DataTypes.STRING,
        allowNull: true,
      },
      inviteByRole: {
        type: DataTypes.STRING,
        allowNull: true,
      },
    },
    {
      tableName: "offline_notification",
      timestamps: true,
      createdAt: "createdAt",
      updatedAt: "updatedAt",
    }
  );

  return OfflineNotification;
};
