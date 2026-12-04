import { links } from "@/lib/css-tokens";
import { BookOpenIcon, ExclamationCircleIcon } from "@heroicons/react/24/outline";

import { button } from "../button";
import { NoraStack } from "../nora-stack";

/** Equal-width halves: the two buttons share a row on a phone and stay the same size. */
const half =
  "justify-center max-sm:gap-1.5 max-sm:px-2.5 max-sm:text-[0.8125rem] max-sm:leading-tight max-sm:[&>svg]:size-4";

export function Nora() {
  return (
    <section className="mx-auto grid max-w-6xl gap-x-8 gap-y-10 px-4 pb-28 sm:grid-cols-2 sm:px-10 lg:gap-x-16">
      <div className="reveal reveal-left flex min-w-0 flex-col gap-5 sm:self-end">
        <h2 className="text-[clamp(3rem,6vw,5rem)] leading-none font-semibold tracking-[-0.022em]">
          Nora <span className="text-accent-text">+ dish.</span>
        </h2>
        <p className="text-muted max-w-[34ch] text-[1.1875rem] text-pretty">
          Norish is named after our dog. It also sounds like nourish.
        </p>
      </div>
      <NoraStack />
      <div className="reveal reveal-left border-border flex min-w-0 flex-col gap-3.5 border-t pt-7 sm:self-start">
        <h3 className="text-[1.75rem] leading-[1.1] font-semibold tracking-[-0.022em]">
          Contributions <span className="text-accent-text">welcome</span>
        </h3>
        <p className="text-muted max-w-[40ch] text-[1.0625rem] text-pretty">
          No programming skills? Opening an issue helps make Norish a better app too.
        </p>
        <div className="mt-1.5 grid w-full grid-cols-2 gap-3 sm:w-fit">
          <a className={`${button.secondary} ${half}`} href={links.contributing}>
            <BookOpenIcon />
            Contributing guide
          </a>
          <a className={`${button.secondary} ${half}`} href={links.issues}>
            <ExclamationCircleIcon />
            Open an issue
          </a>
        </div>
      </div>
    </section>
  );
}
