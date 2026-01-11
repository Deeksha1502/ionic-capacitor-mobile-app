import {
  IonButton,
  IonContent,
  IonHeader,
  IonInput,
  IonItem,
  IonLabel,
  IonList,
  IonPage,
  IonProgressBar,
  IonTitle,
  IonToolbar,
} from "@ionic/react";
import { useMemo, useState } from "react";
import { Directory } from "@capacitor/filesystem";
import { DownloadItem, DownloadService } from "../services/downloadService";

export default function Downloads() {
  const svc = useMemo(() => new DownloadService(), []);
  const [url, setUrl] = useState("");
  const [items, setItems] = useState<DownloadItem[]>([]);

  const updateItem = (updated: DownloadItem) => {
    setItems((prev) => prev.map((x) => (x.id === updated.id ? updated : x)));
  };

  const addDownload = async () => {
    if (!url.trim()) return;

    const fileName = (url.split("/").pop() || "file.ecar").split("?")[0];
    const id = crypto.randomUUID();

    const item: DownloadItem = {
      id,
      url: url.trim(),
      fileName,
      destinationDir: Directory.Documents,
      destinationPath: `downloads/${fileName}`,
      downloadedBytes: 0,
      totalBytes: 0,
      progress: 0,
      status: "queued",
    };

    setItems((prev) => [...prev, item]);
    setUrl("");

    // start download
    await svc.download(item, updateItem);
  };

  const pause = (id: string) => svc.pause(id);

  const unzip = async (item: DownloadItem) => {
    const folder = `extracted/${item.fileName.replace(/\.[^/.]+$/, "")}`;
    await svc.unzipEcar(
      item.destinationDir,
      item.destinationPath,
      Directory.Documents,
      folder
    );

    updateItem({ ...item, status: "unzipped" });
  };

  return (
    <IonPage>
      <IonHeader>
        <IonToolbar>
          <IonTitle>Download Manager</IonTitle>
        </IonToolbar>
      </IonHeader>

      <IonContent className="ion-padding">
        <IonItem>
          <IonInput
            value={url}
            placeholder="Paste ECAR/ZIP URL"
            onIonInput={(e) => setUrl(e.detail.value ?? "")}
          />
        </IonItem>

        <IonButton className="ion-margin-top" expand="block" onClick={addDownload}>
          Download
        </IonButton>

        <IonList className="ion-margin-top">
          {items.map((it) => (
            <IonItem key={it.id}>
              <IonLabel>
                <div style={{ fontWeight: 700 }}>{it.fileName}</div>
                <div style={{ fontSize: 12, opacity: 0.7 }}>
                  {it.status} — {it.progress}% ({it.downloadedBytes}/{it.totalBytes})
                </div>

                <IonProgressBar value={it.progress / 100} className="ion-margin-top" />

                <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                  {it.status === "downloading" && (
                    <IonButton size="small" onClick={() => pause(it.id)}>
                      Pause
                    </IonButton>
                  )}

                  {it.status === "completed" && it.fileName.endsWith(".ecar") && (
                    <IonButton size="small" onClick={() => unzip(it)}>
                      Unzip ECAR
                    </IonButton>
                  )}

                  {it.status === "unzipped" && (
                    <IonButton size="small" disabled>
                      Extracted ✅
                    </IonButton>
                  )}
                </div>
              </IonLabel>
            </IonItem>
          ))}
        </IonList>
      </IonContent>
    </IonPage>
  );
}
