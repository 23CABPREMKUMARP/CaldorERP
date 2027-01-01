import { S3Client, PutObjectCommand, GetObjectCommand } from "@aws-sdk/client-s3";

export interface B2UploadResult {
  stored: boolean;
  key: string | null;
  url: string | null;
  provider: "backblaze_b2" | "unconfigured";
}

function getB2Endpoint(): string {
  const explicit = process.env.B2_ENDPOINT?.trim();
  if (explicit) return explicit;
  const region = process.env.B2_REGION?.trim() || "us-west-004";
  return `https://s3.${region}.backblazeb2.com`;
}

function getB2Client() {
  const keyId = process.env.B2_KEY_ID?.trim();
  const appKey = process.env.B2_APPLICATION_KEY?.trim();
  const region = process.env.B2_REGION?.trim() || "us-west-004";

  if (!keyId || !appKey) {
    return null;
  }

  return new S3Client({
    region,
    endpoint: getB2Endpoint(),
    forcePathStyle: true,
    credentials: {
      accessKeyId: keyId,
      secretAccessKey: appKey,
    },
  });
}

export function isB2Configured(): boolean {
  return Boolean(
    process.env.B2_KEY_ID?.trim() &&
      process.env.B2_APPLICATION_KEY?.trim() &&
      process.env.B2_BUCKET_NAME?.trim()
  );
}

export async function uploadToB2(params: {
  key: string;
  body: Buffer | Uint8Array;
  contentType: string;
}): Promise<B2UploadResult> {
  const client = getB2Client();
  const bucket = process.env.B2_BUCKET_NAME?.trim();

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

  const publicBase = process.env.B2_PUBLIC_URL?.trim()?.replace(/\/$/, "");
  return {
    stored: true,
    key: params.key,
    url: publicBase ? `${publicBase}/${params.key}` : null,
    provider: "backblaze_b2",
  };
}

export async function getFromB2(key: string): Promise<Buffer | null> {
  const client = getB2Client();
  const bucket = process.env.B2_BUCKET_NAME?.trim();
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
