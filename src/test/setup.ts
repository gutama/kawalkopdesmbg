import "@testing-library/jest-dom/vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeEach, vi } from "vitest";
import { TEST_PHOTO } from "./helpers/photo";

// Photos written by tests go to a throwaway folder, never to the project.
const uploadDirectory = mkdtempSync(path.join(tmpdir(), "kawalkopdes-uploads-"));
process.env.UPLOAD_DIR = uploadDirectory;

// jsdom cannot decode images, so component tests use an already compressed photo.
vi.mock("@/lib/photo-compress", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/photo-compress")>()),
  compressPhoto: vi.fn(async () => TEST_PHOTO),
}));

beforeEach(() => {
  if (typeof window !== "undefined") {
    window.localStorage.clear();
    window.sessionStorage.clear();
  }
});

afterAll(() => {
  rmSync(uploadDirectory, { recursive: true, force: true });
});
