import { useSyncExternalStore } from "react";
import { banglaDate, formatDateLong, greeting, todayISO } from "@/lib/dates";
import { getMoment, sceneColors, subscribeMoment } from "@/lib/environment";
import { LiveSky, skyDepth } from "@/scene/LiveSky";

/**
 * The top of the home page: the live sky over the water, painted for this hour and this
 * weather. The greeting and the date are written on the sky at the upper left — where every
 * other page carries its title — in light ink by night and dark ink by day. No clock is shown.
 */
export function Scene() {
  const moment = useSyncExternalStore(subscribeMoment, getMoment);
  const col = sceneColors(moment.light);
  const dark = skyDepth(moment.light) > 0.5;
  const today = todayISO();
  // the greeting belongs to the same hour the sky is painted in
  const hello = greeting(new Date(2000, 0, 1, moment.date.getUTCHours(), moment.date.getUTCMinutes()));
  return (
    <section
      className="live -mx-4 -mt-4 h-[272px] sm:-mx-6 sm:h-[300px] lg:-mx-9 lg:-mt-9 lg:h-[332px]"
      data-sky={dark ? "dark" : "light"}
      style={{ background: `linear-gradient(${col.top}, ${col.low} 62%, ${col.water} 62%, ${col.deep})` }}
      aria-label={hello}
    >
      <LiveSky />
      <div className="live-words pointer-events-none absolute inset-x-0 top-0 px-4 pt-7 sm:px-6 sm:pt-8 lg:px-9 lg:pt-9">
        <h1 className="text-[34px] leading-[1.2] sm:text-[40px]">{hello}</h1>
        <p className="num mt-1 text-[14px] font-semibold leading-snug">{formatDateLong(today)}</p>
        <p className="num text-[12.5px] leading-snug opacity-85">{banglaDate(today).text}</p>
      </div>
    </section>
  );
}
