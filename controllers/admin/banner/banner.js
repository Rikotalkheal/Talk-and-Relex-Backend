const Database = require("../../../connections/connection");
const {uploadToS3} = require("../../../helpers/amazons3");
const Banner = Database.banner; // Assuming you have a Banner model defined in your database connection

const banner = async (req, res) => {
  try {
    const file = req.files?.banner?.[0];

    if (!file) {
      return res.status(400).json({
        message: "Banner (image or video) is required",
      });
    }

    const timeoutPromise = new Promise((_, reject) =>
      setTimeout(() => reject(new Error("Upload timed out")), 10000)
    );

    const uploadUrl = await Promise.race([
      uploadToS3(file, "banners"),
      timeoutPromise,
    ]);
    const { name } = req.body;
    const newBanner = await Banner.create({
      banner: uploadUrl,
      name: name,
      is_active: false,
    });

    return res.status(201).json({
      message: "Banner created successfully",
      banner: newBanner,
    });
  } catch (error) {
    console.error("Error storing banner:", error);
    return res.status(500).json({
      message: "Error storing banner",
      error: error.message,
    });
  }
};
const bannersList = async (req, res) => {
  try {
    const banners = await Banner.findAll({
      order: [['createdAt', 'ASC']], // ascending by createdAt
    });

    res.status(200).send({
      message: "banners list",
      banners,
    });
  } catch (error) {
    console.error("Error fetching banner:", error);
    return res.status(500).json({
      message: "Error fetching banner",
      error: error.message,
    });
  }
};

const toggleBannerStatus = async (req, res) => {
    try {
      // Get the banner ID from the request params
      const { bannerId } = req.params;
  
      // Find the banner by ID
      const banner = await Banner.findOne({ where: { id: bannerId } });
  
      // If no banner found, return a 404 error
      if (!banner) {
        return res.status(404).json({ message: "Banner not found" });
      }
  
      // Toggle the is_active field
      banner.is_active = !banner.is_active;
  
      // Save the updated banner status
      await banner.save();
  
      // Return a successful response with the updated status
      return res.status(200).json({
        message: `Banner has been ${banner.is_active ? "activated" : "deactivated"}`,
        banner,
      });
    } catch (error) {
      console.error("Error toggling banner status:", error);
      return res.status(500).json({
        message: "Error toggling banner status",
        error: error.message,
      });
    }
  };
module.exports = { banner, bannersList,toggleBannerStatus  };
