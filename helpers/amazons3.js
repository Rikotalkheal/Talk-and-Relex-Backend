const {
  S3Client,
  PutObjectCommand,
  DeleteObjectCommand,
} = require("@aws-sdk/client-s3");
const path = require("path");
require("dotenv").config({
  path: path.join(__dirname, "../connections/config.env"),
});

// DigitalOcean Spaces configuration
const SPACES_NAME = process.env.DO_SPACES_NAME; // Your Space name
const SPACES_REGION = process.env.DO_SPACES_REGION; // e.g., nyc3, sgp1, ams3
const DO_SPACES_KEY = process.env.DO_SPACES_KEY || "";
const DO_SPACES_SECRET = process.env.DO_SPACES_SECRET || "";
const DO_SPACES_ENDPOINT = `https://${SPACES_REGION}.digitaloceanspaces.com`;
const DO_CDN_ENDPOINT = process.env.DO_CDN_ENDPOINT || null; // Optional CDN endpoint

// Validate configuration
if (!SPACES_NAME || !SPACES_REGION || !DO_SPACES_KEY || !DO_SPACES_SECRET) {
  console.error("❌ DigitalOcean Spaces configuration missing!");
  console.error(
    "Required: DO_SPACES_NAME, DO_SPACES_REGION, DO_SPACES_KEY, DO_SPACES_SECRET"
  );
  console.error("Current values:", {
    SPACES_NAME,
    SPACES_REGION,
    DO_SPACES_KEY: DO_SPACES_KEY ? "***" + DO_SPACES_KEY.slice(-4) : "MISSING",
    DO_SPACES_SECRET: DO_SPACES_SECRET
      ? "***" + DO_SPACES_SECRET.slice(-4)
      : "MISSING",
  });
}

// Initialize S3-compatible client for DigitalOcean Spaces
const spacesClient = new S3Client({
  endpoint: DO_SPACES_ENDPOINT,
  region: SPACES_REGION,
  credentials: {
    accessKeyId: DO_SPACES_KEY,
    secretAccessKey: DO_SPACES_SECRET,
  },
  forcePathStyle: false, // DigitalOcean Spaces uses virtual-hosted-style
});

/**
 * Upload file to DigitalOcean Spaces
 * @param {Object} file - File object with buffer and originalname
 * @param {String} folder - Folder path in the space
 * @param {String} link - Optional custom key/path
 * @returns {String} Public URL of the uploaded file
 */
const uploadToS3 = async (file, folder, link) => {
  try {
    if (!file || !file.buffer) throw new Error("Invalid file data.");

    // Validate configuration before upload
    if (!SPACES_NAME || !SPACES_REGION || !DO_SPACES_KEY || !DO_SPACES_SECRET) {
      throw new Error(
        "DigitalOcean Spaces configuration incomplete. Please check your config.env file."
      );
    }

    const key =
      link !== undefined
        ? link
        : `${folder}/${Date.now()}-${file.originalname}`;

    const uploadParams = {
      Bucket: SPACES_NAME,
      Key: key,
      Body: file.buffer,
      ContentType: file.mimetype,
      ACL: "public-read", // Make file publicly accessible
    };

    console.log("Uploading to DigitalOcean Spaces:", {
      bucket: SPACES_NAME,
      region: SPACES_REGION,
      endpoint: DO_SPACES_ENDPOINT,
      key: key,
      accessKeyPrefix: DO_SPACES_KEY.substring(0, 10) + "...",
    });

    await spacesClient.send(new PutObjectCommand(uploadParams));

    // Return CDN URL if available, otherwise use Spaces URL
    if (DO_CDN_ENDPOINT) {
      return `${DO_CDN_ENDPOINT}/${key}`;
    }
    return `https://${SPACES_NAME}.${SPACES_REGION}.digitaloceanspaces.com/${key}`;
  } catch (error) {
    console.error("Error uploading to DigitalOcean Spaces:", error);
    throw error;
  }
};

/**
 * Delete file from DigitalOcean Spaces
 * @param {String} key - Full URL or key of the file to delete
 * @returns {String} URL of the deleted file
 */
const deleteS3File = async (key) => {
  try {
    if (!key) throw new Error("Invalid file key provided.");

    // Extract key from URL if full URL is provided
    let fileKey = key;

    // Handle different URL formats
    if (key.includes("digitaloceanspaces.com/")) {
      fileKey = key.split("digitaloceanspaces.com/")[1];
    } else if (key.includes(DO_CDN_ENDPOINT)) {
      fileKey = key.replace(`${DO_CDN_ENDPOINT}/`, "");
    } else if (key.startsWith("http")) {
      // Extract key from any other URL format
      const urlParts = key.split("/");
      const keyIndex = urlParts.findIndex((part) => part.includes("."));
      if (keyIndex !== -1) {
        fileKey = urlParts.slice(keyIndex).join("/");
      }
    }

    console.log("Deleting file with key:", fileKey);

    const deleteParams = {
      Bucket: SPACES_NAME,
      Key: fileKey,
    };

    const response = await spacesClient.send(
      new DeleteObjectCommand(deleteParams)
    );
    console.log("Delete Response:", response);

    const deletedFileUrl = `https://${SPACES_NAME}.${SPACES_REGION}.digitaloceanspaces.com/${fileKey}`;
    console.log(`Deleted file: ${deletedFileUrl}`);

    return deletedFileUrl;
  } catch (error) {
    console.error("Error deleting from DigitalOcean Spaces:", error);
    throw error;
  }
};

module.exports = { uploadToS3, deleteS3File };
