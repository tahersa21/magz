import { Router } from "express";
import { v4 as uuidv4 } from "uuid";
import path from "path";
import fs from "fs";
import { openai } from "@workspace/integrations-openai-ai-server";
import {
  TranscribeVideoBody,
  GetTranscriptionStatusParams,
} from "@workspace/api-zod";

const router = Router();

interface JobResult {
  text: string;
  jobId: string;
  wordCount: number;
  charCount: number;
}

interface JobStatus {
  jobId: string;
  status: "downloading" | "extracting" | "transcribing" | "done" | "error";
  message: string;
  progress: number;
  result?: JobResult;
  error?: string;
}

const jobs = new Map<string, JobStatus>();

function isMegaUrl(url: string): boolean {
  return /^https?:\/\/(www\.)?mega\.nz\//i.test(url);
}

// mega.nz/folder/ID#KEY/file/FILE_ID — a specific file inside a shared folder (supported)
function isMegaFolderFileUrl(url: string): boolean {
  return /^https?:\/\/(www\.)?mega\.nz\/folder\/[^#]+#[^/]+\/file\//i.test(url);
}

// mega.nz/folder/... without /file/ — a folder or subfolder link (not supported)
function isMegaFolderOnlyUrl(url: string): boolean {
  if (isMegaFolderFileUrl(url)) return false;
  return /^https?:\/\/(www\.)?mega\.nz\/folder\//i.test(url) ||
    /^https?:\/\/(www\.)?mega\.nz\/#F!/i.test(url);
}

// megajs child nodes have downloadId = [rootHandle, nodeHandle]; nodeId is only set on root
function getNodeHandle(node: any): string | undefined {
  if (Array.isArray(node.downloadId)) return node.downloadId[1] as string;
  return node.nodeId ?? node.downloadId;
}

function findNodeByHandle(nodes: any[], handle: string): any {
  for (const node of nodes) {
    if (getNodeHandle(node) === handle) return node;
    if (node.children) {
      const found = findNodeByHandle(node.children, handle);
      if (found) return found;
    }
  }
  return null;
}

async function downloadMegaFile(
  url: string,
  destPath: string,
  onProgress?: (pct: number) => void
): Promise<void> {
  const { File } = await import("megajs");

  let fileNode: any;

  if (/\/folder\/[^#]+#[^/]+\/file\//i.test(url)) {
    // Folder-file URL: load root folder explicitly and navigate to file node
    const rootMatch = url.match(/^(https?:\/\/(?:www\.)?mega\.nz\/folder\/[^#]+#[^/]+)/i);
    const fileIdMatch = url.match(/\/file\/([A-Za-z0-9_-]+)/i);

    if (!rootMatch || !fileIdMatch) {
      throw new Error("Could not parse folder-file URL");
    }

    const rootFolder = File.fromURL(rootMatch[1]) as any;
    await rootFolder.loadAttributes();

    fileNode = findNodeByHandle(rootFolder.children ?? [], fileIdMatch[1]);

    if (!fileNode) {
      throw new Error(
        "File not found in the folder. The file may have been removed or the link may be stale."
      );
    }
  } else {
    fileNode = File.fromURL(url);
    await (fileNode as any).loadAttributes();
  }

  const fileSize = (fileNode as any).size as number | undefined;

  return new Promise((resolve, reject) => {
    const stream = fileNode.download({});
    const writeStream = fs.createWriteStream(destPath);

    let downloaded = 0;

    stream.on("data", (chunk: Buffer) => {
      downloaded += chunk.length;
      if (fileSize && onProgress) {
        onProgress(Math.floor((downloaded / fileSize) * 100));
      }
    });

    stream.on("error", reject);
    writeStream.on("error", reject);
    writeStream.on("finish", resolve);
    stream.pipe(writeStream);
  });
}

async function extractAudio(
  videoPath: string,
  audioPath: string,
  onProgress?: (pct: number) => void
): Promise<void> {
  const ffmpegInstaller = await import("@ffmpeg-installer/ffmpeg");
  const ffmpeg = (await import("fluent-ffmpeg")).default;
  ffmpeg.setFfmpegPath(ffmpegInstaller.path);

  return new Promise((resolve, reject) => {
    ffmpeg(videoPath)
      .noVideo()
      .audioCodec("libmp3lame")
      .audioBitrate(128)
      .output(audioPath)
      .on("progress", (info: any) => {
        if (info.percent && onProgress) {
          onProgress(Math.min(Math.floor(info.percent), 99));
        }
      })
      .on("end", () => resolve())
      .on("error", (err: Error) => reject(err))
      .run();
  });
}

async function processTranscription(
  jobId: string,
  url: string
): Promise<void> {
  const tmpDir = path.join("/tmp", `mega-${jobId}`);
  const videoPath = path.join(tmpDir, "video.mp4");
  const audioPath = path.join(tmpDir, "audio.mp3");

  try {
    fs.mkdirSync(tmpDir, { recursive: true });

    jobs.set(jobId, {
      jobId,
      status: "downloading",
      message: "Downloading video from mega.nz...",
      progress: 0,
    });

    await downloadMegaFile(url, videoPath, (pct) => {
      const job = jobs.get(jobId);
      if (job && job.status === "downloading") {
        job.progress = Math.floor(pct * 0.4);
        job.message = `Downloading video... ${pct}%`;
      }
    });

    const job = jobs.get(jobId);
    if (job) {
      job.status = "extracting";
      job.message = "Extracting audio track...";
      job.progress = 40;
    }

    await extractAudio(videoPath, audioPath, (pct) => {
      const j = jobs.get(jobId);
      if (j && j.status === "extracting") {
        j.progress = 40 + Math.floor(pct * 0.3);
        j.message = `Extracting audio... ${pct}%`;
      }
    });

    const job2 = jobs.get(jobId);
    if (job2) {
      job2.status = "transcribing";
      job2.message = "Transcribing audio with OpenAI Whisper...";
      job2.progress = 70;
    }

    const audioBuffer = fs.readFileSync(audioPath);
    const audioFile = new File([audioBuffer], "audio.mp3", {
      type: "audio/mpeg",
    });

    const transcription = await openai.audio.transcriptions.create({
      file: audioFile,
      model: "gpt-4o-mini-transcribe",
      response_format: "json",
    });

    const text = transcription.text;
    const words = text.trim().split(/\s+/).filter(Boolean);

    const result: JobResult = {
      text,
      jobId,
      wordCount: words.length,
      charCount: text.length,
    };

    jobs.set(jobId, {
      jobId,
      status: "done",
      message: "Transcription complete!",
      progress: 100,
      result,
    });
  } catch (err: unknown) {
    const detail = err instanceof Error ? err.message : "Unknown error occurred";
    console.error(`[transcribe] job ${jobId} failed:`, err);
    jobs.set(jobId, {
      jobId,
      status: "error",
      message: detail,
      progress: 0,
      error: detail,
    });
  } finally {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
    }
  }
}

router.post("/transcribe", async (req, res) => {
  const parsed = TranscribeVideoBody.safeParse(req.body);

  if (!parsed.success) {
    res.status(400).json({
      error: "INVALID_BODY",
      message: "Request body must include a valid 'url' string",
    });
    return;
  }

  const { url } = parsed.data;
  const trimmedUrl = url.trim();

  if (!isMegaUrl(trimmedUrl)) {
    res.status(400).json({
      error: "INVALID_URL",
      message:
        "Only mega.nz links are supported (e.g. https://mega.nz/file/...)",
    });
    return;
  }

  if (isMegaFolderOnlyUrl(trimmedUrl)) {
    res.status(400).json({
      error: "FOLDER_URL",
      message:
        "This is a folder link. To get the file link: open the folder in mega.nz → right-click the video → \"Get link\" → copy the link. It should contain \"/file/\" in it.",
    });
    return;
  }

  const jobId = uuidv4();

  jobs.set(jobId, {
    jobId,
    status: "downloading",
    message: "Starting download...",
    progress: 0,
  });

  processTranscription(jobId, trimmedUrl).catch(() => {});

  res.status(200).json({
    jobId,
    text: "",
    wordCount: 0,
    charCount: 0,
  });
});

router.get("/transcribe/status/:jobId", async (req, res) => {
  const parsed = GetTranscriptionStatusParams.safeParse(req.params);

  if (!parsed.success) {
    res.status(400).json({
      error: "INVALID_PARAMS",
      message: "Job ID is required",
    });
    return;
  }

  const { jobId } = parsed.data;
  const job = jobs.get(jobId);

  if (!job) {
    res.status(404).json({
      error: "NOT_FOUND",
      message: `No job found with ID: ${jobId}`,
    });
    return;
  }

  res.json(job);
});

export default router;
