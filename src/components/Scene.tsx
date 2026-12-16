import { banglaDate, formatDateLong, greeting, isNight, todayISO } from "@/lib/dates";
import { useApp } from "@/lib/store";
import { asset } from "./ui";

/**
 * The home scene: the haat at the river ghat, where the day's buying, selling and settling
 * happens. By day it is the morning market; after dusk (or in the dark theme) the same ghat
 * by lantern light, with the day's takings being counted.
 */
export function Scene() {
  const { dark } = useApp();
  const today = todayISO();
  const light = dark || isNight() ? "night" : "day";
  return (
    <section className="scene scene-home -mx-4 -mt-4 h-[232px] sm:-mx-6 sm:h-[260px] lg:-mx-9 lg:-mt-9 lg:h-[290px]" data-light={light} aria-label={greeting()}>
      <picture>
        <source media="(min-width: 640px)" srcSet={asset(`scene/home-${light}.avif`)} />
        <img src={asset(`scene/home-${light}-sm.avif`)} alt="" width={720} height={360} decoding="async" fetchPriority="high" draggable={false} />
      </picture>
      <div className="px-5 pt-6 sm:px-7 lg:px-10 lg:pt-9">
        <p className="display text-[30px] leading-tight sm:text-[34px]">{greeting()}</p>
        <p className="num mt-1.5 text-[13.5px] font-semibold opacity-90">{formatDateLong(today)}</p>
        <p className="num text-[12.5px] opacity-80">{banglaDate(today).text} বঙ্গাব্দ</p>
      </div>
    </section>
  );
}
