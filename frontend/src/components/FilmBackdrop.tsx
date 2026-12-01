import { useEffect, useRef, useState } from "react";

/** Decorative artwork stays behind the app shell and never handles input. */
export function FilmBackdrop({
  src,
  still = false,
}: {
  src: string;
  still?: boolean;
}) {
  const layer = useRef<HTMLDivElement>(null);
  const [failedSrc, setFailedSrc] = useState<string>();
  const [loadedSrc, setLoadedSrc] = useState<string>();
  const visible = src !== failedSrc;

  // Reuse the image itself as a tint. This also works for artwork hosted without CORS.
  useEffect(() => {
    const shell = layer.current?.closest<HTMLElement>(".app-shell");
    if (loadedSrc !== src || !shell) return;
    shell.style.setProperty("--scene-image", `url(${JSON.stringify(src)})`);
    shell.dataset.artwork = "ready";
    return () => {
      shell.style.removeProperty("--scene-image");
      delete shell.dataset.artwork;
    };
  }, [src, loadedSrc]);

  useEffect(() => {
    const element = layer.current;
    if (!element || !still || !visible) return;

    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    let previous = -1;
    const paint = () => {
      frame = 0;
      const progress = Math.min(1, Math.max(0, window.scrollY / 360));
      if (progress === previous) return;
      previous = progress;
      element.style.setProperty(
        "--scene-blur",
        `${(progress * 16).toFixed(1)}px`,
      );
      element.style.setProperty(
        "--scene-opacity",
        (0.92 - progress * 0.6).toFixed(3),
      );
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(paint);
    };
    const configure = () => {
      cancelAnimationFrame(frame);
      frame = 0;
      window.removeEventListener("scroll", onScroll);
      if (motion.matches) {
        element.style.removeProperty("--scene-blur");
        element.style.removeProperty("--scene-opacity");
        previous = -1;
      } else {
        paint();
        window.addEventListener("scroll", onScroll, { passive: true });
      }
    };
    configure();
    motion.addEventListener("change", configure);
    return () => {
      window.removeEventListener("scroll", onScroll);
      motion.removeEventListener("change", configure);
      cancelAnimationFrame(frame);
    };
  }, [still, visible]);

  if (!visible) return null;
  return (
    <div
      ref={layer}
      className={still ? "scene-still" : "scene-glow"}
      aria-hidden="true"
    >
      <img
        key={src}
        src={src}
        alt=""
        draggable={false}
        onLoad={() => setLoadedSrc(src)}
        onError={() => setFailedSrc(src)}
      />
    </div>
  );
}
