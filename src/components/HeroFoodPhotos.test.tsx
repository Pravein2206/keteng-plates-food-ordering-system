import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { HeroFoodPhotos } from "./HeroFoodPhotos";

function setMotionPreference(reduced: boolean) {
  const preference = Object.assign(new EventTarget(), { matches: reduced });
  vi.stubGlobal("matchMedia", () => preference);
}

function activePhoto(number: number) {
  return screen.getByRole("button", { name: `Show food photo ${number}`, pressed: true });
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(document, "hidden", "get").mockReturnValue(false);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test("rotates the photos and lets the visitor pause and resume", () => {
  setMotionPreference(false);
  render(<HeroFoodPhotos />);

  expect(activePhoto(1)).toBeDefined();
  act(() => { vi.advanceTimersByTime(6500); });
  expect(activePhoto(2)).toBeDefined();

  fireEvent.click(screen.getByRole("button", { name: "Pause photo rotation" }));
  act(() => { vi.advanceTimersByTime(6500); });
  expect(activePhoto(2)).toBeDefined();

  fireEvent.click(screen.getByRole("button", { name: "Play photo rotation" }));
  act(() => { vi.advanceTimersByTime(6500); });
  expect(activePhoto(3)).toBeDefined();
});

test("keeps a manually selected photo on screen", () => {
  setMotionPreference(false);
  render(<HeroFoodPhotos />);

  fireEvent.click(screen.getByRole("button", { name: "Show food photo 3" }));
  act(() => { vi.advanceTimersByTime(13000); });
  expect(activePhoto(3)).toBeDefined();
  expect(screen.getByRole("img", { name: "Crispy chicken chop with fries" })).toBeDefined();
});

test("shows manual photo controls when reduced motion is preferred", () => {
  setMotionPreference(true);
  render(<HeroFoodPhotos />);

  act(() => { vi.advanceTimersByTime(13000); });
  expect(activePhoto(1)).toBeDefined();
  expect(screen.queryByRole("button", { name: "Pause photo rotation" })).toBeNull();

  fireEvent.click(screen.getByRole("button", { name: "Show food photo 2" }));
  expect(activePhoto(2)).toBeDefined();
});
