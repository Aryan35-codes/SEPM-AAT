import "server-only";

export interface MultipartFilePart {
  fieldName: string;
  originalName: string;
  contentType: string;
  stream: ReadableStream<Uint8Array>;
}

export function extractMultipartBoundary(contentTypeHeader: string | null): string | null {
  if (!contentTypeHeader) return null;
  const match = /multipart\/form-data\s*;\s*boundary=(?:"([^"]+)"|([^;\s]+))/i.exec(
    contentTypeHeader
  );
  return match?.[1] ?? match?.[2] ?? null;
}

function parseDispositionHeader(headerBlock: string): {
  name: string;
  filename?: string;
  contentType: string;
} {
  const lines = headerBlock.split("\r\n");
  let name = "";
  let filename: string | undefined;
  let contentType = "application/octet-stream";

  for (const line of lines) {
    const lower = line.toLowerCase();
    if (lower.startsWith("content-disposition:")) {
      const nameMatch = /name="([^"]+)"/.exec(line);
      if (nameMatch) name = nameMatch[1];
      const fileMatch = /filename="([^"]*)"/.exec(line);
      if (fileMatch) filename = fileMatch[1];
    } else if (lower.startsWith("content-type:")) {
      contentType = line.slice("content-type:".length).trim() || contentType;
    }
  }

  return { name, filename, contentType };
}

/**
 * Streams a multipart/form-data body without buffering uploaded files in memory.
 */
export async function parseMultipartStream(params: {
  body: ReadableStream<Uint8Array>;
  boundary: string;
  onField: (name: string, value: string) => void | Promise<void>;
  onFile: (part: MultipartFilePart) => Promise<void>;
}): Promise<void> {
  const reader = params.body.getReader();
  const boundaryBytes = Buffer.from(`--${params.boundary}`);
  const partDelimiter = Buffer.from(`\r\n--${params.boundary}`);
  const headerEnd = Buffer.from("\r\n\r\n");

  let buffer: Buffer<ArrayBufferLike> = Buffer.alloc(0);
  let eof = false;

  async function fillMore(): Promise<boolean> {
    if (eof) return false;
    const { done, value } = await reader.read();
    if (done) {
      eof = true;
      return false;
    }
    if (value && value.byteLength > 0) {
      buffer = Buffer.concat([buffer, Buffer.from(value)]);
    }
    return true;
  }

  try {
    // Advance to initial boundary
    while (buffer.indexOf(boundaryBytes) === -1) {
      if (!(await fillMore())) {
        throw new Error("Malformed multipart body: missing boundary.");
      }
    }

    const firstIdx = buffer.indexOf(boundaryBytes);
    buffer = buffer.subarray(firstIdx + boundaryBytes.length);

    while (true) {
      while (buffer.length < 2 && (await fillMore())) {
        // wait for CRLF or --
      }
      if (buffer.subarray(0, 2).toString() === "--") {
        // Closing boundary reached
        break;
      }
      if (buffer.subarray(0, 2).toString() === "\r\n") {
        buffer = buffer.subarray(2);
      }

      // Read part headers
      while (buffer.indexOf(headerEnd) === -1) {
        if (!(await fillMore())) {
          throw new Error("Malformed multipart body: incomplete part headers.");
        }
        if (buffer.length > 32 * 1024) {
          throw new Error("Multipart part headers too large.");
        }
      }

      const hEndIdx = buffer.indexOf(headerEnd);
      const headerText = buffer.subarray(0, hEndIdx).toString("utf8");
      buffer = buffer.subarray(hEndIdx + headerEnd.length);

      const meta = parseDispositionHeader(headerText);

      if (meta.filename === undefined) {
        // Regular text field
        while (buffer.indexOf(partDelimiter) === -1) {
          if (!(await fillMore())) {
            throw new Error("Malformed multipart body: incomplete field.");
          }
          if (buffer.length > 64 * 1024) {
            throw new Error("Form field value too large.");
          }
        }
        const dIdx = buffer.indexOf(partDelimiter);
        const value = buffer.subarray(0, dIdx).toString("utf8");
        buffer = buffer.subarray(dIdx + 2); // leave leading --boundary for next loop
        await params.onField(meta.name, value);
        continue;
      }

      // File part: stream body directly until partDelimiter without buffering whole file
      let partDone = false;
      const fileStream = new ReadableStream<Uint8Array>({
        async pull(controller) {
          while (true) {
            const delimIdx = buffer.indexOf(partDelimiter);
            if (delimIdx !== -1) {
              if (delimIdx > 0) {
                controller.enqueue(new Uint8Array(buffer.subarray(0, delimIdx)));
              }
              buffer = buffer.subarray(delimIdx + 2); // keep --boundary
              partDone = true;
              controller.close();
              return;
            }

            // Emit safe prefix leaving enough tail bytes in case delimiter straddles chunks
            const keepTail = partDelimiter.length;
            if (buffer.length > keepTail) {
              const emitLen = buffer.length - keepTail;
              controller.enqueue(new Uint8Array(buffer.subarray(0, emitLen)));
              buffer = buffer.subarray(emitLen);
            }

            if (!(await fillMore())) {
              throw new Error("Malformed multipart body: unexpected EOF in file.");
            }
          }
        },
        cancel() {
          partDone = true;
        },
      });

      await params.onFile({
        fieldName: meta.name,
        originalName: meta.filename,
        contentType: meta.contentType,
        stream: fileStream,
      });

      if (!partDone) {
        // Drain remainder if handler didn't finish reading
        const r = fileStream.getReader();
        while (!(await r.read()).done) {
          // drain
        }
      }
    }
  } finally {
    reader.releaseLock();
  }
}

