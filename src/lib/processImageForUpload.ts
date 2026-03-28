import imageCompression from "browser-image-compression";

const DEFAULT_MAX_SIZE_PX = 400;
const DEFAULT_QUALITY = 0.7;

export type ProcessImageOptions = {
    maxWidthOrHeight?: number;
    initialQuality?: number;
    fileType?: "image/jpeg" | "image/png";
    useWebWorker?: boolean;
};

/**
 * Compress and resize an image for fast upload (e.g. 5MB → ~50KB).
 * Use for student photos, staff photos, school logos, etc.
 */
export async function processImageForUpload(
    file: File,
    options: ProcessImageOptions = {}
): Promise<File> {
    const {
        maxWidthOrHeight = DEFAULT_MAX_SIZE_PX,
        initialQuality = DEFAULT_QUALITY,
        fileType = "image/jpeg",
        useWebWorker = true,
    } = options;

    return imageCompression(file, {
        maxWidthOrHeight,
        initialQuality,
        fileType,
        useWebWorker,
    });
}
