import { useState } from "react";
import {
  useTranscribeVideo,
  useGetTranscriptionStatus,
  getGetTranscriptionStatusQueryKey,
  useBrowseMegaFolder,
} from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import {
  Copy,
  Download,
  AlertCircle,
  CheckCircle2,
  Mic,
  Play,
  Loader2,
  FileAudio,
  FolderOpen,
  Film,
  Music,
  ArrowLeft,
} from "lucide-react";
import { useToast } from "@/hooks/use-toast";

function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
}

const VIDEO_EXT = /\.(mp4|mkv|avi|mov|webm|m4v|wmv|3gp|ts|vob)$/i;
const AUDIO_EXT = /\.(mp3|wav|m4a|aac|ogg|flac)$/i;

function FileIcon({ name }: { name: string }) {
  if (VIDEO_EXT.test(name)) return <Film className="w-4 h-4 text-primary shrink-0" />;
  if (AUDIO_EXT.test(name)) return <Music className="w-4 h-4 text-primary shrink-0" />;
  return <FileAudio className="w-4 h-4 text-primary shrink-0" />;
}

export default function Home() {
  const [url, setUrl] = useState("");
  const [jobId, setJobId] = useState<string | null>(null);
  const [folderFiles, setFolderFiles] = useState<
    { name: string; size: number; nodeId: string; url: string }[] | null
  >(null);
  const [folderName, setFolderName] = useState("");
  const [isFolderMode, setIsFolderMode] = useState(false);

  const { toast } = useToast();

  const transcribeMutation = useTranscribeVideo();
  const browseMutation = useBrowseMegaFolder();

  const { data: statusData } = useGetTranscriptionStatus(jobId ?? "", {
    query: {
      enabled: !!jobId,
      queryKey: getGetTranscriptionStatusQueryKey(jobId ?? ""),
      refetchInterval: (query) => {
        const state = query.state.data;
        if (state?.status === "done" || state?.status === "error") return false;
        return 2000;
      },
    },
  });

  function isFolderUrl(u: string): boolean {
    return /mega\.nz\/folder\//i.test(u) || /mega\.nz\/#F!/i.test(u);
  }

  function isFolderFileUrl(u: string): boolean {
    return /mega\.nz\/folder\/[^#]+#[^/]+\/file\//i.test(u);
  }

  function startTranscription(fileUrl: string) {
    setJobId(null);
    transcribeMutation.mutate(
      { data: { url: fileUrl } },
      {
        onSuccess: (data) => {
          if (data.jobId) setJobId(data.jobId);
        },
        onError: (err: unknown) => {
          const serverMsg =
            (err as any)?.response?.data?.message ||
            (err as any)?.message ||
            "Failed to start the transcription process.";
          toast({ title: "Error", description: serverMsg, variant: "destructive" });
        },
      }
    );
  }

  function handleBrowseFolder(folderUrl: string) {
    browseMutation.mutate(
      { data: { url: folderUrl } },
      {
        onSuccess: (data) => {
          if (data.files.length === 0) {
            toast({
              title: "No media files found",
              description: "This folder contains no video or audio files.",
              variant: "destructive",
            });
            return;
          }
          setFolderFiles(data.files);
          setFolderName(data.folderName ?? "Folder");
          setIsFolderMode(true);
        },
        onError: (err: unknown) => {
          const serverMsg =
            (err as any)?.response?.data?.message ||
            (err as any)?.message ||
            "Failed to load folder contents.";
          toast({ title: "Failed to browse folder", description: serverMsg, variant: "destructive" });
        },
      }
    );
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!url.trim()) return;

    const trimmed = url.trim();

    if (!trimmed.includes("mega.nz")) {
      toast({
        title: "Invalid URL",
        description: "Please provide a valid mega.nz link.",
        variant: "destructive",
      });
      return;
    }

    if (isFolderUrl(trimmed) && !isFolderFileUrl(trimmed)) {
      handleBrowseFolder(trimmed);
      return;
    }

    startTranscription(trimmed);
  }

  function handleReset() {
    setJobId(null);
    setFolderFiles(null);
    setFolderName("");
    setIsFolderMode(false);
    transcribeMutation.reset();
    browseMutation.reset();
  }

  const isWorking =
    jobId &&
    statusData &&
    statusData.status !== "done" &&
    statusData.status !== "error";
  const isDone = statusData?.status === "done";
  const isError = statusData?.status === "error";
  const resultText = statusData?.result?.text ?? "";
  const wordCount = statusData?.result?.wordCount ?? 0;
  const charCount = statusData?.result?.charCount ?? 0;

  async function copyToClipboard(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast({ title: "Copied to clipboard", description: "Transcription copied successfully." });
    } catch {
      toast({ title: "Failed to copy", variant: "destructive" });
    }
  }

  function downloadText(text: string) {
    const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "transcription.txt";
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="min-h-[100dvh] w-full bg-background flex flex-col font-sans">
      <header className="border-b border-border/40 bg-card/50 backdrop-blur-sm sticky top-0 z-10">
        <div className="max-w-4xl mx-auto px-6 h-16 flex items-center gap-3">
          <div className="w-8 h-8 rounded-md bg-primary/20 flex items-center justify-center">
            <Mic className="w-5 h-5 text-primary" />
          </div>
          <h1 className="font-display font-semibold text-lg tracking-tight">Audio Transcriber</h1>
        </div>
      </header>

      <main className="flex-1 w-full max-w-4xl mx-auto px-6 py-12 flex flex-col gap-8">

        {/* Input Section — hidden while transcribing or showing results */}
        {!isWorking && !isDone && !isError && (
          <section className="flex flex-col gap-4">
            <div className="space-y-1">
              <h2 className="font-display text-3xl font-semibold tracking-tight">
                Extract audio from Mega.nz
              </h2>
              <p className="text-muted-foreground text-sm max-w-lg">
                Paste a file link or a shared folder link. If you paste a folder link, we will show
                you the files inside so you can choose which one to transcribe.
              </p>
            </div>

            <Card className="p-2 border-border/50 shadow-sm bg-card/50">
              <form onSubmit={handleSubmit} className="flex gap-2 items-center">
                <div className="relative flex-1">
                  <FileAudio className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <Input
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                    placeholder="https://mega.nz/file/... or https://mega.nz/folder/..."
                    className="pl-9 border-0 bg-transparent shadow-none focus-visible:ring-0 h-12 text-base font-mono"
                    data-testid="input-url"
                    disabled={transcribeMutation.isPending || browseMutation.isPending}
                  />
                </div>
                <Button
                  type="submit"
                  size="lg"
                  className="font-medium gap-2 transition-all px-8"
                  data-testid="button-submit"
                  disabled={
                    !url.trim() || transcribeMutation.isPending || browseMutation.isPending
                  }
                >
                  {browseMutation.isPending ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Loading...
                    </>
                  ) : isFolderUrl(url.trim()) && !isFolderFileUrl(url.trim()) ? (
                    <>
                      <FolderOpen className="w-4 h-4" />
                      Browse Files
                    </>
                  ) : (
                    <>
                      <Play className="w-4 h-4" />
                      Start Transcription
                    </>
                  )}
                </Button>
              </form>
            </Card>
            <p className="text-xs text-muted-foreground/60 pl-2">
              Large files may take several minutes to process.
            </p>
          </section>
        )}

        {/* Folder File Browser */}
        {isFolderMode && folderFiles && !jobId && (
          <section className="animate-in fade-in slide-in-from-bottom-4 duration-500 flex flex-col gap-4">
            <div className="flex items-center gap-3">
              <Button
                variant="ghost"
                size="sm"
                onClick={handleReset}
                className="gap-1 text-muted-foreground hover:text-foreground"
                data-testid="button-back"
              >
                <ArrowLeft className="w-4 h-4" />
                Back
              </Button>
              <div>
                <h3 className="font-display font-semibold text-lg" data-testid="folder-name">
                  {folderName}
                </h3>
                <p className="text-xs text-muted-foreground">
                  {folderFiles.length} media file{folderFiles.length !== 1 ? "s" : ""} — click one to transcribe
                </p>
              </div>
            </div>

            <div className="flex flex-col gap-2" data-testid="file-list">
              {folderFiles.map((file) => (
                <Card
                  key={file.nodeId}
                  className="p-4 border-border/50 hover:border-primary/40 hover:bg-primary/5 cursor-pointer transition-all group"
                  onClick={() => {
                    setIsFolderMode(false);
                    startTranscription(file.url);
                  }}
                  data-testid={`file-item-${file.nodeId}`}
                >
                  <div className="flex items-center gap-3">
                    <FileIcon name={file.name} />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium truncate group-hover:text-primary transition-colors">
                        {file.name}
                      </p>
                      <p className="text-xs text-muted-foreground">{formatBytes(file.size)}</p>
                    </div>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="opacity-0 group-hover:opacity-100 transition-opacity gap-1.5 text-primary"
                      tabIndex={-1}
                    >
                      <Play className="w-3.5 h-3.5" />
                      Transcribe
                    </Button>
                  </div>
                </Card>
              ))}
            </div>
          </section>
        )}

        {/* Progress Section */}
        {isWorking && (
          <section className="animate-in fade-in slide-in-from-bottom-4 duration-500 flex flex-col gap-4">
            <div className="space-y-1">
              <h2 className="font-display text-2xl font-semibold tracking-tight">Transcribing...</h2>
              <p className="text-muted-foreground text-sm">This may take a few minutes for large files.</p>
            </div>
            <Card className="p-6 border-primary/20 bg-primary/5">
              <div className="flex flex-col gap-6">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <Loader2 className="w-5 h-5 animate-spin text-primary" />
                    <div>
                      <h3 className="font-medium text-sm" data-testid="status-message">
                        {statusData.message || "Processing..."}
                      </h3>
                      <p className="text-xs text-muted-foreground capitalize">
                        Step: {statusData.status}
                      </p>
                    </div>
                  </div>
                  <span className="text-sm font-medium font-mono text-primary">
                    {statusData.progress || 0}%
                  </span>
                </div>
                <div className="space-y-2">
                  <Progress value={statusData.progress || 0} className="h-2 bg-primary/10" />
                  <div className="flex justify-between text-xs text-muted-foreground font-medium">
                    <span className={statusData.status === "downloading" ? "text-primary" : ""}>
                      Downloading
                    </span>
                    <span className={statusData.status === "extracting" ? "text-primary" : ""}>
                      Extracting audio
                    </span>
                    <span className={statusData.status === "transcribing" ? "text-primary" : ""}>
                      Transcribing
                    </span>
                  </div>
                </div>
              </div>
            </Card>
          </section>
        )}

        {/* Error Section */}
        {isError && (
          <section className="animate-in fade-in slide-in-from-bottom-4 duration-500">
            <Card className="p-6 border-destructive/20 bg-destructive/5">
              <div className="flex gap-3">
                <AlertCircle className="w-5 h-5 text-destructive shrink-0 mt-0.5" />
                <div className="space-y-1 flex-1">
                  <h3 className="font-medium text-destructive text-sm">Transcription Error</h3>
                  <p className="text-sm text-destructive/80" data-testid="error-message">
                    {statusData?.error || statusData?.message || "An unexpected error occurred."}
                  </p>
                  <Button
                    variant="outline"
                    size="sm"
                    className="mt-4 border-destructive/20 hover:bg-destructive/10 hover:text-destructive"
                    onClick={handleReset}
                    data-testid="button-retry"
                  >
                    Try another file
                  </Button>
                </div>
              </div>
            </Card>
          </section>
        )}

        {/* Result Section */}
        {isDone && resultText && (
          <section className="animate-in fade-in slide-in-from-bottom-4 duration-700 flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-emerald-500">
                <CheckCircle2 className="w-5 h-5" />
                <h3 className="font-medium font-display">Transcription Complete</h3>
              </div>
              <div className="flex items-center gap-4">
                <div className="flex items-center gap-4 text-xs text-muted-foreground font-mono">
                  <span data-testid="word-count">{wordCount} words</span>
                  <span data-testid="char-count">{charCount} chars</span>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={handleReset}
                  className="text-muted-foreground gap-1"
                  data-testid="button-new"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  New
                </Button>
              </div>
            </div>

            <Card className="relative overflow-hidden group border-border/50 bg-card/50">
              <div className="absolute top-4 right-4 flex gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  className="gap-2 shadow-sm"
                  onClick={() => downloadText(resultText)}
                  data-testid="button-download"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  className="gap-2 shadow-sm"
                  onClick={() => copyToClipboard(resultText)}
                  data-testid="button-copy"
                >
                  <Copy className="w-3.5 h-3.5" />
                  Copy
                </Button>
              </div>
              <div className="p-6 max-h-[500px] overflow-y-auto">
                <p
                  className="whitespace-pre-wrap leading-relaxed text-sm/7 text-foreground/90 font-serif pr-24"
                  data-testid="result-text"
                >
                  {resultText}
                </p>
              </div>
            </Card>
          </section>
        )}
      </main>
    </div>
  );
}
