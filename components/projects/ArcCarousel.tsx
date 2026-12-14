"use client";

import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import type { Project } from "@/data/types";
import { useT } from "@/lib/i18n";
import ProjectMedia from "./ProjectMedia";
import VideoButton from "./VideoButton";

gsap.registerPlugin(useGSAP, ScrollTrigger);

const pad = (n: number) => String(n).padStart(2, "0");
/** Wheel geometry per screen size: radius of the invisible wheel, degrees between cards, card size. */
const GEO = {
  lg: { radius: 1500, step: 15, w: 340, h: 240, top: "40svh", lift: 1.18, details: 190 },
  sm: { radius: 900, step: 19, w: 230, h: 165, top: "33svh", lift: 1.12, details: 128 },
} as const;
const SM_QUERY = "(max-width: 767px)";
const subscribe = (cb: () => void) => {
  const mq = window.matchMedia(SM_QUERY);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
};
const getSize = () => (window.matchMedia(SM_QUERY).matches ? "sm" : "lg");

/**
 * "All work" arc carousel (compact geometry on phones), inspired by elicubillos.com:
 * cards ride on a huge wheel that turns as you scroll; the centered card grows
 * and its details appear underneath.
 */
export default function ArcCarousel({ projects }: { projects: Project[] }) {
  const t = useT();
  const root = useRef<HTMLElement>(null);
  const wheel = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const n = projects.length;
  const current = projects[active];
  const size = useSyncExternalStore(subscribe, getSize, () => "lg" as const);
  const { radius: RADIUS, step: STEP, w: CARD_W, h: CARD_H, top, lift, details } = GEO[size];
  // The centered card never rises over the heading: --head is the heading's bottom edge
  // (it wraps to two lines on narrow phones, and in Spanish).
  const TOP = `max(${top}, var(--head, 0px) + ${Math.round((CARD_H * lift) / 2) + 20}px)`;
  const stage = useRef<HTMLDivElement>(null);
  const head = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const desc = useRef<HTMLParagraphElement>(null);

  // Keep --head current, and clamp the description to whole lines that fit between
  // the title and the tags, so the buttons stay on screen and no line is cut in half.
  useLayoutEffect(() => {
    const fit = () => {
      if (head.current && stage.current) {
        stage.current.style.setProperty("--head", `${head.current.offsetTop + head.current.offsetHeight}px`);
      }
      const b = box.current;
      const p = desc.current;
      if (!b || !p) return;
      const cs = getComputedStyle(b);
      let free = b.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
      for (const el of Array.from(b.children) as HTMLElement[]) {
        const m = getComputedStyle(el);
        free -= parseFloat(m.marginTop) + parseFloat(m.marginBottom);
        if (el !== p) free -= el.offsetHeight;
      }
      const lh = parseFloat(getComputedStyle(p).lineHeight) || 20;
      const lines = Math.max(1, Math.min(3, Math.floor((free + 1) / lh)));
      p.style.setProperty("-webkit-line-clamp", String(lines));
    };
    fit();
    const ro = new ResizeObserver(fit);
    if (box.current) ro.observe(box.current);
    if (head.current) ro.observe(head.current);
    return () => ro.disconnect();
  }, [current.slug, current.description, size]);

  useGSAP(
    () => {
      gsap.to(wheel.current, {
        rotate: -(n - 1) * STEP,
        ease: "none",
        scrollTrigger: {
          trigger: root.current,
          start: "top top",
          end: "bottom bottom",
          scrub: 0.8,
          // No `snap`: it fights Lenis smooth scrolling and can jump the page.
          onUpdate: (self) => setActive(Math.round(self.progress * (n - 1))),
        },
      });
    },
    { scope: root, dependencies: [size], revertOnUpdate: true },
  );

  return (
    <section
      ref={root}
      aria-label={t.projects.all}
      className="relative"
      style={{ height: `${n * 55 + 60}svh` }}
    >
      <div ref={stage} className="sticky top-0 h-svh overflow-hidden px-4 pt-24 lg:px-10 lg:pt-28">
        <div ref={head} className="relative z-10 flex items-start justify-between gap-4">
          <h2 className="font-display text-4xl leading-none font-bold tracking-tight lg:text-6xl">{t.projects.all}</h2>
          <span className="label whitespace-nowrap text-stone">
            ({pad(active + 1)} / {pad(n)})
          </span>
        </div>

        {/* Faint arc guide */}
        <div
          aria-hidden
          className="pointer-events-none absolute left-1/2 rounded-full border border-dashed border-ink-3"
          style={{ width: RADIUS * 2, height: RADIUS * 2, top: TOP, marginLeft: -RADIUS }}
        />

        {/* Wheel: its center sits far below the viewport */}
        <div
          ref={wheel}
          className="absolute left-1/2"
          style={{ top: `calc(${TOP} + ${RADIUS}px)`, width: 0, height: 0 }}
        >
          {projects.map((p, i) => (
            <a
              key={p.slug}
              href={p.demo ?? p.github}
              target="_blank"
              rel="noopener noreferrer"
              data-cursor={t.cursor.view}
              tabIndex={i === active ? 0 : -1}
              aria-hidden={i !== active}
              className="absolute block"
              style={{
                width: CARD_W,
                height: CARD_H,
                left: -CARD_W / 2,
                top: -RADIUS - CARD_H / 2,
                // Rotate around the wheel center (far below the card).
                transformOrigin: `50% ${RADIUS + CARD_H / 2}px`,
                rotate: `${i * STEP}deg`,
              }}
            >
              {/* Scale on an inner box so it grows around its own center, not the wheel's. */}
              <span
                className={`block size-full overflow-hidden rounded-2xl border border-ink-3 bg-ink-2 shadow-2xl shadow-black/50 transition-[scale,opacity,filter] duration-500 ${
                  i === active ? "opacity-100" : "scale-95 opacity-60 saturate-50"
                }`}
                style={i === active ? { scale: String(lift) } : undefined}
              >
                <ProjectMedia project={p} />
              </span>
            </a>
          ))}
        </div>

        {/* Details of the centered project */}
        <div
          key={current.slug}
          ref={box}
          // Spans from under the cards to the bottom of the screen; the description
          // gets as many whole lines as fit (see `fit`) so the buttons always stay visible.
          className="absolute inset-x-0 bottom-4 mx-auto flex max-w-md animate-fade-up flex-col items-center px-4 text-center lg:bottom-6"
          style={{ top: `calc(${TOP} + ${details}px)` }}
        >
          <p className="label shrink-0 text-stone">
            ({t.projects.project} {pad(active + 1)}) · {current.year}
          </p>
          <h3 className="mt-2 shrink-0 font-display text-3xl font-bold tracking-tight lg:text-4xl">{current.title}</h3>
          <p
            ref={desc}
            className="mt-2 min-h-0 overflow-hidden text-sm text-cream/85"
            style={{ display: "-webkit-box", WebkitBoxOrient: "vertical", WebkitLineClamp: 3 }}
          >{current.description}</p>
          <ul className="mt-3 flex shrink-0 flex-wrap justify-center gap-2">
            {current.tags.map((t) => (
              <li key={t} className="rounded-full bg-violet/15 px-2.5 py-0.5 font-mono text-[11px] text-violet-soft">
                {t}
              </li>
            ))}
          </ul>
          <div className="mt-4 flex shrink-0 flex-wrap justify-center gap-2 [&>*]:whitespace-nowrap">
            <a
              href={current.github}
              target="_blank"
              rel="noopener noreferrer"
              data-cursor={t.cursor.code}
              className="btn-text rounded-full border border-ink-3 px-4 py-2 hover:border-violet"
            >
              {t.projects.github}
            </a>
            <VideoButton project={current} />
            {current.demo && (
            <a
              href={current.demo}
              target="_blank"
              rel="noopener noreferrer"
              data-cursor={t.cursor.live}
              className="btn-text rounded-full bg-violet-bright px-4 py-2 text-on-accent"
            >
              {t.projects.visit}
            </a>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
