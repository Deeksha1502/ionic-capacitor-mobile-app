import { Filesystem, Directory } from "@capacitor/filesystem";
import { unzipSync, strFromU8 } from "fflate";

export type DownloadStatus =
  | "queued"
  | "downloading"
  | "paused"
  | "completed"
  | "failed"
  | "unzipped";

export type DownloadItem = {
  id: string;
  url: string;
  fileName: string;
  destinationDir: Directory;
  destinationPath: string; // full path within Directory
  downloadedBytes: number;
  totalBytes: number;
  progress: number; // 0-100
  status: DownloadStatus;
  error?: string;
};

type ProgressCallback = (item: DownloadItem) => void;

export class DownloadService {
  private controllers = new Map<string, AbortController>();

  /**
   * Downloads a file to app private Documents directory by default
   */
  async download(
    item: DownloadItem,
    onProgress: ProgressCallback
  ): Promise<DownloadItem> {
    const controller = new AbortController();
    this.controllers.set(item.id, controller);

    try {
      item.status = "downloading";
      onProgress({ ...item });

      const response = await fetch(item.url, { signal: controller.signal,headers: {
    "User-Agent": "Mozilla/5.0",
    "Accept": "*/*",
  } });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const contentLength = response.headers.get("content-length");
      item.totalBytes = contentLength ? parseInt(contentLength, 10) : 0;

      const reader = response.body?.getReader();
      if (!reader) throw new Error("ReadableStream not supported");

      const chunks: Uint8Array[] = [];
      let received = 0;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        if (value) {
          chunks.push(value);
          received += value.byteLength;

          item.downloadedBytes = received;
          item.progress =
            item.totalBytes > 0
              ? Math.floor((received / item.totalBytes) * 100)
              : 0;

          onProgress({ ...item });
        }
      }

      // Combine bytes
      const blob = new Blob(chunks);
      const base64 = await this.blobToBase64(blob);

      // Write file
      await Filesystem.writeFile({
        directory: item.destinationDir,
        path: item.destinationPath,
        data: base64,
        recursive: true,
      });

      item.status = "completed";
      item.progress = 100;
      onProgress({ ...item });
      return item;
    } catch (err: any) {
      if (err?.name === "AbortError") {
        item.status = "paused";
        onProgress({ ...item });
        return item;
      }

      item.status = "failed";
      item.error = err?.message || String(err);
      onProgress({ ...item });
      return item;
    } finally {
      this.controllers.delete(item.id);
    }
  }

  pause(id: string) {
    const controller = this.controllers.get(id);
    controller?.abort();
  }

  /**
   * Unzips an ECAR(zip) file from app storage into a folder
   * Example: Documents/downloads/book.ecar -> Documents/extracted/book/
   */
  async unzipEcar(
    sourceDir: Directory,
    sourcePath: string,
    targetDir: Directory,
    targetFolder: string
  ) {
    // Read source as base64
    const file = await Filesystem.readFile({
      directory: sourceDir,
      path: sourcePath,
    });

    const zipBytes = this.base64ToUint8(file.data);

    // unzipSync returns map {filename: Uint8Array}
    const unzipped = unzipSync(zipBytes);

    // Write each file to filesystem
    for (const [name, data] of Object.entries(unzipped)) {
      // folders show up as empty sometimes; skip
      if (!data || data.byteLength === 0) continue;

      const outPath = `${targetFolder}/${name}`;

      await Filesystem.writeFile({
        directory: targetDir,
        path: outPath,
        data: this.uint8ToBase64(data),
        recursive: true,
      });
    }

    return {
      extractedCount: Object.keys(unzipped).length,
    };
  }

  // -------- helpers --------

  private async blobToBase64(blob: Blob): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = reject;
      reader.onload = () => {
        const res = reader.result as string;
        // "data:application/octet-stream;base64,AAAA"
        resolve(res.split(",")[1] ?? "");
      };
      reader.readAsDataURL(blob);
    });
  }

  private base64ToUint8(base64: string): Uint8Array {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  }

  private uint8ToBase64(bytes: Uint8Array): string {
    let binary = "";
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
  }
}
