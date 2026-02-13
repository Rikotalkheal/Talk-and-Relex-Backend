module.exports = (sequelize, DataTypes) => {
  const Story = sequelize.define("story", {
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
    is_approved: {
      type: DataTypes.BOOLEAN,
    },
    is_archived: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    },
    story: {
      type: DataTypes.STRING,
      allowNULL: false,
    },
    approved_time: {
      type: DataTypes.DATE,
      allowNULL: false,
    },
    viewCount: {
      type: DataTypes.INTEGER,
      defaultValue: 0,
    },
    likeCount: {
      type: DataTypes.INTEGER,
      defaultValue: 0,
    },
  });

  return Story;
};
