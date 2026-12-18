import { greetingForHour, stageLabel, weatherLabel } from "@/lib/clock";
import { banglaDate, formatDateLong, todayISO } from "@/lib/dates";
import { useApp } from "@/lib/store";
import { LiveSky } from "@/scene/LiveSky";
import { Icon } from "./Icon";

/**
 * Home Live Watercolor/Gouache Sky & River Scene inside a warm wooden ledger frame.
 * Preserves the exact Home hero placement & height; strictly NO bazar, ghat, settlement,
 * boat, or digital clock — purely living sky, stars, sun/moon with halos, drifting clouds
 * & calm reflecting river synchronized with the app's central live environment engine.
 */
export function Scene() {
  const { env, en, t } = useApp();
  const today = todayISO();
  const { light, skyHour, stage, weather, moonFraction } = env;
  const darkSky = light.night + light.dusk * 0.72 > 0.5;
  const hello = greetingForHour(skyHour, en);
  const skyDesc = `${stageLabel(stage, en)} · ${weatherLabel(weather, en)}`;
  const weatherIcon = weather === "rain" ? "cloud-rain" : darkSky ? "moon" : "sun";

  return (
    <section
      className="wood-frame -mx-4 -mt-4 h-[252px] sm:-mx-6 sm:h-[278px] lg:mx-0 lg:mt-0 lg:h-[304px] lg:rounded-[26px]"
      data-light={darkSky ? "night" : "day"}
      aria-label={`${hello} — ${skyDesc}`}
    >
      <LiveSky light={light} moonFraction={moonFraction} ariaLabel={skyDesc} />

      <div
        className={
          darkSky
            ? "pointer-events-none absolute inset-x-0 top-0 z-[2] px-5 pt-5 text-[#f6f1df] sm:px-7 sm:pt-6 lg:px-9 lg:pt-8"
            : "pointer-events-none absolute inset-x-0 top-0 z-[2] px-5 pt-5 text-[#11261e] sm:px-7 sm:pt-6 lg:px-9 lg:pt-8"
        }
      >
        <span className="inline-flex items-center gap-1.5 rounded-full border border-current/15 bg-current/5 px-2.5 py-0.5 text-[11.5px] font-semibold tracking-wide opacity-90 backdrop-blur-xs">
          <Icon name={weatherIcon} size={13} />
          {skyDesc}
        </span>

        <p className="display mt-2 text-[33px] leading-tight sm:text-[39px]">{hello}</p>
        <p className="num mt-1 text-[14px] font-semibold opacity-95">{formatDateLong(today)}</p>
        <p className="num text-[12.5px] opacity-80">
          {banglaDate(today).text} {t("বঙ্গাব্দ", "BS")}
        </p>
      </div>
    </section>
  );
}
