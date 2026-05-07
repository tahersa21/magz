import { Router } from "express";

const router = Router();

const MEDIA_EXTENSIONS = /\.(mp4|mkv|avi|mov|webm|mp3|wav|m4a|aac|ogg|flac|m4v|wmv|3gp|ts|vob)$/i;

function extractRootFolderUrl(url: string): string {
  const match = url.match(/^(https?:\/\/(?:www\.)?mega\.nz\/folder\/[^#]+#[^/]+)/i);
  return match?.[1] ?? url;
}

function extractSubfolderId(url: string): string | null {
  const folderSegments = [...url.matchAll(/\/folder\/([A-Za-z0-9_-]+)/g)];
  if (folderSegments.length < 2) return null;
  return folderSegments[folderSegments.length - 1][1] ?? null;
}

// megajs child nodes have downloadId = [rootHandle, nodeHandle]
// nodeId is only set on MutableFile (logged-in) and root folder, not child File nodes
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

function collectMediaFiles(
  nodes: any[],
  rootFolderBase: string
): { name: string; size: number; nodeId: string; url: string }[] {
  const results: { name: string; size: number; nodeId: string; url: string }[] = [];
  for (const node of nodes) {
    const handle = getNodeHandle(node);
    if (!node.directory && MEDIA_EXTENSIONS.test(node.name ?? "") && handle) {
      results.push({
        name: node.name ?? "Unknown",
        size: node.size ?? 0,
        nodeId: handle,
        url: `${rootFolderBase}/file/${handle}`,
      });
    }
    if (node.directory && node.children) {
      results.push(...collectMediaFiles(node.children, rootFolderBase));
    }
  }
  return results;
}

router.post("/mega/browse", async (req, res) => {
  const { url } = req.body as { url?: string };

  if (!url || typeof url !== "string") {
    res.status(400).json({ error: "MISSING_URL", message: "A mega.nz folder URL is required" });
    return;
  }

  const trimmedUrl = url.trim();

  if (!/^https?:\/\/(www\.)?mega\.nz\/folder\//i.test(trimmedUrl)) {
    res.status(400).json({
      error: "INVALID_URL",
      message: "Only mega.nz folder URLs are supported (e.g. https://mega.nz/folder/...)",
    });
    return;
  }

  try {
    const { File } = await import("megajs");

    const rootFolderUrl = extractRootFolderUrl(trimmedUrl);
    const subfolderId = extractSubfolderId(trimmedUrl);

    const rootFolder = File.fromURL(rootFolderUrl) as any;
    await rootFolder.loadAttributes();

    let targetNodes: any[] = rootFolder.children ?? [];
    let folderName: string = rootFolder.name ?? "Folder";

    if (subfolderId) {
      const subfolder = findNodeByHandle(rootFolder.children ?? [], subfolderId);
      if (subfolder) {
        targetNodes = subfolder.children ?? [];
        folderName = subfolder.name ?? folderName;
      }
    }

    const files = collectMediaFiles(targetNodes, rootFolderUrl);

    res.json({ files, folderName });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to load folder";
    console.error("[mega/browse] error:", err);
    res.status(500).json({ error: "BROWSE_FAILED", message });
  }
});

export default router;
