import { banglaDate, formatDateLong, greeting, isNight, todayISO } from "@/lib/dates";
import { formatMoney, formatNumber } from "@/lib/money";
import { useApp } from "@/lib/store";
import { asset, cx } from "./ui";

/**
 * The top of the home page: the bazaar at this hour, painted in the same hand as দিনলিপি's river.
 * Where the diary shows the clock, the account book shows the one number that matters first —
 * the money actually in hand.
 */
export function Scene({ balance, wallets }: { balance: number; wallets: number }) {
  const { dark } = useApp();
  const today = todayISO();
  const night = dark || isNight();
  const light = night ? "night" : "day";
  return (
    <section
      className="scene -mx-4 -mt-4 h-[248px] sm:-mx-6 sm:h-[272px] lg:-mx-9 lg:-mt-9 lg:h-[292px]"
      data-light={light}
      aria-label={`${greeting()}। হাতে আছে ${formatMoney(balance)}`}
    >
      <picture>
        <source media="(min-width: 640px)" srcSet={asset(`scene/${light}.avif`)} />
        <img src={asset(`scene/${light}-sm.avif`)} alt="" width={640} height={385} decoding="async" fetchPriority="high" draggable={false} />
      </picture>
      <div className="flex h-full flex-col justify-center px-5 pb-7 sm:px-7 lg:px-10">
        <p className="hand text-[27px] leading-tight">{greeting()}</p>
        <p className="num mt-1 text-[13px] font-medium opacity-90">{formatDateLong(today)}</p>
        <p className="num text-[12.5px] opacity-80">{banglaDate(today).text} বঙ্গাব্দ</p>
        <p className="mt-3.5 text-[13px] font-semibold opacity-85">হাতে আছে</p>
        <p className={cx("num text-[42px] font-semibold leading-[1.05] sm:text-[46px]", balance < 0 && (night ? "text-[#ffb4a6]" : "text-rose"))}>{formatMoney(balance)}</p>
        <p className="num mt-0.5 text-[12.5px] opacity-80">{formatNumber(wallets)}টি ওয়ালেট মিলিয়ে · বাকি ধরা নেই</p>
      </div>
    </section>
  );
}
