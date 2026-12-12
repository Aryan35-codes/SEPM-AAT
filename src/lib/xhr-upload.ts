export interface UploadedTempFile {
  fileId: string;
  originalName: string;
  sizeBytes: number;
  mimeType: string;
}

export function uploadFileWithProgress(params: {
  file: File;
  scope: "submission" | "attachment";
  assignmentId?: string;
  courseId?: string;
  queuedCount?: number;
  onProgress: (percent: number) => void;
}): Promise<UploadedTempFile> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const qs = new URLSearchParams({ scope: params.scope });
    if (params.assignmentId) qs.set("assignmentId", params.assignmentId);
    if (params.courseId) qs.set("courseId", params.courseId);
    if (params.queuedCount !== undefined) {
      qs.set("queuedCount", String(params.queuedCount));
    }

    xhr.open("POST", `/api/uploads?${qs.toString()}`);

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        const pct = Math.min(100, Math.round((event.loaded / event.total) * 100));
        params.onProgress(pct);
      }
    };

    xhr.onload = () => {
      try {
        const data = JSON.parse(xhr.responseText || "{}");
        if (xhr.status >= 200 && xhr.status < 300 && data.fileId) {
          params.onProgress(100);
          resolve(data as UploadedTempFile);
        } else {
          reject(new Error(data.error || "Upload failed."));
        }
      } catch {
        reject(new Error("Upload failed."));
      }
    };

    xhr.onerror = () => {
      reject(new Error("Network error while uploading file."));
    };

    const formData = new FormData();
    formData.append("scope", params.scope);
    if (params.assignmentId) formData.append("assignmentId", params.assignmentId);
    if (params.courseId) formData.append("courseId", params.courseId);
    if (params.queuedCount !== undefined) {
      formData.append("queuedCount", String(params.queuedCount));
    }
    formData.append("file", params.file);

    xhr.send(formData);
  });
}

