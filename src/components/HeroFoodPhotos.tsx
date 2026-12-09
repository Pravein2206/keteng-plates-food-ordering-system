"use client";

import Image from "next/image";
import { useEffect, useState, useSyncExternalStore } from "react";
import { UiIcon } from "./UiIcon";

const photos = [
  { src: "/menu-images/NasiAyamKoreaCheesy.jpeg", alt: "Korean cheese chicken and rice" },
  { src: "/menu-images/NasiAyamPenyetCrispy.jpeg", alt: "Crispy chicken and rice with sambal" },
  { src: "/menu-images/ChickenChopBesoPelempang.jpeg", alt: "Crispy chicken chop with fries" },
] as const;

const reducedMotionQuery = "(prefers-reduced-motion: reduce)";

function subscribeToMotionPreference(onChange: () => void) {
  const preference = window.matchMedia(reducedMotionQuery);
  preference.addEventListener("change", onChange);
  return () => preference.removeEventListener("change", onChange);
}

function prefersReducedMotion() {
  return window.matchMedia(reducedMotionQuery).matches;
}

export function HeroFoodPhotos() {
  const reducedMotion = useSyncExternalStore(subscribeToMotionPreference, prefersReducedMotion, () => true);
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(true);
  const [isHovered, setIsHovered] = useState(false);
  const isRotating = !reducedMotion && isPlaying && !isHovered;

  useEffect(() => {
    if (!isRotating) return;

    const timer = window.setInterval(() => {
      if (!document.hidden) setActiveIndex((index) => (index + 1) % photos.length);
    }, 6500);
    return () => window.clearInterval(timer);
  }, [isRotating]);

  return (
    <section
      aria-label="Featured food photos"
      aria-roledescription="carousel"
      className="hero-photos absolute inset-x-0 bottom-0 isolate h-3/4 overflow-hidden md:inset-y-0 md:left-[30%] md:h-auto"
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onFocusCapture={(event) => {
        if (event.target.matches(":focus-visible")) setIsPlaying(false);
      }}
    >
      <div aria-live={isRotating ? "off" : "polite"}>
        {photos.map(({ src, alt }, index) => (
          <div
            key={src}
            aria-hidden={index !== activeIndex}
            className={`hero-slide absolute inset-0 ${index === activeIndex ? "opacity-100" : "opacity-0"}`}
          >
            <Image
              src={src}
              alt={alt}
              fill
              sizes="(max-width: 767px) 100vw, (max-width: 1151px) 70vw, 770px"
              fetchPriority={index === 0 ? "high" : undefined}
              loading={index === 0 ? "eager" : "lazy"}
              className={`${index === 0 ? "hero-photo " : ""}object-cover`}
            />
          </div>
        ))}
      </div>
      <div aria-hidden="true" className="hero-photo-blend pointer-events-none absolute inset-0" />
      <div className="absolute right-3 bottom-3 flex items-center rounded-full border border-white/35 bg-brand-green-dark/95 px-1 text-white shadow-card sm:right-4 sm:bottom-4">
        {photos.map(({ src }, index) => (
          <button
            key={src}
            type="button"
            aria-label={`Show food photo ${index + 1}`}
            aria-pressed={index === activeIndex}
            className="touch-feedback flex size-11 items-center justify-center rounded-full hover:bg-white/15"
            onClick={() => {
              setIsPlaying(false);
              setActiveIndex(index);
            }}
          >
            <span aria-hidden="true" className={`h-2 rounded-full ${index === activeIndex ? "w-4 bg-[#ffc39e]" : "w-2 bg-white/75"}`} />
          </button>
        ))}
        {!reducedMotion ? (
          <button
            type="button"
            aria-label={isPlaying ? "Pause photo rotation" : "Play photo rotation"}
            className="touch-feedback ml-1 flex size-11 items-center justify-center rounded-full hover:bg-white/15"
            onClick={() => setIsPlaying((playing) => !playing)}
          >
            <UiIcon name={isPlaying ? "pause" : "play"} size={16} />
          </button>
        ) : null}
      </div>
    </section>
  );
}
