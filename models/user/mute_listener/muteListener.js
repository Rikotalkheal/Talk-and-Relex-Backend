module.exports = (sequelize, DataTypes) => {
  const MutedListener = sequelize.define("mutedListener", {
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

  return MutedListener;
};
