// Saves a file from the browser.
// Phones: opens the share sheet ("Save to Files", WhatsApp, print).
// Computers: downloads it.
export async function saveFile(blob: Blob, fileName: string): Promise<"saved" | "cancelled"> {
  const file = new File([blob], fileName, { type: blob.type });
  const isPhone = window.matchMedia?.("(pointer: coarse)").matches ?? false;
  if (isPhone && typeof navigator.canShare === "function" && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return "saved";
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return "cancelled";
      // Sharing is not possible right now: download instead.
    }
  }

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return "saved";
}
