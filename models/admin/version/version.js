module.exports = (sequelize, DataTypes) => {
  const version = sequelize.define("version", {
    id: {
      type: DataTypes.UUID,
      allowNull: false,
      primaryKey: true,
      defaultValue: DataTypes.UUIDV4,
    },
    versions: {
      type: DataTypes.JSON,
      allowNull: false,
    },

    buildNumber: {
      type: DataTypes.STRING,
      allowNull: true,
    },
  });

  return version;
};
