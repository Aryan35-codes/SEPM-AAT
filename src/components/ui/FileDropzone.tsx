"use client";

import { useRef, useState, type DragEvent } from "react";
import { Upload, X } from "lucide-react";
import { cn, formatBytes } from "@/lib/utils";

export interface UploadFileEntry {
  id: string;
  file: File;
  progress: number;
  status: "pending" | "uploading" | "uploaded" | "error";
  error?: string;
}

export function FileDropzone({
  entries,
  acceptExtensions,
  maxFileSizeMb,
  maxFiles,
  disabled,
  onAddFiles,
  onRemoveFile,
  onRetryFile,
}: {
  entries: UploadFileEntry[];
  acceptExtensions: string[];
  maxFileSizeMb: number;
  maxFiles: number;
  disabled?: boolean;
  onAddFiles: (files: File[]) => void;
  onRemoveFile: (id: string) => void;
  onRetryFile?: (id: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const acceptAttr = acceptExtensions
    .map((ext) => (ext.startsWith(".") ? ext : `.${ext}`))
    .join(",");

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    if (disabled) return;
    const files = Array.from(e.dataTransfer.files);
    if (files.length > 0) onAddFiles(files);
  };

  return (
    <div className="flex flex-col gap-3">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        className={cn(
          "border border-dashed border-[var(--rule)] bg-[var(--sheet)] rounded-[4px] px-5 py-6 text-left transition-colors duration-150",
          dragging && "border-[var(--ink)] bg-[var(--paper)]",
          disabled && "opacity-60 cursor-not-allowed"
        )}
      >
        <input
          ref={inputRef}
          type="file"
          multiple={maxFiles > 1}
          accept={acceptAttr || undefined}
          disabled={disabled}
          className="sr-only"
          onChange={(e) => {
            const files = e.target.files ? Array.from(e.target.files) : [];
            if (files.length > 0) onAddFiles(files);
            e.target.value = "";
          }}
        />
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <Upload
              className="w-5 h-5 text-[var(--ink)] mt-0.5 shrink-0"
              aria-hidden="true"
            />
            <div>
              <p className="text-[14px] font-semibold text-[var(--ink)] m-0">
                Drop files here or choose from your computer
              </p>
              <p className="text-[14px] text-[var(--graphite)] mt-0.5 mb-0">
                {acceptExtensions.length > 0
                  ? `Allowed: ${acceptExtensions.join(", ")}. `
                  : ""}
                Up to {maxFiles} {maxFiles === 1 ? "file" : "files"}, max{" "}
                {maxFileSizeMb} MB each.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={disabled}
            onClick={() => inputRef.current?.click()}
            className="h-9 px-3 rounded-[4px] border border-[var(--rule)] bg-[var(--sheet)] text-[14px] font-semibold text-[var(--ink)] hover:border-[var(--ink)] cursor-pointer disabled:cursor-not-allowed shrink-0"
          >
            Choose files
          </button>
        </div>
      </div>

      {entries.length > 0 && (
        <ul className="list-none m-0 p-0 border border-[var(--rule)] bg-[var(--sheet)] divide-y divide-[var(--rule)]">
          {entries.map((entry) => (
            <li
              key={entry.id}
              className="px-4 py-3 flex items-center justify-between gap-4"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="text-[14px] font-semibold text-[var(--ink)] truncate">
                    {entry.file.name}
                  </span>
                  <span className="text-[14px] text-[var(--graphite)] tabular-nums shrink-0">
                    {formatBytes(entry.file.size)}
                  </span>
                </div>
                {entry.status === "uploading" && (
                  <div className="mt-1.5 h-1.5 w-full bg-[var(--paper)] overflow-hidden">
                    <div
                      className="h-full bg-[var(--ink)] transition-all duration-150"
                      style={{ width: `${entry.progress}%` }}
                    />
                  </div>
                )}
                {entry.status === "uploaded" && (
                  <p className="text-[13px] text-[var(--ink)] mt-0.5 mb-0">
                    Uploaded
                  </p>
                )}
                {entry.status === "error" && (
                  <p className="text-[13px] text-[var(--redpen)] mt-0.5 mb-0">
                    {entry.error ?? "Upload failed."}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {entry.status === "error" && onRetryFile && (
                  <button
                    type="button"
                    onClick={() => onRetryFile(entry.id)}
                    className="text-[13px] font-semibold text-[var(--ink)] underline bg-transparent border-0 cursor-pointer"
                  >
                    Retry
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onRemoveFile(entry.id)}
                  aria-label={`Remove ${entry.file.name}`}
                  className="p-1 text-[var(--graphite)] hover:text-[var(--ink)] bg-transparent border-0 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

