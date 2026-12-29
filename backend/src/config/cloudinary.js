import { v2 as cloudinary } from 'cloudinary';
import { getRequiredCloudinaryConfig } from './env.js';

let configured = false;

export function getCloudinaryClient() {
  const config = getRequiredCloudinaryConfig();

  if (!configured) {
    cloudinary.config({
      cloud_name: config.cloudName,
      api_key: config.apiKey,
      api_secret: config.apiSecret,
      secure: true,
    });
    configured = true;
  }

  return { cloudinary, config };
}
