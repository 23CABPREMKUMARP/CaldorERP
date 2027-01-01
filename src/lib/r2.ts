import { S3Client, PutObjectCommand, GetObjectCommand } from "@aws-sdk/client-s3";

export interface R2UploadResult {
  stored: boolean;
  key: string | null;
  url: string | null;
  provider: "cloudflare_r2" | "unconfigured";
}

function getR2Client() {
  const accountId = process.env.R2_ACCOUNT_ID?.trim();
  const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim();

  if (!accountId || !accessKeyId || !secretAccessKey) {
    return null;
  }

  return new S3Client({
    region: "auto",
    endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId,
      secretAccessKey,
    },
  });
}

export function isR2Configured(): boolean {
  return Boolean(
    process.env.R2_ACCOUNT_ID?.trim() &&
      process.env.R2_ACCESS_KEY_ID?.trim() &&
      process.env.R2_SECRET_ACCESS_KEY?.trim() &&
      process.env.R2_BUCKET_NAME?.trim()
  );
}

export async function uploadToR2(params: {
  key: string;
  body: Buffer | Uint8Array;
  contentType: string;
}): Promise<R2UploadResult> {
  const client = getR2Client();
  const bucket = process.env.R2_BUCKET_NAME?.trim();

  if (!client || !bucket) {
    return {
      stored: false,
      key: null,
      url: null,
      provider: "unconfigured",
    };
  }

  await client.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: params.key,
      Body: params.body,
      ContentType: params.contentType,
    })
  );

  const publicBase = process.env.R2_PUBLIC_URL?.trim()?.replace(/\/$/, "");
  return {
    stored: true,
    key: params.key,
    url: publicBase ? `${publicBase}/${params.key}` : null,
    provider: "cloudflare_r2",
  };
}

export async function getFromR2(key: string): Promise<Buffer | null> {
  const client = getR2Client();
  const bucket = process.env.R2_BUCKET_NAME?.trim();
  if (!client || !bucket) return null;

  const res = await client.send(
    new GetObjectCommand({
      Bucket: bucket,
      Key: key,
    })
  );

  if (!res.Body) return null;
  const bytes = await res.Body.transformToByteArray();
  return Buffer.from(bytes);
}
