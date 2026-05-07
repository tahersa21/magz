import { useState, useEffect } from "react";
import { useTranscribeVideo, useGetTranscriptionStatus, getGetTranscriptionStatusQueryKey } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Copy, AlertCircle, CheckCircle2, Mic, Play, Loader2, FileAudio } from "lucide-react";
import { useToast } from "@/hooks/use-toast";

export default function Home() {
  const [url, setUrl] = useState("");
  const [jobId, setJobId] = useState<string | null>(null);
  const { toast } = useToast();

  const transcribeMutation = useTranscribeVideo();

  const { data: statusData, error: statusError } = useGetTranscriptionStatus(jobId || "", {
    query: {
      enabled: !!jobId,
      queryKey: getGetTranscriptionStatusQueryKey(jobId || ""),
      refetchInterval: (query) => {
        const state = query.state.data;
        if (state?.status === "done" || state?.status === "error") {
          return false;
        }
        return 2000;
      }
    }
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim()) return;

    const trimmed = url.trim();

    if (!trimmed.includes("mega.nz")) {
      toast({
        title: "Invalid URL",
        description: "Please provide a valid mega.nz link.",
        variant: "destructive"
      });
      return;
    }

    const isFolderFileUrl = /mega\.nz\/folder\/[^#]+#[^/]+\/file\//i.test(trimmed);
    const isFolderOnlyUrl = !isFolderFileUrl && (/mega\.nz\/folder\//i.test(trimmed) || /mega\.nz\/#F!/i.test(trimmed));

    if (isFolderOnlyUrl) {
      toast({
        title: "Folder link detected",
        description: "To get the file link: open the folder in mega.nz → right-click the video → \"Get link\" → copy it. The link should contain \"/file/\" in it.",
        variant: "destructive"
      });
      return;
    }

    setJobId(null);
    transcribeMutation.mutate(
      { data: { url: trimmed } },
      {
        onSuccess: (data) => {
          if (data.jobId) {
            setJobId(data.jobId);
          }
        },
        onError: (err: unknown) => {
          const serverMsg =
            (err as any)?.response?.data?.message ||
            (err as any)?.message ||
            "Failed to start the transcription process.";
          toast({
            title: "Error",
            description: serverMsg,
            variant: "destructive"
          });
        }
      }
    );
  };

  const copyToClipboard = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast({
        title: "Copied to clipboard",
        description: "Transcription copied successfully."
      });
    } catch (err) {
      toast({
        title: "Failed to copy",
        variant: "destructive"
      });
    }
  };

  const isWorking = jobId && statusData && statusData.status !== "done" && statusData.status !== "error";
  const isDone = statusData?.status === "done" || (!jobId && transcribeMutation.isSuccess);
  const resultText = statusData?.result?.text || transcribeMutation.data?.text || "";
  const wordCount = statusData?.result?.wordCount || transcribeMutation.data?.wordCount || 0;
  const charCount = statusData?.result?.charCount || transcribeMutation.data?.charCount || 0;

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
        <section className="flex flex-col gap-4">
          <div className="space-y-1">
            <h2 className="font-display text-3xl font-semibold tracking-tight">Extract audio from Mega.nz</h2>
            <p className="text-muted-foreground text-sm max-w-lg">
              Paste a link to a video or audio file. We will download it, extract the audio track, and generate a precise transcription using AI.
            </p>
          </div>

          <Card className="p-2 border-border/50 shadow-sm bg-card/50">
            <form onSubmit={handleSubmit} className="flex gap-2 items-center">
              <div className="relative flex-1">
                <FileAudio className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                <Input 
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="https://mega.nz/file/..." 
                  className="pl-9 border-0 bg-transparent shadow-none focus-visible:ring-0 h-12 text-base font-mono"
                  data-testid="input-url"
                  disabled={transcribeMutation.isPending || !!isWorking}
                />
              </div>
              <Button 
                type="submit" 
                size="lg"
                className="font-medium gap-2 transition-all px-8"
                data-testid="button-submit"
                disabled={!url.trim() || transcribeMutation.isPending || !!isWorking}
              >
                {transcribeMutation.isPending || isWorking ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Processing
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
          <p className="text-xs text-muted-foreground/60 pl-2">Large files may take several minutes to process.</p>
        </section>

        {/* Progress Section */}
        {isWorking && (
          <section className="animate-in fade-in slide-in-from-bottom-4 duration-500">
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
                    <span className={statusData.status === "downloading" ? "text-primary" : ""}>Downloading</span>
                    <span className={statusData.status === "extracting" ? "text-primary" : ""}>Extracting</span>
                    <span className={statusData.status === "transcribing" ? "text-primary" : ""}>Transcribing</span>
                  </div>
                </div>
              </div>
            </Card>
          </section>
        )}

        {/* Error Section */}
        {(statusData?.status === "error" || statusError) && (
          <section className="animate-in fade-in slide-in-from-bottom-4 duration-500">
            <Card className="p-6 border-destructive/20 bg-destructive/5">
              <div className="flex gap-3">
                <AlertCircle className="w-5 h-5 text-destructive shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <h3 className="font-medium text-destructive text-sm">Transcription Error</h3>
                  <p className="text-sm text-destructive/80" data-testid="error-message">
                    {statusData?.error || statusData?.message || statusError?.message || "An unexpected error occurred during transcription."}
                  </p>
                  <Button 
                    variant="outline" 
                    size="sm" 
                    className="mt-4 border-destructive/20 hover:bg-destructive/10 hover:text-destructive"
                    onClick={() => {
                      setJobId(null);
                      setUrl("");
                    }}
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
              <div className="flex items-center gap-4 text-xs text-muted-foreground font-mono">
                <span data-testid="word-count">{wordCount} words</span>
                <span data-testid="char-count">{charCount} chars</span>
              </div>
            </div>

            <Card className="relative overflow-hidden group border-border/50 bg-card/50">
              <div className="absolute top-4 right-4 opacity-0 group-hover:opacity-100 transition-opacity">
                <Button 
                  variant="secondary" 
                  size="sm" 
                  className="gap-2 shadow-sm"
                  onClick={() => copyToClipboard(resultText)}
                  data-testid="button-copy"
                >
                  <Copy className="w-3.5 h-3.5" />
                  Copy Text
                </Button>
              </div>
              <div className="p-6 max-h-[500px] overflow-y-auto custom-scrollbar">
                <p className="whitespace-pre-wrap leading-relaxed text-sm/7 text-foreground/90 font-serif" data-testid="result-text">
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
