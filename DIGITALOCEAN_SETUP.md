# DigitalOcean Spaces Setup Guide

This guide explains what you need from DigitalOcean to use Spaces for file storage.

## What You Need from DigitalOcean

### 1. Create a DigitalOcean Spaces Bucket

1. Log in to your DigitalOcean account
2. Go to **Spaces** in the left sidebar
3. Click **Create a Space**
4. Configure your Space:
   - **Name**: Choose a unique name (e.g., `rikotalk`)
   - **Region**: Choose the closest region to your users (e.g., `nyc3`, `sgp1`, `ams3`, `fra1`)
   - **File Listing**: Choose "Public" or "Restricted" (we'll use public-read ACL)
   - Click **Create a Space**

### 2. Generate Access Keys

1. Go to **API** in the left sidebar
2. Click **Generate New Token**
3. Select **Spaces Keys** tab
4. Click **Generate New Key**
5. Give it a name (e.g., "RikoTalk Spaces Access")
6. **IMPORTANT**: Copy both:
   - **Access Key** (starts with something like `DO...`)
   - **Secret Key** (long random string)
   - ⚠️ **You can only see the secret key once!** Save it immediately.

### 3. (Optional) Set Up CDN Endpoint

1. In your Space settings, go to **Settings** tab
2. Scroll to **CDN (Content Delivery Network)**
3. Click **Enable CDN**
4. Choose a CDN endpoint name (e.g., `rikotalk-cdn`)
5. Copy the CDN endpoint URL (e.g., `https://rikotalk-cdn.nyc3.cdn.digitaloceanspaces.com`)

## Environment Variables

Add these to your `connections/config.env` file:

```env
# DigitalOcean Spaces Configuration
DO_SPACES_NAME=rikotalk                    # Your Space name
DO_SPACES_REGION=nyc3                      # Your Space region (nyc3, sgp1, ams3, etc.)
DO_SPACES_KEY=your_access_key_here         # Your Spaces Access Key
DO_SPACES_SECRET=your_secret_key_here      # Your Spaces Secret Key
DO_CDN_ENDPOINT=https://rikotalk-cdn.nyc3.cdn.digitaloceanspaces.com  # Optional: CDN endpoint
```

## Available Regions

- `nyc3` - New York
- `sgp1` - Singapore
- `ams3` - Amsterdam
- `fra1` - Frankfurt
- `sfo3` - San Francisco
- `syd1` - Sydney
- `blr1` - Bangalore

Choose the region closest to your primary user base.

## File Permissions

The code automatically sets files to `public-read` ACL, making them publicly accessible via URL. If you need private files, you'll need to modify the `uploadToS3` function in `helpers/amazons3.js`.

## Testing

After setting up, test the upload by:

1. Starting your server
2. Uploading a story through your API
3. Checking the returned URL - it should point to your DigitalOcean Space

## Migration from AWS S3

If you have existing files in AWS S3, you'll need to:

1. Download files from S3
2. Upload them to DigitalOcean Spaces (or use a migration tool)
3. Update database URLs if the URL format changed

## Cost Comparison

DigitalOcean Spaces pricing:

- **Storage**: $5/month for 250 GB
- **Bandwidth**: $0.01/GB (first 1 TB free)
- **Operations**: Free

Generally more cost-effective than AWS S3 for smaller to medium applications.
