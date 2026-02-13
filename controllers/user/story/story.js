const Database = require("../../../connections/connection");
const { Op } = require("sequelize");

const Story = Database.story;
const ListenerProfile = Database.listenerProfile;
const Views = Database.views;

const getStoriesList = async (req, res) => {
  try {
    const userId = req.user.id;
    const page = parseInt(req.query.page) || 1;
    const pageSize = parseInt(req.query.pageSize) || 10;
    const listenerId = req.query.listenerId || null;
    const offset = (page - 1) * pageSize;

    const whereClause = {
      is_approved: true,
      is_archived: false,
    };

    // Filter by listenerId if provided
    if (listenerId) {
      whereClause.listenerId = listenerId;
    }

    const { rows: stories, count: total } = await Story.findAndCountAll({
      where: whereClause,
      include: [
        {
          model: ListenerProfile,
          as: "listenerStoryData",
          required: false,
          attributes: ["listenerId", "display_name", "display_image", "image"],
        },
      ],
      order: [["createdAt", "DESC"]],
      limit: pageSize,
      offset,
      distinct: true,
    });

    // Get all story IDs to check views
    const storyIds = stories.map((story) => story.id);

    // Check which stories the user has viewed
    const viewedStories = await Views.findAll({
      where: {
        storyId: { [Op.in]: storyIds },
        userId: userId,
      },
      attributes: ["storyId"],
    });

    // Create a Set of viewed story IDs for quick lookup
    const viewedStoryIds = new Set(viewedStories.map((view) => view.storyId));

    // Group stories by listener
    const listenerMap = {};

    stories.forEach((story) => {
      const storyData = story.toJSON();
      const listenerData = storyData.listenerStoryData || {};
      const listenerId = listenerData.listenerId || storyData.listenerId;

      if (!listenerId) return; // Skip if no listener data

      // Initialize listener entry if not exists
      if (!listenerMap[listenerId]) {
        listenerMap[listenerId] = {
          listenerId: listenerId,
          display_name: listenerData.display_name || null,
          display_image:
            listenerData.display_image || listenerData.image || null,
          stories: [],
        };
      }

      // Add story to listener's stories array with isSeen field
      listenerMap[listenerId].stories.push({
        id: storyData.id,
        story: storyData.story,
        is_approved: storyData.is_approved,
        approved_time: storyData.approved_time,
        createdAt: storyData.createdAt,
        updatedAt: storyData.updatedAt,
        isSeen: viewedStoryIds.has(storyData.id),
      });
    });

    // Convert map to array
    const groupedStories = Object.values(listenerMap);

    return res.status(200).json({
      message: "Stories fetched successfully",
      listeners: groupedStories,
      pagination: {
        total,
        page,
        pageSize,
        totalPages: Math.ceil(total / pageSize),
      },
    });
  } catch (error) {
    console.error("Error fetching stories:", error);
    return res.status(500).json({
      message: "Error fetching stories",
      error: error.message,
    });
  }
};

const addStoryView = async (req, res) => {
  try {
    const { storyId, userId } = req.body;

    if (!storyId || !userId) {
      return res.status(400).json({
        message: "storyId and userId are required",
      });
    }

    // Get the story to find listenerId
    const story = await Story.findOne({ where: { id: storyId } });
    if (!story) {
      return res.status(404).json({
        message: "Story not found",
      });
    }

    const listenerId = story.listenerId;

    // Check if view already exists
    const existingView = await Views.findOne({
      where: {
        storyId: storyId,
        listenerId: listenerId,
        userId: userId,
      },
    });

    if (existingView) {
      return res.status(200).json({
        message: "View updated successfully",
        view: existingView,
      });
    }

    // Create new view with like status
    const view = await Views.create({
      storyId,
      listenerId,
      userId,
    });

    // Increment viewCount for the story
    await Story.increment("viewCount", { where: { id: storyId } });

    return res.status(200).json({
      message: "View recorded successfully",
      view,
    });
  } catch (error) {
    console.error("Error recording story view:", error);
    return res.status(500).json({
      message: "Error recording story view",
      error: error.message,
    });
  }
};

const toggleStoryLike = async (req, res) => {
  try {
    const { storyId, userId } = req.body;

    if (!storyId || !userId) {
      return res.status(400).json({
        message: "storyId and userId are required",
      });
    }

    // Get the story to find listenerId
    const story = await Story.findOne({ where: { id: storyId } });
    if (!story) {
      return res.status(404).json({
        message: "Story not found",
      });
    }

    const listenerId = story.listenerId;

    // Check if view exists
    const existingView = await Views.findOne({
      where: {
        storyId: storyId,
        listenerId: listenerId,
        userId: userId,
      },
    });

    if (!existingView) {
      return res.status(404).json({
        message: "Story must be viewed first before liking",
      });
    }

    // Toggle like status
    const previousLikeStatus = existingView.is_liked;
    existingView.is_liked = !existingView.is_liked;
    await existingView.save();

    // Update likeCount in story table
    if (previousLikeStatus) {
      // User unliked - decrement likeCount
      await Story.decrement("likeCount", { where: { id: storyId } });
    } else {
      // User liked - increment likeCount
      await Story.increment("likeCount", { where: { id: storyId } });
    }

    return res.status(200).json({
      message: "Like status updated successfully",
      view: existingView,
    });
  } catch (error) {
    console.error("Error toggling story like:", error);
    return res.status(500).json({
      message: "Error toggling story like",
      error: error.message,
    });
  }
};

module.exports = {
  getStoriesList,
  addStoryView,
  toggleStoryLike,
};
