module.exports = (sequelize, DataTypes) => {
  const MutedUser = sequelize.define("mutedUser", {
    id: {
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
    userId: {
      // match `users.id` definition (STRING(30)) to avoid FK type mismatch
      type: DataTypes.STRING(30),
      allowNull: false,
      primaryKey: true,
    },
  });

  return MutedUser;
};
